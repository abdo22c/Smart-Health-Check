import asyncio
import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Query, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import URL, create_engine, event, select
from sqlalchemy.orm import sessionmaker

from . import monitor, probes
from .models import Base, Check, Service, Settings

ROOT = Path(__file__).resolve().parents[1]
VERSION = "1.0.0"
load_dotenv(ROOT / ".env")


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


class Simulation(Input):
    service_id: int
    action: Literal["down", "slow", "restore"]


def create_app():
    path = Path(os.getenv("DATABASE_PATH") or ROOT / "data" / "monitor.db")
    password = os.getenv("ADMIN_PASSWORD", "").strip()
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

    async def result(s):
        return monitor.simulated(s) if s.demo else await probes.probe(s.url, targets)

    async def tick():
        async with lock:
            with session.begin() as db:
                active = db.scalars(
                    select(Service).where(Service.paused.is_(False))
                ).all()
                results = await asyncio.gather(*(result(s) for s in active))
                for service, measurement in zip(active, results):
                    monitor.record(db, service, measurement)

    @asynccontextmanager
    async def lifespan(app):
        path.parent.mkdir(parents=True, exist_ok=True)
        Base.metadata.create_all(engine)
        with session.begin() as db:
            config = db.get(Settings, 1)
            if config is None:
                config = Settings(id=1, interval=60)
                db.add(config)
                monitor.seed_demo(db)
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

    async def admin(
        auth: Annotated[
            HTTPAuthorizationCredentials | None, Security(HTTPBearer(auto_error=False))
        ],
    ):
        if not password:
            raise HTTPException(
                403, "Lecture seule. Configurez ADMIN_PASSWORD sur le serveur."
            )
        if not auth or not secrets.compare_digest(
            password.encode(), auth.credentials.encode()
        ):
            raise HTTPException(401, "Mot de passe incorrect ou session expirée.")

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

    @app.get("/health")
    async def health():
        with session() as db:
            if not timer.running or not db.get(Settings, 1):
                raise HTTPException(503, "Surveillance indisponible")
        return {"status": "ok"}

    @app.get("/version")
    async def version():
        return {"version": VERSION}

    @app.post("/api/admin", dependencies=protected)
    async def verify_password():
        return {"admin": True}

    @app.get("/api/services")
    async def services(demo: bool = True):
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
                monitor.record(db, s, await result(s))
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
                        monitor.record(db, s, await result(s))
                if data.name is not None:
                    s.name = data.name
                if data.paused is False and s.paused:
                    monitor.record(db, s, await result(s))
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
                monitor.record(db, s, await result(s))
                return monitor.summary(s, monitor.history(db, sid))

    @app.get("/api/logs")
    @app.get("/api/checks")
    async def logs(
        demo: bool = True,
        service_id: int | None = None,
        status: Literal["up", "down", "slow"] | None = None,
        q: str = "",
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
        with session() as db:
            rows = db.execute(
                query.order_by(Check.time.desc(), Check.id.desc())
                .offset(offset)
                .limit(limit)
            )
            return [
                {
                    "id": c.id,
                    "service_id": c.service_id,
                    "name": name,
                    "time": c.time,
                    "code": c.code,
                    "ms": c.ms,
                    "status": c.status,
                    "error": c.error,
                    "demo": demo,
                }
                for c, name in rows
            ]

    @app.get("/api/incidents")
    async def incidents(demo: bool = True):
        with session() as db:
            return monitor.incidents(db, demo)

    @app.get("/api/dashboard")
    async def dashboard(demo: bool = True, hours: int = 24):
        if hours not in (1, 6, 24):
            raise HTTPException(422, "Période invalide.")
        with session() as db:
            return monitor.dashboard(db, demo, hours)

    @app.get("/api/settings")
    async def settings():
        with session() as db:
            return {
                "interval": db.get(Settings, 1).interval,
                "targets": targets,
                "admin_configured": bool(password),
                "version": VERSION,
            }

    @app.put("/api/settings", dependencies=protected)
    async def change(data: Interval):
        async with lock:
            with session.begin() as db:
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
                monitor.record(db, s, monitor.simulated(s))
                return monitor.summary(s, monitor.history(db, s.id))

    @app.post("/api/demo/reset", dependencies=protected)
    async def reset():
        async with lock:
            with session.begin() as db:
                monitor.seed_demo(db)
        return {"reset": True}

    dist = ROOT / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
    return app


app = create_app()
