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

Kind `combine` with one input: an event log, one row per event, read whole (at
most 1,000,000 rows). Within every case the events are put in order of time;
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

from data_dates import EXCEL0, parse
from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, keep_rows, label, result, table, with_columns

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


def combine(params, ctx, inputs=None):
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
    cs, es, ts = T[cc].tolist(), T[ec].tolist(), [moment(v) for v in T[tc].tolist()]
    if T.num_rows and not any(t is not None for t in ts):
        raise ValueError(f"time: no value of '{tc}' could be read as a date or a time")
    cases = {}
    for i in range(T.num_rows):
        if not (is_missing(cs[i]) or is_missing(es[i]) or ts[i] is None):
            cases.setdefault(label(cs[i]), []).append(i)
    idx, nr, prev, wait, gaps, per_case, paths = [], [], [], [], {}, [], {}
    k = UNITS[unit]
    for case, ix in cases.items():
        ix.sort(key=lambda i: ts[i])  # stable: the same moment keeps the row order
        for n, i in enumerate(ix):
            p = ix[n - 1] if n else None
            w = None if p is None else round((ts[i] - ts[p]) * k, 6)
            idx.append(i)
            nr.append(float(n + 1))
            prev.append(None if p is None else label(es[p]))
            wait.append(np.nan if w is None else w)
            if p is not None:
                gaps.setdefault((label(es[p]), label(es[i])), []).append((w, case))
        path = " > ".join(label(es[i]) for i in ix)
        length = round((ts[ix[-1]] - ts[ix[0]]) * k, 6)
        per_case.append([case, _iso(ts[ix[0]]), _iso(ts[ix[-1]]), float(len(ix)), length, path])
        paths.setdefault(path, []).append(length)
    steps = []
    for (a, b), g in gaps.items():
        w = np.array([x[0] for x in g])
        steps.append([a, b, float(len(w)), float(len({x[1] for x in g})), float(w.sum()), float(w.mean()), float(np.median(w)), float(np.quantile(w, 0.9)), float(w.max())])
    whole = sum(s[4] for s in steps)
    for s in steps:
        s.insert(5, 100 * s[4] / whole if whole else math.nan)
    steps.sort(key=lambda s: (-s[4], -s[2], s[0], s[1]))
    if ctx is not None:
        ctx.note(cases=len(cases), events=len(idx), rows_left_out=T.num_rows - len(idx), unit=unit)
    D = with_columns(keep_rows(T, np.array(idx, dtype=np.int64)), [("event_number", NUMBER, np.array(nr, dtype=float)), ("previous_event", STRING, prev), ("waited", NUMBER, np.array(wait, dtype=float))])
    ranked = sorted(paths.items(), key=lambda x: (-len(x[1]), x[0]))
    return {"data": D,
            "steps": result([("from_event", STRING), ("to_event", STRING), ("times", NUMBER), ("cases", NUMBER), ("total", NUMBER), ("share_pct", NUMBER),
                             ("mean", NUMBER), ("median", NUMBER), ("p90", NUMBER), ("longest", NUMBER)], steps),
            "cases": result([("case", STRING), ("first", STRING), ("last", STRING), ("events", NUMBER), ("duration", NUMBER), ("path", STRING)], per_case),
            "paths": result([("path", STRING), ("cases", NUMBER), ("share_pct", NUMBER), ("median_duration", NUMBER)],
                            [[p, float(len(x)), 100 * len(x) / len(cases), float(np.median(x))] for p, x in ranked])}
