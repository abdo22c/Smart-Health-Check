"""Synthetic campus history. This module never performs network requests."""

import json
import math
import random
from collections import Counter

from sqlalchemy import delete, func, insert, select

from .models import Archive, Check, Incident, Service
from .monitor import now, services

CAMPUS = [
    ("portail", "Portail universitaire", 132),
    ("api", "API étudiants", 205),
    ("elearning", "Plateforme Moodle", 245),
    ("auth", "Service d'authentification", 112),
    ("paiement", "Service de paiement", 295),
    ("inscriptions", "API des inscriptions", 185),
    ("bibliotheque", "Bibliothèque numérique", 159),
    ("messagerie", "Service de messagerie", 218),
    ("examens", "Plateforme des examens", 268),
    ("resultats", "Service des résultats", 151),
]
MINUTE = 60_000


def seed_demo(db, reset=False):
    if reset:
        db.execute(delete(Service).where(Service.demo.is_(True)))
    existing = {s.url: s for s in services(db, True)}
    at = now()
    for i, (slug, name, base) in enumerate(CAMPUS):
        url = f"https://{slug}.campus.invalid"
        s = existing.get(url)
        if s:
            # Preserve v1 edits, raw measurements and any incidents.
            if s.name in ("Service authentification", "Plateforme e-learning"):
                s.name = name
            first = db.scalar(
                select(func.min(Check.time)).where(Check.service_id == s.id)
            )
            age = math.ceil((at - (first or at)) / MINUTE) + 1
        else:
            s = Service(
                name=name,
                url=url,
                demo=True,
                scenario={4: "down", 8: "slow"}.get(i, "up"),
            )
            db.add(s)
            db.flush()
            age = 480
        rng = random.Random(79 + i)
        # (minutes before now, length in minutes). Spaced apart to avoid overlap.
        outages = [
            (day * 1440 + rng.randint(50, 1200), rng.randint(3, 27))
            for day in rng.sample(range(1, 29), 2 + i % 6)
        ]
        outages += {
            1: [(163, 7)],
            2: [(402, 12)],
            4: [(6, 7)],
            5: [(750, 9)],
            6: [(1190, 4)],
            9: [(940, 16)],
        }.get(i, [])
        failed = {}
        for start, length in outages:
            if s.url in existing and start - length < age:
                continue
            code = 500 if length < 9 and start != 6 else 503
            error = (
                "HTTP 500 · Erreur interne du serveur"
                if code == 500
                else "HTTP 503 · Service indisponible"
            )
            db.add(
                Incident(
                    service_id=s.id,
                    start=at - start * MINUTE,
                    end=at - (start - length) * MINUTE if start >= length else None,
                    error=error,
                )
            )
            for minute in range(start - length + 1, start + 1):
                failed[minute] = (code, error)

        def latency(m):
            wave = (
                35 * math.sin(m / 165)
                + 23 * math.cos(m / 37 + i)
                + 16 * math.sin(m / 8)
            )
            peak = 130 * math.exp(-(((m % 580 - 252) / 32) ** 2))
            return max(42, round(base + wave + peak + rng.gauss(0, 21)))

        buckets = []
        for m in range(age, 43200, 30):
            samples = [latency(m + j * 5) for j in range(6)]
            if rng.random() < 0.005 or (i == 3 and m == 600):
                samples[0] += 1200
            buckets.append(
                dict(
                    service_id=s.id,
                    time=at - (m + 14) * MINUTE,
                    failed=sum(k in failed for k in range(m, m + 30)),
                    slow=5 * sum(n >= 1000 for n in samples),
                    distribution=json.dumps(
                        {k: n * 5 for k, n in Counter(samples).items()}
                    ),
                )
            )
        if buckets:
            db.execute(insert(Archive), buckets)
        if url in existing:
            continue
        rows = []
        for m in reversed(range(age)):
            code, error = failed.get(m, (200, None))
            slow = (
                (i == 8 and m < 9)
                or (i == 0 and 51 <= m <= 53)
                or (i == 2 and 280 <= m < 286)
            )
            ms = latency(m) + (rng.randint(1000, 1380) if slow else 350 if error else 0)
            rows.append(
                dict(
                    service_id=s.id,
                    time=at - m * MINUTE,
                    code=code,
                    ms=ms,
                    status="down" if error else "slow" if slow else "up",
                    error=error,
                )
            )
        db.execute(insert(Check), rows)
