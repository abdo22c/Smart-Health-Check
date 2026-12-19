"""Monitoring writes, retention and incident transitions. Times are Unix milliseconds."""

import json
import random
import time
from collections import Counter

from sqlalchemy import delete, select

from .models import Archive, Check, Incident, Service

HOUR = 3_600_000
BUCKET = HOUR // 2
MONTH = 720 * HOUR


def now():
    return time.time_ns() // 1_000_000


def simulated(s, threshold=1000):
    if s.scenario == "down":
        return 503, random.randint(450, 860), "HTTP 503 · Service indisponible"
    if s.scenario == "http500":
        return 500, random.randint(350, 600), "HTTP 500 · Erreur interne du serveur"
    if s.scenario == "slow":
        return 200, threshold + random.randint(480, 1100), None
    return 200, min(threshold - 1, random.randint(95, 285)), None


def archive(db, c):
    # Only archive rows about to leave the detailed log. No double counting.
    key = (c.service_id, c.time // BUCKET * BUCKET)
    row = db.get(Archive, key)
    if not row:
        row = Archive(
            service_id=key[0], time=key[1], failed=0, slow=0, distribution="{}"
        )
        db.add(row)
    counts = Counter(json.loads(row.distribution))
    counts[str(c.ms)] += 1
    row.distribution = json.dumps(counts)
    row.failed += int(c.status == "down")
    row.slow += int(c.status == "slow")


def prune(db):
    cutoff = now() - MONTH
    db.execute(delete(Archive).where(Archive.time < cutoff - BUCKET))
    db.execute(delete(Incident).where(Incident.end < cutoff))


def record(db, service, result, timestamp=None, threshold=1000):
    code, ms, error = result
    at = timestamp if timestamp is not None else now()
    status = "down" if error else "slow" if ms >= threshold else "up"
    check = Check(
        service_id=service.id, time=at, code=code, ms=ms, status=status, error=error
    )
    db.add(check)
    incident = db.scalar(
        select(Incident).where(
            Incident.service_id == service.id, Incident.end.is_(None)
        )
    )
    if error and not incident:
        db.add(Incident(service_id=service.id, start=at, error=error))
    elif not error and incident:
        incident.end = at
    expired = db.scalars(
        select(Check)
        .where(Check.service_id == service.id)
        .order_by(Check.id.desc())
        .offset(500)
    ).all()
    for c in expired:
        archive(db, c)
        db.delete(c)
    return check


def services(db, demo):
    return db.scalars(
        select(Service).where(Service.demo == demo).order_by(Service.id)
    ).all()


def history(db, sid):
    return db.scalars(
        select(Check).where(Check.service_id == sid).order_by(Check.id)
    ).all()


def summary(s, rows):
    last = rows[-1] if rows else None
    return dict(
        id=s.id,
        name=s.name,
        url=s.url,
        demo=s.demo,
        paused=s.paused,
        status="paused" if s.paused else last.status if last else "pending",
        code=last.code if last else None,
        ms=last.ms if last else None,
        last=last.time if last else None,
        uptime=round(100 * sum(c.status != "down" for c in rows) / len(rows), 2)
        if rows
        else None,
    )


def incidents(db, demo, since=0):
    at = now()
    query = (
        select(Incident, Service.name)
        .join(Service)
        .where(Service.demo == demo, (Incident.end.is_(None)) | (Incident.end >= since))
        .order_by(Incident.start.desc(), Incident.id.desc())
    )
    result = []
    for row, name in db.execute(query):
        duration = (row.end or at) - row.start
        internal = "500" in row.error
        critical = not internal or duration >= 5 * 60_000
        result.append(
            dict(
                id=row.id,
                service_id=row.service_id,
                name=name,
                start=row.start,
                end=row.end,
                duration=duration,
                error=row.error,
                demo=demo,
                status="resolved" if row.end else "open",
                title="Erreur interne HTTP 500"
                if internal
                else "Interruption de service",
                severity="critical" if critical else "major",
            )
        )
    return result
