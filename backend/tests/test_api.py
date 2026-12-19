import secrets

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from backend import monitor, probes
from backend.main import create_app
from backend.models import Base, Check, Service

TARGET = "https://example.com/"


@pytest.fixture
def configured(tmp_path, monkeypatch):
    token = secrets.token_urlsafe()
    monkeypatch.setenv("DATABASE_PATH", str(tmp_path / "test.sqlite"))
    monkeypatch.setenv("ADMIN_PASSWORD", token)
    monkeypatch.setenv("APPROVED_TARGETS", TARGET)
    for name in (
        "ADMIN_PASSWORD_HASH",
        "OBSERVER_PASSWORD_HASH",
        "OBSERVER_PASSWORD",
        "PUBLIC_TARGETS",
    ):
        monkeypatch.delenv(name, raising=False)
    return token


def login(api, password, role="admin"):
    r = api.post("/api/login", json={"role": role, "password": password})
    assert r.status_code == 200
    api.headers.update({"Authorization": "Bearer " + r.json()["token"]})


@pytest.fixture
def client(configured):
    with TestClient(create_app()) as api:
        login(api, configured)
        yield api


def test_first_launch_and_docs(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    assert (
        client.get("/openapi.json").json()["info"]["version"]
        == client.get("/version").json()["version"]
    )
    d = client.get("/api/dashboard").json()
    assert d["total"] == 10 and d["open"] == 1
    assert len(d["series"]) == 48 and 95 < d["uptime"] < 100
    assert all(s["demo"] for s in d["services"])
    assert client.get("/api/services?demo=false").json() == []
    assert client.get("/api/dashboard?hours=7").status_code == 422


def test_read_only(configured, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "")
    with TestClient(create_app()) as api:
        assert api.get("/api/dashboard").status_code == 200
        assert api.post("/api/demo/reset").status_code == 403
        assert api.delete("/api/services/1").status_code == 403
        assert api.post("/api/checks/1").status_code == 403
        assert api.put("/api/settings", json={"interval": 300}).status_code == 403


def test_permissions(client):
    client.headers.clear()
    assert client.post("/api/demo/reset").status_code == 401
    assert (
        client.post("/api/admin", headers={"Authorization": "Bearer wrong"}).status_code
        == 401
    )


def test_simulation_and_incidents(client):
    sid = client.get("/api/services").json()[0]["id"]

    def simulate(action):
        return client.post(
            "/api/demo", json={"service_id": sid, "action": action}
        ).json()

    before = len(client.get("/api/incidents").json())
    assert simulate("down")["code"] == 503
    simulate("down")
    assert client.get("/api/dashboard").json()["open"] == 2
    assert client.post(f"/api/checks/{sid}").json()["status"] == "down"
    assert simulate("slow")["ms"] >= 1000
    d = client.get("/api/dashboard").json()
    assert d["services"][0]["status"] == "slow"
    assert d["open"] == 1 and d["services"][0]["ms"] >= 1000
    assert simulate("restore")["status"] == "up"
    incidents = [
        e for e in client.get("/api/incidents").json() if e["service_id"] == sid
    ]
    assert len(client.get("/api/incidents").json()) == before + 1
    assert incidents[0]["end"] >= incidents[0]["start"]
    assert len(client.get("/api/logs?q=portail&status=down").json()) == 3
    assert client.get("/api/checks?status=slow&limit=1").json()[0]["demo"]


def test_live_service_lifecycle(client, monkeypatch):
    codes = iter([200, 503, 500, 204])

    async def mock_status(url, timeout):
        assert url == TARGET
        return next(codes)

    monkeypatch.setattr(probes, "request_status", mock_status)
    body = {"name": "Test", "url": TARGET}
    assert (
        client.post(
            "/api/services", json={**body, "url": "https://example.org/"}
        ).status_code
        == 422
    )
    r = client.post("/api/services", json=body)
    assert r.status_code == 201 and r.json()["code"] == 200
    sid = r.json()["id"]
    path = f"/api/services/{sid}"
    assert client.post("/api/services", json=body).status_code == 409
    assert (
        client.post("/api/demo", json={"service_id": sid, "action": "down"}).status_code
        == 409
    )
    assert client.post("/api/demo/reset").status_code == 200
    assert (
        client.patch(path, json={"name": "Server", "paused": True}).json()["status"]
        == "paused"
    )
    assert client.post(f"/api/checks/{sid}").status_code == 409
    assert client.patch(path, json={"paused": False}).json()["status"] == "down"
    assert client.post(f"/api/checks/{sid}").json()["code"] == 500
    row = client.post(f"/api/checks/{sid}").json()
    assert row["status"] == "up" and row["uptime"] == 50
    events = client.get("/api/incidents?demo=false").json()
    assert len(events) == 1 and events[0]["end"] and events[0]["name"] == "Server"
    assert client.delete(path).status_code == 200
    assert not client.get("/api/logs?demo=false").json()
    assert not client.get("/api/incidents?demo=false").json()


def test_scheduler_and_restart(configured):
    app = create_app()
    with TestClient(app) as api:
        login(api, configured)
        assert api.get("/api/settings").json()["interval"] == 60
        assert api.put("/api/settings", json={"interval": 5}).status_code == 422
        assert api.put("/api/settings", json={"interval": 30}).status_code == 200
        jobs = app.state.scheduler.get_jobs()
        assert len(jobs) == 1 and jobs[0].trigger.interval.total_seconds() == 30
        api.patch("/api/services/1", json={"paused": True})
        first = api.get("/api/logs?service_id=1&limit=1").json()
        old = api.get("/api/logs?service_id=2&limit=1").json()
        api.portal.call(jobs[0].func)
        assert first == api.get("/api/logs?service_id=1&limit=1").json()
        assert old != api.get("/api/logs?service_id=2&limit=1").json()
    with TestClient(create_app()) as api:
        assert api.get("/api/settings").json()["interval"] == 30
        assert api.get("/api/services").json()[0]["paused"]


def test_retention():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        s = Service(name="A", url=TARGET, demo=False)
        db.add(s)
        db.flush()
        for i in range(506):
            monitor.record(db, s, (200, i, None))
        rows = db.scalars(select(Check).order_by(Check.id)).all()
        assert len(rows) == 500 and rows[0].ms == 6 and rows[-1].ms == 505


def test_observer_and_guest(configured, monkeypatch):
    from argon2 import PasswordHasher

    observer = secrets.token_urlsafe()
    monkeypatch.setenv("OBSERVER_PASSWORD_HASH", PasswordHasher().hash(observer))
    with TestClient(create_app()) as api:
        for path in [
            "logs",
            "checks",
            "infrastructure",
            "dashboard?demo=false",
            "incidents?demo=false",
            "services?demo=false",
        ]:
            assert api.get("/api/" + path).status_code == (
                401 if path in ("logs", "checks") else 403
            )
        assert api.get("/api/settings").json()["targets"] == []
        assert (
            api.post(
                "/api/login", json={"role": "admin", "password": observer}
            ).status_code
            == 401
        )
        login(api, observer, "observer")
        assert api.get("/api/session").json()["role"] == "observer"
        assert api.get("/api/dashboard?demo=false").status_code == 200
        assert api.get("/api/logs").status_code == 403
        assert api.post("/api/demo/reset").status_code == 403
        assert api.delete("/api/services/1").status_code == 403
        assert api.put("/api/settings", json={"interval": 300}).status_code == 403
        assert api.post("/api/logout").status_code == 200
        assert api.get("/api/session").status_code == 401


def test_aggregated_history(client):
    d = client.get("/api/dashboard?hours=720").json()
    assert d["checks"] == 10 * 30 * 24 * 60
    assert d["previous"] is None
    assert sum(x["checks"] for x in d["series"]) == d["checks"]
    assert all(x["checks"] for x in d["series"])
    assert len(d["recent"]) > 30
    for s in d["services"]:
        p = s["performance"]
        assert p["minimum"] <= p["ms"] <= p["p95"] <= p["maximum"]
        assert 0 < p["uptime"] <= 100
    for h in (1, 24, 168):
        d = client.get(f"/api/dashboard?hours={h}&service_id=1").json()
        assert d["total"] == 1 and d["previous"]["average"]
        assert len(d["services"][0]["bars"]) == len(d["series"])
    for _ in range(24):
        client.post("/api/checks/1")
    assert len(client.get("/api/logs?limit=500&service_id=1").json()) == 500
    assert client.get("/api/dashboard?hours=720&service_id=1").json()["checks"] == 43224


def test_public_allowlist(configured, monkeypatch):
    async def ok(url, timeout):
        return 200

    monkeypatch.setattr(probes, "request_status", ok)
    with TestClient(create_app()) as api:
        login(api, configured)
        api.post("/api/services", json={"name": "Public test", "url": TARGET})
        assert api.get("/api/status?demo=false").json()["services"] == []
    monkeypatch.setenv("PUBLIC_TARGETS", TARGET)
    with TestClient(create_app()) as api:
        info = api.get("/api/status?demo=false").json()
        assert len(info["services"]) == 1
        assert set(info["services"][0]) == {"name", "status", "window_uptime", "bars"}
        assert TARGET not in str(info)
        assert "error" not in api.get("/api/status").text


def test_http500_and_ops(client):
    assert client.get("/ready").status_code == 200
    assert client.get("/api/infrastructure").json()["scheduler"]
    assert (
        client.put(
            "/api/settings", json=dict(interval=60, timeout=3, threshold=3000)
        ).status_code
        == 422
    )
    assert (
        client.put(
            "/api/settings", json=dict(interval=60, timeout=6, threshold=2000)
        ).status_code
        == 200
    )
    assert client.get("/api/settings").json()["timeout"] == 6
    for action in ("http500", "http500", "restore"):
        row = client.post("/api/demo", json={"service_id": 1, "action": action}).json()
        assert row["code"] == (500 if action == "http500" else 200)
    events = [
        i
        for i in client.get("/api/incidents").json()
        if i["service_id"] == 1 and "500" in i["error"]
    ]
    assert events[0]["status"] == "resolved"
    assert len([e for e in events if e["duration"] < 60000]) == 1
    metrics = client.get("/metrics").text
    assert 'shc_failed_monitoring_checks_total{source="demo"} 2.0' in metrics
    assert 'shc_monitoring_checks_total{source="demo"} 3.0' in metrics
    assert TARGET not in metrics and "Portail" not in metrics


def test_legacy_database(configured):
    import os

    from backend.models import Settings

    engine = create_engine("sqlite:///" + os.environ["DATABASE_PATH"])
    Base.metadata.create_all(
        engine,
        tables=[
            Settings.__table__,
            Service.__table__,
            Check.__table__,
            monitor.Incident.__table__,
        ],
    )
    with Session(engine) as db:
        db.add(Settings(id=1, interval=300))
        db.add(Service(name="Existant", url=TARGET, demo=False, paused=True))
        db.commit()
    engine.dispose()
    for _ in range(2):
        with TestClient(create_app()) as api:
            login(api, configured)
            assert api.get("/api/settings").json()["interval"] == 300
            assert api.get("/api/services?demo=false").json()[0]["name"] == "Existant"
            assert len(api.get("/api/services").json()) == 10


def test_session_expiry_and_rate_limit(client):
    import time
    from unittest.mock import patch

    future = time.monotonic() + 9 * 3600
    with patch("backend.auth.time.monotonic", return_value=future):
        assert client.get("/api/logs").status_code == 401
    client.headers.clear()
    for _ in range(8):
        assert (
            client.post(
                "/api/login", json={"role": "observer", "password": "invalid"}
            ).status_code
            == 401
        )
    assert (
        client.post(
            "/api/login", json={"role": "observer", "password": "invalid"}
        ).status_code
        == 429
    )


def test_latency_threshold_and_log_export(client):
    assert (
        client.put(
            "/api/settings", json=dict(interval=300, timeout=6, threshold=1300)
        ).status_code
        == 200
    )
    changed = client.post("/api/demo", json={"service_id": 2, "action": "slow"}).json()
    assert changed["status"] == "slow" and changed["ms"] >= 1300
    assert len(client.get("/api/logs?all_rows=true&q=API").json()) == 961
    assert len(client.get("/api/logs?q=API&limit=20").json()) == 20
