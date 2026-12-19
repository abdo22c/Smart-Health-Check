"""Period reports combine disjoint detailed checks and archived latency histograms."""

import json
import math
from collections import Counter, defaultdict
from statistics import mean

from sqlalchemy import select

from .models import Archive, Check, Settings
from .monitor import HOUR, incidents, now, services, summary


class Stats:
    def __init__(self):
        self.count = self.failed = self.slow = self.total = 0
        self.freq = Counter()

    def add(self, n, failed, slow, total, hist=None):
        self.count += n
        self.failed += failed
        self.slow += slow
        self.total += total
        if hist:
            self.freq.update(hist)

    def metrics(self):
        return dict(
            checks=self.count,
            success=self.count - self.failed,
            failures=self.failed,
            uptime=round(100 * (1 - self.failed / self.count), 3)
            if self.count
            else None,
            ms=round(self.total / self.count) if self.count else None,
        )

    def performance(self):
        result = self.metrics()
        rank = math.ceil(self.count * 0.95)
        p95 = None
        for value, count in sorted(self.freq.items()):
            rank -= count
            if rank <= 0:
                p95 = value
                break
        return dict(
            result,
            minimum=min(self.freq, default=None),
            maximum=max(self.freq, default=None),
            p95=p95,
        )

    def state(self):
        if not self.count:
            return "empty"
        return "down" if self.failed else "slow" if self.slow else "up"


def dashboard(db, demo, hours, service_id=None, allowed=None):
    at = now()
    span = hours * HOUR
    start = at - span
    n = {1: 60, 6: 36, 24: 48, 168: 56, 720: 60}[hours]
    all_services = [
        s
        for s in services(db, demo)
        if (service_id is None or s.id == service_id)
        and (allowed is None or s.url in allowed)
    ]
    ids = {s.id for s in all_services}
    raw = defaultdict(list)
    for row in db.scalars(
        select(Check).where(Check.service_id.in_(ids)).order_by(Check.id)
    ):
        raw[row.service_id].append(row)
    archives = defaultdict(list)
    query = select(
        Archive.service_id,
        Archive.time,
        Archive.distribution,
        Archive.failed,
        Archive.slow,
    ).where(Archive.service_id.in_(ids), Archive.time >= start - span)
    for sid, t, hist, failed, slow in db.execute(query):
        archives[sid].append(
            (t, {int(k): v for k, v in json.loads(hist).items()}, failed, slow)
        )
    events = [e for e in incidents(db, demo, start - span) if e["service_id"] in ids]
    recent = [e for e in events if not e["end"] or e["end"] >= start]
    period = [Stats(), Stats()]
    by_service = [[], []]
    buckets = [Stats() for _ in range(n)]
    active = [0] * n
    degraded = [0] * n
    items = []
    old_slow = 0
    for s in all_services:
        rows = raw[s.id]
        item = summary(s, rows)
        totals = [Stats(), Stats()]
        bars = [Stats() for _ in range(n)]
        last_before = None
        samples = archives[s.id] + [
            (c.time, {c.ms: 1}, int(c.status == "down"), int(c.status == "slow"))
            for c in rows
        ]
        for t, hist, failed, slow in samples:
            if t < start - span:
                continue
            idx = int(t < start)
            values = (
                sum(hist.values()),
                failed,
                slow,
                sum(k * v for k, v in hist.items()),
            )
            totals[idx].add(*values, hist)
            period[idx].add(*values)
            if idx:
                if last_before is None or t > last_before[0]:
                    last_before = (t, slow > 0 and not failed)
            else:
                b = min(n - 1, (t - start) * n // span)
                bars[b].add(*values)
                buckets[b].add(*values)
        if last_before:
            old_slow += last_before[1]
        for j, b in enumerate(bars):
            active[j] += int(b.count > 0)
            degraded[j] += int(b.state() == "slow")
        for idx in (0, 1):
            if totals[idx].count:
                by_service[idx].append(totals[idx].metrics()["uptime"])
        states = [b.state() for b in bars]
        item.update(
            bars=states,
            performance=totals[0].performance(),
            window_uptime=totals[0].metrics()["uptime"],
        )
        items.append(item)

    def open_at(t):
        return sum(e["start"] <= t and (not e["end"] or e["end"] > t) for e in events)

    series = []
    for i, b in enumerate(buckets):
        t = start + (i + 1) * span // n
        series.append(
            dict(
                time=t,
                **b.metrics(),
                active=active[i],
                degraded=degraded[i],
                open=open_at(t),
                incidents=sum(t - span // n < e["start"] <= t for e in events),
            )
        )

    def kpi(idx):
        stats = period[idx].metrics()
        return dict(
            uptime=round(mean(by_service[idx]), 3) if by_service[idx] else None,
            total=len(by_service[1]) if idx else len(items),
            average=stats["ms"],
            rate=stats["uptime"],
            open=open_at(start - 1 if idx else at),
            degraded=old_slow if idx else sum(s["status"] == "slow" for s in items),
        )

    return dict(
        time=at,
        start=start,
        demo=demo,
        services=items,
        series=series,
        **kpi(0),
        previous=kpi(1) if period[1].count and hours < 720 else None,
        interval=db.get(Settings, 1).interval,
        checks=period[0].count,
        failed=period[0].failed,
        incident_count=len(recent),
        recent=recent,
    )


def public_status(data):
    # Deliberately project fields so new detail fields cannot leak through /status.
    return dict(
        time=data["time"],
        demo=data["demo"],
        start=data["start"],
        services=[
            {k: s[k] for k in ("name", "status", "window_uptime", "bars")}
            for s in data["services"]
        ],
        recent=[
            {k: e[k] for k in ("name", "start", "end", "duration", "status")}
            for e in data["recent"][:6]
        ],
    )
