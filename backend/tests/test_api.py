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
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def client(configured):
    with TestClient(create_app(), headers=configured) as api:
        yield api


def test_first_launch_and_docs(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    assert (
        client.get("/openapi.json").json()["info"]["version"]
        == client.get("/version").json()["version"]
    )
    d = client.get("/api/dashboard").json()
    assert d["total"] == 5 and d["open"] == 1
    assert len(d["series"]) == 60 and 95 < d["uptime"] < 100
    assert all(s["demo"] for s in d["services"])
    assert client.get("/api/services?demo=false").json() == []
    assert client.get("/api/dashboard?hours=7").status_code == 422


def test_read_only(configured, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "")
    with TestClient(create_app(), headers=configured) as api:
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

    assert simulate("down")["code"] == 503
    simulate("down")
    assert client.get("/api/dashboard").json()["open"] == 2
    assert client.post(f"/api/checks/{sid}").json()["status"] == "down"
    assert simulate("slow")["ms"] >= 1000
    d = client.get("/api/dashboard").json()
    assert d["services"][0]["bars"][-1] == "slow"
    assert d["open"] == 1 and d["series"][-1]["ms"] > 300
    assert simulate("restore")["status"] == "up"
    incidents = [
        e for e in client.get("/api/incidents").json() if e["service_id"] == sid
    ]
    assert len(incidents) == 1 and incidents[0]["end"] >= incidents[0]["start"]
    assert len(client.get("/api/logs?q=portail&status=down").json()) == 3
    assert client.get("/api/checks?status=slow&limit=1").json()[0]["demo"]


def test_live_service_lifecycle(client, monkeypatch):
    codes = iter([200, 503, 500, 204])

    async def mock_status(url):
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
    with TestClient(app, headers=configured) as api:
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
