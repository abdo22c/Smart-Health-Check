import math
import random
import time
from statistics import mean

from sqlalchemy import delete, select

from .models import Check, Incident, Service

NAMES = [
    "Portail universitaire",
    "API étudiants",
    "Service authentification",
    "Plateforme e-learning",
    "Service de paiement",
]
SLUGS = ["portail", "api", "auth", "elearning", "paiement"]
HOUR = 3600_000


def now():
    return time.time_ns() // 1_000_000


def simulated(s):
    if s.scenario == "down":
        return 503, random.randint(300, 520), "HTTP 503 · Service indisponible"
    if s.scenario == "slow":
        return 200, random.randint(1400, 1900), None
    return 200, random.randint(90, 265), None


def record(db, service, result, timestamp=None, seed=False):
    code, ms, error = result
    at = timestamp if timestamp is not None else now()
    status = "down" if error else ("slow" if ms >= 1000 else "up")
    check = Check(
        service_id=service.id, time=at, code=code, ms=ms, status=status, error=error
    )
    db.add(check)
    if not seed or error:
        incident = db.scalar(
            select(Incident).where(
                Incident.service_id == service.id, Incident.end.is_(None)
            )
        )
        if error and not incident:
            db.add(Incident(service_id=service.id, start=at, error=error))
        elif not error and incident:
            incident.end = at
    if not seed:
        threshold = db.scalar(
            select(Check.id)
            .where(Check.service_id == service.id)
            .order_by(Check.id.desc())
            .offset(500)
            .limit(1)
        )
        if threshold is not None:
            db.execute(
                delete(Check).where(
                    Check.service_id == service.id, Check.id <= threshold
                )
            )
    return check


def seed_demo(db):
    """Replace only synthetic services. Use the same state transitions as live checks."""
    db.execute(delete(Service).where(Service.demo.is_(True)))
    at = now()
    rng = random.Random(39)
    # Ages of failed samples in five-minute units.
    failures = {1: {115, 116, 117}, 3: {41, 42}, 4: {1, 0}}
    for i, name in enumerate(NAMES):
        s = Service(name=name, url=f"https://{SLUGS[i]}.campus.invalid", demo=True)
        db.add(s)
        db.flush()
        for age in range(287, -1, -1):
            was_down = s.scenario == "down"
            s.scenario = "down" if age in failures.get(i, set()) else "up"
            wave = (
                36 * math.sin(age / 8)
                + 21 * math.cos(age / 4)
                + 23 * math.sin(age / 2.7)
            )
            peak = sum(135 * math.exp(-(((age - x) / 4) ** 2)) for x in [55, 139, 217])
            ms = round(117 + i * 27 + wave + peak + rng.randint(-35, 35))
            result = (
                (503, 320, "HTTP 503 · Service indisponible")
                if s.scenario == "down"
                else (200, ms, None)
            )
            record(db, s, result, at - age * 300_000, seed=not was_down)
        db.flush()


def services(db, demo):
    return db.scalars(
        select(Service).where(Service.demo == demo).order_by(Service.id)
    ).all()


def history(db, sid):
    return db.scalars(
        select(Check).where(Check.service_id == sid).order_by(Check.id)
    ).all()


def availability(rows):
    return (
        round(100 * sum(c.status != "down" for c in rows) / len(rows), 2)
        if rows
        else None
    )


def summary(s, rows):
    last = rows[-1] if rows else None
    return {
        "id": s.id,
        "name": s.name,
        "url": s.url,
        "demo": s.demo,
        "paused": s.paused,
        "status": "paused" if s.paused else last.status if last else "pending",
        "code": last.code if last else None,
        "ms": last.ms if last else None,
        "last": last.time if last else None,
        "uptime": availability(rows),
    }


def incidents(db, demo, since=0):
    query = (
        select(Incident, Service.name)
        .join(Service)
        .where(Service.demo == demo, (Incident.end.is_(None)) | (Incident.end >= since))
        .order_by(Incident.start.desc(), Incident.id.desc())
    )
    return [
        {
            "id": row.id,
            "service_id": row.service_id,
            "name": name,
            "start": row.start,
            "end": row.end,
            "duration": (row.end or now()) - row.start,
            "error": row.error,
            "demo": demo,
            "status": "resolved" if row.end else "open",
        }
        for row, name in db.execute(query)
    ]


def dashboard(db, demo, hours):
    at = now()
    start = at - hours * HOUR
    count = 60
    buckets = [[] for _ in range(count)]
    items, all_checks, current = [], [], []
    for s in services(db, demo):
        rows = history(db, s.id)
        item = summary(s, rows)
        window = [c for c in rows if c.time >= start]
        all_checks.extend(window)
        if window and not s.paused:
            current.append(window[-1])
        bars = ["empty"] * count
        for c in window:
            index = min(count - 1, (c.time - start) * count // (at - start))
            buckets[index].append(c)
            if bars[index] != "down" and (bars[index] != "slow" or c.status == "down"):
                bars[index] = c.status
        # The rightmost segment and line point show the latest state immediately.
        if window:
            bars[-1] = window[-1].status
        item.update(bars=bars, window_uptime=availability(window))
        items.append(item)
    events = incidents(db, demo, start)
    series = []
    for i, group in enumerate(buckets):
        if i == count - 1 and current:
            group = current
        series.append(
            {
                "time": start + (i + 1) * hours * HOUR // count,
                "ms": round(mean(c.ms for c in group)) if group else None,
                "uptime": availability(group),
                "active": len({c.service_id for c in group}),
                "online": sum(
                    c.status != "down"
                    for c in {c.service_id: c for c in group}.values()
                ),
                "failures": sum(c.status == "down" for c in group),
            }
        )
    return {
        "time": at,
        "demo": demo,
        "services": items,
        "series": series,
        "uptime": availability(all_checks),
        "total": len(items),
        "average": round(mean(c.ms for c in current)) if current else None,
        "incident_count": len(events),
        "open": sum(not e["end"] for e in events),
        "recent": events[:5],
    }
