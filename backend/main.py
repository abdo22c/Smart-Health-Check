import asyncio
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import URL, create_engine, event, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from . import monitor, probes
from .analytics import dashboard as report
from .analytics import public_status
from .auth import Accounts, restrict
from .demo import seed_demo
from .models import Base, Check, Preferences, Service, Settings
from .operations import VERSION, Metrics

ROOT = Path(__file__).resolve().parents[1]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class NewService(Input):
    name: str = Field(min_length=1, max_length=70)
    url: str


class EditService(Input):
    name: str | None = Field(default=None, min_length=1, max_length=70)
    url: str | None = None
    paused: bool | None = None


class Interval(Input):
    interval: Literal[30, 60, 300]
    timeout: int | None = Field(default=None, ge=1, le=15, strict=True)
    threshold: int | None = Field(default=None, ge=300, le=10000, strict=True)


class Simulation(Input):
    service_id: int
    action: Literal["down", "slow", "http500", "restore"]


def create_app():
    path = Path(os.getenv("DATABASE_PATH") or ROOT / "data" / "monitor.db")
    accounts = Accounts()
    metrics = Metrics()
    public = {
        u.strip() for u in os.getenv("PUBLIC_TARGETS", "").split(",") if u.strip()
    }
    targets = list(
        dict.fromkeys(
            u.strip()
            for u in os.getenv(
                "APPROVED_TARGETS", "https://example.com/,https://www.iana.org/"
            ).split(",")
            if u.strip()
        )
    )
    for target in targets:
        probes.approved_url(target)
    engine = create_engine(URL.create("sqlite", database=str(path)))

    @event.listens_for(engine, "connect")
    def enable_cascade(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    session = sessionmaker(engine, expire_on_commit=False)
    # One worker. Serialize mutations, including timer/manual races.
    lock = asyncio.Lock()
    timer = AsyncIOScheduler(timezone="UTC")

    async def result(s, prefs):
        if s.demo:
            return monitor.simulated(s, prefs.threshold)
        return await probes.probe(s.url, targets, prefs.timeout)

    def write(db, s, measurement, prefs):
        check = monitor.record(db, s, measurement, threshold=prefs.threshold)
        metrics.observe(s, check)

    async def verify(db, s):
        prefs = db.get(Preferences, 1)
        write(db, s, await result(s, prefs), prefs)

    async def tick():
        async with lock:
            with session.begin() as db:
                active = db.scalars(
                    select(Service).where(Service.paused.is_(False))
                ).all()
                prefs = db.get(Preferences, 1)
                results = await asyncio.gather(*(result(s, prefs) for s in active))
                for service, measurement in zip(active, results):
                    write(db, service, measurement, prefs)
                monitor.prune(db)

    @asynccontextmanager
    async def lifespan(app):
        path.parent.mkdir(parents=True, exist_ok=True)
        Base.metadata.create_all(engine)
        with session.begin() as db:
            config = db.get(Settings, 1)
            if config is None:
                config = Settings(id=1, interval=60)
                db.add(config)
            if not db.get(Preferences, 1):
                db.add(Preferences(id=1))
                seed_demo(db)
            monitor.prune(db)
            timer.add_job(
                tick,
                "interval",
                seconds=config.interval,
                id="monitor",
                coalesce=True,
                max_instances=1,
            )
        timer.start()
        try:
            yield
        finally:
            timer.shutdown(wait=False)
            engine.dispose()

    app = FastAPI(title="Smart Health Check", version=VERSION, lifespan=lifespan)
    app.state.scheduler = timer

    accounts.routes(app)
    metrics.routes(app, timer, session, accounts)

    async def admin(role=Depends(accounts.role)):
        accounts.require_admin(role)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc):
        # Never echo passwords or complete input values in error responses.
        return JSONResponse(
            {"detail": "Paramètres invalides. Vérifiez les champs et les limites."}, 422
        )

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, exc):
        logging.getLogger("uvicorn.error").error('{"event":"database_error"}')
        return JSONResponse({"detail": "Base de données indisponible."}, 503)

    protected = [Depends(admin)]

    def get_service(db, sid):
        s = db.get(Service, sid)
        if not s:
            raise HTTPException(404, "Service introuvable.")
        return s

    def validate(db, url, exclude=None):
        if url not in targets:
            raise HTTPException(422, "Cible non autorisée.")
        if db.scalar(
            select(Service.id).where(Service.url == url, Service.id != exclude)
        ):
            raise HTTPException(409, "Cette cible est déjà surveillée.")

    @app.post("/api/admin", dependencies=protected)
    async def verify_password():
        return {"admin": True}

    @app.get("/api/services")
    async def services(demo: bool = True, role=Depends(accounts.role)):
        restrict(role, demo)
        with session() as db:
            return [
                monitor.summary(s, monitor.history(db, s.id))
                for s in monitor.services(db, demo)
            ]

    @app.post("/api/services", dependencies=protected, status_code=201)
    async def add(data: NewService):
        async with lock:
            with session.begin() as db:
                validate(db, data.url)
                s = Service(name=data.name, url=data.url, demo=False)
                db.add(s)
                db.flush()
                await verify(db, s)
                return monitor.summary(s, monitor.history(db, s.id))

    @app.patch("/api/services/{sid}", dependencies=protected)
    async def edit(sid: int, data: EditService):
        async with lock:
            with session.begin() as db:
                s = get_service(db, sid)
                if data.url is not None and data.url != s.url:
                    if s.demo:
                        raise HTTPException(422, "Adresse de simulation fixe.")
                    validate(db, data.url, sid)
                    # A different target has a separate history.
                    name, paused = s.name, s.paused
                    db.delete(s)
                    db.flush()
                    s = Service(name=name, paused=paused, url=data.url, demo=False)
                    db.add(s)
                    db.flush()
                    if not paused and data.paused is not True:
                        await verify(db, s)
                if data.name is not None:
                    s.name = data.name
                if data.paused is False and s.paused:
                    await verify(db, s)
                if data.paused is not None:
                    s.paused = data.paused
                return monitor.summary(s, monitor.history(db, s.id))

    @app.delete("/api/services/{sid}", dependencies=protected)
    async def remove(sid: int):
        async with lock:
            with session.begin() as db:
                db.delete(get_service(db, sid))
        return {"deleted": sid}

    @app.post("/api/checks/{sid}", dependencies=protected)
    async def check(sid: int):
        async with lock:
            with session.begin() as db:
                s = get_service(db, sid)
                if s.paused:
                    raise HTTPException(
                        409, "Reprenez la surveillance avant de vérifier."
                    )
                await verify(db, s)
                return monitor.summary(s, monitor.history(db, sid))

    @app.get("/api/logs", dependencies=protected)
    @app.get("/api/checks", dependencies=protected)
    def logs(
        demo: bool = True,
        service_id: int | None = None,
        status: Literal["up", "down", "slow"] | None = None,
        q: Annotated[str, Query(max_length=150)] = "",
        all_rows: bool = False,
        offset: Annotated[int, Query(ge=0)] = 0,
        limit: Annotated[int, Query(ge=1, le=500)] = 100,
    ):
        query = select(Check, Service.name).join(Service).where(Service.demo == demo)
        if service_id is not None:
            query = query.where(Check.service_id == service_id)
        if status:
            query = query.where(Check.status == status)
        if q:
            query = query.where(Service.name.icontains(q, autoescape=True))
        query = query.order_by(Check.time.desc(), Check.id.desc())
        if not all_rows:
            query = query.offset(offset).limit(limit)
        with session() as db:
            rows = db.execute(query)
            return [
                {
                    "id": c.id,
                    "service_id": c.service_id,
                    "name": name,
                    "time": c.time,
                    "method": "GET",
                    "code": c.code,
                    "ms": c.ms,
                    "status": c.status,
                    "error": c.error,
                    "demo": demo,
                }
                for c, name in rows
            ]

    @app.get("/api/incidents")
    async def incidents(demo: bool = True, role=Depends(accounts.role)):
        restrict(role, demo)
        with session() as db:
            return monitor.incidents(db, demo)

    @app.get("/api/dashboard")
    def dashboard(
        demo: bool = True,
        hours: int = 24,
        service_id: int | None = None,
        role=Depends(accounts.role),
    ):
        restrict(role, demo)
        if hours not in (1, 6, 24, 168, 720):
            raise HTTPException(422, "Période invalide.")
        with session() as db:
            return report(db, demo, hours, service_id)

    @app.get("/api/status")
    def status(demo: bool = True):
        with session() as db:
            return public_status(
                report(
                    db,
                    demo,
                    720,
                    allowed=None if demo else public.intersection(targets),
                )
            )

    @app.get("/api/settings")
    async def settings(role=Depends(accounts.role)):
        with session() as db:
            prefs = db.get(Preferences, 1)
            return dict(
                interval=db.get(Settings, 1).interval,
                threshold=prefs.threshold,
                timeout=prefs.timeout,
                targets=targets if role == "admin" else [],
                admin_configured="admin" in accounts.hashes,
                version=VERSION,
            )

    @app.put("/api/settings", dependencies=protected)
    async def change(data: Interval):
        async with lock:
            with session.begin() as db:
                prefs = db.get(Preferences, 1)
                timeout = data.timeout or prefs.timeout
                threshold = data.threshold or prefs.threshold
                if threshold >= timeout * 1000:
                    raise HTTPException(
                        422, "Le seuil doit être inférieur au délai maximal."
                    )
                prefs.threshold, prefs.timeout = threshold, timeout
                db.get(Settings, 1).interval = data.interval
            timer.reschedule_job("monitor", trigger="interval", seconds=data.interval)
        return data

    @app.get("/api/demo")
    async def scenarios():
        with session() as db:
            return [
                {"id": s.id, "name": s.name, "scenario": s.scenario}
                for s in monitor.services(db, True)
            ]

    @app.post("/api/demo", dependencies=protected)
    async def simulate(data: Simulation):
        async with lock:
            with session.begin() as db:
                s = get_service(db, data.service_id)
                if not s.demo or s.paused:
                    raise HTTPException(409, "Sélectionnez un service simulé actif.")
                s.scenario = "up" if data.action == "restore" else data.action
                await verify(db, s)
                return monitor.summary(s, monitor.history(db, s.id))

    @app.post("/api/demo/reset", dependencies=protected)
    async def reset():
        async with lock:
            with session.begin() as db:
                seed_demo(db, reset=True)
        return {"reset": True}

    dist = ROOT / "frontend" / "dist"
    if dist.is_dir():

        @app.get("/status", include_in_schema=False)
        @app.get("/login", include_in_schema=False)
        def spa():
            return FileResponse(dist / "index.html")

        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    return app


app = create_app()
