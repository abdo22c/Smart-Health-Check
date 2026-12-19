import json
import logging
import os
import time
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError

from .models import Incident, Service, Settings

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
VERSION = os.getenv("APP_VERSION") or "2.0.0"
COMMIT = (os.getenv("GIT_COMMIT") or "")[:40] or None
log = logging.getLogger("uvicorn.error")


class Metrics:
    def __init__(self):
        self.registry = CollectorRegistry()

        def metric(kind, key, desc, labels=()):
            return kind("shc_" + key, desc, labels, registry=self.registry)

        self.requests = metric(
            Counter, "http_requests", "HTTP requests", ["method", "status"]
        )
        self.duration = metric(
            Histogram, "http_request_duration_seconds", "HTTP duration"
        )
        self.checks = metric(
            Counter, "monitoring_checks", "Checks since startup", ["source"]
        )
        self.failed = metric(
            Counter, "failed_monitoring_checks", "Failures since startup", ["source"]
        )
        self.latency = metric(
            Histogram, "monitoring_latency_seconds", "Check duration", ["source"]
        )
        self.services = metric(
            Gauge, "monitored_services", "Unpaused services", ["source"]
        )
        self.incidents = metric(
            Gauge, "active_incidents", "Unresolved incidents", ["source"]
        )
        for source in ("demo", "real"):
            for m in (self.checks, self.failed, self.latency):
                m.labels(source)

    def observe(self, s, c):
        source = "demo" if s.demo else "real"
        self.checks.labels(source).inc()
        if c.status == "down":
            self.failed.labels(source).inc()
        self.latency.labels(source).observe(c.ms / 1000)
        log.info(
            json.dumps(
                dict(
                    event="check",
                    source=source,
                    service_id=s.id,
                    status=c.status,
                    ms=c.ms,
                    code=c.code,
                )
            )
        )

    def routes(self, app, timer, session, account):
        started = time.monotonic()

        def state():
            try:
                with session() as db:
                    connected = db.get(Settings, 1) is not None
            except SQLAlchemyError:
                connected = False
            return dict(
                database=connected,
                scheduler=timer.running and bool(timer.get_job("monitor")),
            )

        @app.middleware("http")
        async def instrument(request, call_next):
            start = time.monotonic()
            code = 500
            try:
                response = await call_next(request)
                code = response.status_code
                if request.url.path.startswith("/api/"):
                    response.headers["Cache-Control"] = "no-store"
                response.headers["X-Content-Type-Options"] = "nosniff"
                response.headers["X-Frame-Options"] = "DENY"
                return response
            finally:
                method = (
                    request.method
                    if request.method in ("GET", "POST", "PUT", "PATCH", "DELETE")
                    else "OTHER"
                )
                self.requests.labels(method, str(code)).inc()
                self.duration.observe(time.monotonic() - start)

        @app.get("/health")
        async def health():
            return {"status": "ok"}

        @app.get("/ready")
        async def ready():
            if not all(state().values()):
                raise HTTPException(503, "Surveillance indisponible.")
            return {"status": "ready"}

        @app.get("/version")
        async def version():
            return dict(version=VERSION, commit=COMMIT)

        @app.get("/api/infrastructure")
        async def infrastructure(role=Depends(account.role)):
            if role == "guest":
                raise HTTPException(403, "Connexion requise.")
            return dict(
                **state(),
                backend=True,
                uptime=int(time.monotonic() - started),
                version=VERSION,
                commit=COMMIT,
                deployed_at=os.getenv("DEPLOYED_AT") or None,
            )

        @app.get("/metrics", response_class=Response)
        def metrics():
            with session() as db:
                for demo, source in [(True, "demo"), (False, "real")]:
                    self.services.labels(source).set(
                        db.scalar(
                            select(func.count())
                            .select_from(Service)
                            .where(Service.demo == demo, Service.paused.is_(False))
                        )
                    )
                    self.incidents.labels(source).set(
                        db.scalar(
                            select(func.count())
                            .select_from(Incident)
                            .join(Service)
                            .where(Service.demo == demo, Incident.end.is_(None))
                        )
                    )
            return Response(
                generate_latest(self.registry),
                headers={"Content-Type": CONTENT_TYPE_LATEST},
            )
