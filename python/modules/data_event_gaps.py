# Copyright (C) 2026 Quopt IT Services B.V.
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
#
# This file is part of Quopt Studio. It is dual licensed. You may use it
# under the terms of:
#   - the GNU Affero General Public License, version 3, as published by the
#     Free Software Foundation (see the LICENSE file), or
#   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
#
# This program is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
#
"""data.event_gaps — the order of events per case and the time between them.

Kind `blocks` with one input: an event log, one row per event. Within every case the events are put in order of time;
events at the same moment keep the order of the rows. Rows without a case, an
event or a time are left out.

Output `data` is the log in that order with event_number, previous_event and
the time since it (`waited`, in the unit chosen; empty for the first event).
Output `steps` has a row for every "from, to" that occurs, with how often, in
how many cases, and the total, mean, median, 90th percentile and longest time;
the largest total first: that is where most time is spent. Output `cases` has
per case the first and last moment, the number of events, the duration and the
path; output `paths` counts the paths.

Times: ISO dates with or without a time of day, day-month-year, Excel serial
numbers and period codes (their first day), as data.dates reads them.
"""
import datetime as dt
import math
import re

import numpy as np

from block_common import ROW, fields, new_segments, repeated, schema_with, whole_keys
from qstudio.keytable import quantiles, runs_of
from data_dates import EXCEL0, parse
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, is_missing, label, labels, per_value, result, table

UNITS = {"days": 1.0, "hours": 24.0, "minutes": 1440.0}
CLOCK = re.compile(r"(\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})[T ](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?")


def moment(v):
    """Days since 30 December 1899 (with the time of day as a fraction), or None."""
    if is_missing(v):
        return None
    if isinstance(v, (int, float, np.floating)) and 20000 <= float(v) <= 80000:
        return float(v)
    frac = 0.0
    m = CLOCK.fullmatch(str(v).strip())
    if m:
        h, mi, s = int(m.group(2)), int(m.group(3)), int(m.group(4) or 0)
        if h > 23 or mi > 59 or s > 59:
            return None
        v, frac = m.group(1), (h * 3600 + mi * 60 + s) / 86400
    p = parse(v)
    return None if p is None else (p[1] - EXCEL0).days + frac


def _iso(x):
    d = dt.datetime(1899, 12, 30) + dt.timedelta(seconds=round(x * 86400))
    return d.date().isoformat() if d.time() == dt.time(0) else d.isoformat(sep=" ", timespec="minutes")


async def run(params, ctx, inputs):
    T = table(inputs, "data.event_gaps")
    cc = column(T, params.get("case"), "case")
    ec = column(T, params.get("event"), "event")
    tc = column(T, params.get("time"), "time")
    if len({cc, ec, tc}) < 3:
        raise ValueError("case, event and time must be three different columns")
    unit = params.get("unit", "days")
    if unit not in UNITS:
        raise ValueError(f"unit must be one of {', '.join(UNITS)}")
    for c in ("event_number", "previous_event", "waited"):
        if c in T.schema:
            raise ValueError(f"the table already has a column {c}; rename it first")
    k, store = UNITS[unit], ctx.store
    own = [(f"c{i}", f.type) for i, f in enumerate(T.schema.fields)]  # the columns of the table itself
    by_case, first = store.sorter(fields(("case", STRING), ("t", NUMBER), (ROW, NUMBER), *own), ["case", "t"]), store.key_table([STRING], ["min", "sum"])
    rows, read = 0, False
    async for b in T:
        case, event = labels(b, cc), labels(b, ec)
        ts = np.array([np.nan if v is None else v for v in per_value(moment, b[tc])], dtype=float)
        read = read or not np.isnan(ts).all()
        case = np.array(case, dtype=object)
        ok = ~np.isnan(ts) & np.not_equal(case, None) & np.not_equal(np.array(event, dtype=object), None)
        place = np.arange(rows, rows + b.num_rows, dtype=float)
        rows += b.num_rows
        by_case.add(Batch(by_case.schema, {"case": case, "t": ts, ROW: place, **{c: b[f] for (c, _), f in zip(own, T.schema.names)}}).filter(ok))
        first.add([case[ok]], [place[ok], np.ones(int(ok.sum()))])
    if rows and not read:
        raise ValueError(f"time: no value of '{tc}' could be read as a date or a time")
    # The cases in the order they first appear: the row a case starts with goes beside all its rows.
    starts = store.keep(fields(("at", NUMBER), ("n", NUMBER)))
    for _, (at, n) in first.blocks():
        starts.add(Batch(starts.schema, {"at": at, "n": n}))
    take = repeated(starts)
    log = store.sorter(fields(("at", NUMBER), ("case", STRING), ("t", NUMBER), *own), ["at"])
    for b in by_case.blocks():
        log.add(Batch(log.schema, {"at": take(b.num_rows)["at"], **{c: b[c] for c in log.schema.names[1:]}}))
    new = [("event_number", NUMBER), ("previous_event", STRING), ("waited", NUMBER)]
    data, cases = store.keep(schema_with(T.schema, new)), store.keep(fields(("case", STRING), ("first", STRING), ("last", STRING), ("events", NUMBER), ("duration", NUMBER), ("path", STRING)))
    gaps, in_cases = store.key_table([STRING, STRING, NUMBER], ["sum"]), store.key_table([STRING, STRING, NUMBER], ["sum"])
    paths, event = store.key_table([STRING, NUMBER], ["sum"]), own[T.schema.names.index(ec)][0]
    for b in whole_keys(log.blocks(), ["at"]):
        s, n = np.flatnonzero(new_segments([b["at"]], b.num_rows)), b.num_rows
        z = np.r_[s[1:], n]
        size, ev, t, later = z - s, np.array(per_value(label, b[event]), dtype=object), b["t"], np.ones(n, dtype=bool)
        later[s] = False
        before, wait = np.r_[[None], ev[:-1]], np.r_[np.nan, np.array([round(x, 6) for x in (np.diff(t) * k).tolist()])]
        before[s], wait[s] = None, np.nan
        data.add(Batch(data.schema, {**{f: b[c] for (c, _), f in zip(own, T.schema.names)}, "event_number": (np.arange(n) - np.repeat(s, size) + 1).astype(float), "previous_event": before, "waited": wait}))
        gaps.add([before[later], ev[later], wait[later] + 0.0], [np.ones(int(later.sum()))])
        in_cases.add([before[later], ev[later], b["at"][later]], [np.ones(int(later.sum()))])
        path = np.empty(len(s), dtype=object)
        path[:] = [" > ".join(ev[i:j]) for i, j in zip(s.tolist(), z.tolist())]
        length = np.array([round(x, 6) for x in ((t[z - 1] - t[s]) * k).tolist()])
        paths.add([path, length], [np.ones(len(s))])
        cases.add(Batch(cases.schema, {"case": b["case"][s], "first": np.array(per_value(_iso, t[s]), dtype=object), "last": np.array(per_value(_iso, t[z - 1]), dtype=object), "events": size.astype(float), "duration": length, "path": path}))
    steps = {}
    for keys, (n,) in gaps.blocks():
        for a, b, w, m in zip(*[c.tolist() for c in keys], n.tolist()):
            r = steps.setdefault((a, b), [0.0, 0.0, w, 0.0])
            r[0], r[1], r[2] = r[0] + m, r[1] + w * m, max(r[2], w)
    for (a, b, _), _ in in_cases.blocks():
        new, code = runs_of([a, b])
        for i, m in zip(new.tolist(), np.bincount(code).tolist()):
            steps[a[i], b[i]][3] += m
    whole = sum(s[1] for s in steps.values())
    for (a, b), _, q in quantiles(gaps, 2, [0.5, 0.9]):
        for x, y, (half, p90) in zip(a.tolist(), b.tolist(), q.tolist()):
            n, total, longest, held = steps[x, y]
            steps[x, y] = [x, y, n, held, total, 100 * total / whole if whole else math.nan, total / n, half, p90, longest]
    listed = sorted(steps.values(), key=lambda s: (-s[4], -s[2], s[0], s[1]))
    if ctx is not None:
        ctx.note(cases=cases.num_rows, events=data.num_rows, rows_left_out=rows - data.num_rows, unit=unit)
    ranked = store.sorter(fields(("path", STRING), ("cases", NUMBER), ("median_duration", NUMBER)), [("cases", {"descending": True}), "path"])
    for (p,), n, q in quantiles(paths, 1, [0.5]):
        ranked.add(Batch(ranked.schema, {"path": p, "cases": n, "median_duration": q[:, 0]}))
    shares = store.keep(fields(("path", STRING), ("cases", NUMBER), ("share_pct", NUMBER), ("median_duration", NUMBER)))
    for b in ranked.blocks():
        shares.add(Batch(shares.schema, {**b.columns, "share_pct": 100 * b["cases"] / cases.num_rows}))
    return {"data": data,
            "steps": result([("from_event", STRING), ("to_event", STRING), ("times", NUMBER), ("cases", NUMBER), ("total", NUMBER), ("share_pct", NUMBER),
                             ("mean", NUMBER), ("median", NUMBER), ("p90", NUMBER), ("longest", NUMBER)], listed),
            "cases": cases, "paths": shares}
