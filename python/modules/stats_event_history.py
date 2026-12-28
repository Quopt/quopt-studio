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
"""stats.event_history — discrete-time event history analysis (Allison 1982;
Box-Steffensmeier & Jones 2004).

Input: one row per unit with its id, the period in which the event happened
or the unit was last seen, whether the event happened (or which kind of
event, for competing risks) and predictors. The step expands this to
person-period data (one row per unit and period at risk) and fits
  - one event type: a logit of the event in a period on the baseline (period
    dummies, a linear or a quadratic time trend) and the predictors;
  - competing risks: a multinomial logit with "no event" as the reference.
Units with the event leave the risk set after it; censored units after
their last period. Also: the life table (at risk, events and the hazard per
period and type).
"""
import math
from collections import Counter

import numpy as np

from fit_common import CELLS, Terms, logit_parts, newton
from econ_common import COEF_COLS, coef_rows
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, numbers, per_value, result, table

BASE = ("dummies", "linear", "quadratic")


async def run(params, ctx, inputs=None):
    T = table(inputs, "Model event histories")
    tc = column(T, params.get("time"), "time", numeric=True)
    ec = column(T, params.get("event"), "event")
    preds = list(params.get("predictors") or [])
    base = params.get("baseline", "dummies")
    if base not in BASE:
        raise ValueError(f"baseline must be one of {', '.join(BASE)}")
    terms = Terms(T, preds, categorical=params.get("categorical") or [], constant=False)
    kinds = {}  # what an event is called, numbered in the order they appear; 0: censored
    none_vals = {"0", "0.0", "no", "none", "censored", "false", ""}
    kept = ctx.store.keep(Schema([Field("t", NUMBER), Field("kind", NUMBER), *terms.fields]))
    whole, ends, events = True, Counter(), Counter()  # per last period (and kind): how many units

    def code(v):
        s = label(v)
        return 0.0 if s.strip().lower() in none_vals else float(kinds.setdefault(s, len(kinds) + 1))

    async for b in T:
        t = numbers(b, tc)
        cols, keep = terms.read(b)
        keep &= ~np.isnan(t) & np.array(per_value(lambda v: not is_missing(v), b[ec]), dtype=bool)
        t = t[keep]
        whole = whole and not (t < 1).any() and np.allclose(t, np.round(t))
        k = np.array(per_value(code, b[ec][keep]), dtype=float)
        t = np.trunc(t)
        kept.add(Batch(kept.schema, {"t": t, "kind": k, **{c: a[keep] for c, a in cols.items()}}))
        ends.update(t.tolist())
        events.update(zip(t.tolist(), k.tolist()))
    terms.close()
    names = terms.names
    if not whole:
        raise ValueError("time must be whole periods from 1 (the period of the event or the last period seen)")
    types = sorted({k for k, c in kinds.items() if any(x == c for _, x in events)})
    if not types:
        raise ValueError("event: no events (all rows are censored)")
    competing = len(types) > 1
    place = np.zeros(len(kinds) + 1)
    for i, ty in enumerate(types, 1):
        place[kinds[ty]] = i
    P = int(max(ends))
    n_rows = int(sum(t * c for t, c in ends.items()))
    bnames = [f"period {p}" for p in range(1, P + 1)] if base == "dummies" else ["(constant)", "time"] + (["time squared"] if base == "quadratic" else [])
    allnames = bnames + names
    nb, width = len(bnames), len(allnames)

    def blocks():
        """One row per unit and period, from 1 to its last period, made for a few units at a time."""
        for b in kept:
            last = b["t"].astype(np.int64)
            parts = np.cumsum(last) // max(1, CELLS // width)
            starts = np.flatnonzero(np.r_[True, parts[1:] != parts[:-1]])
            for i, j in zip(starts, np.r_[starts[1:], len(last)]):
                s = Batch(b.schema, {c: a[i:j] for c, a in b.columns.items()})
                n = last[i:j]
                end = np.cumsum(n)
                pt = np.arange(1, end[-1] + 1) - np.repeat(end - n, n)
                y = np.zeros(len(pt))
                y[end - 1] = place[s["kind"].astype(np.intp)]
                X = np.zeros((len(pt), width))
                if base == "dummies":
                    X[np.arange(len(pt)), pt - 1] = 1
                else:
                    X[:, 0], X[:, 1] = 1, pt
                    if base == "quadratic":
                        X[:, 2] = pt.astype(float) ** 2
                X[:, nb:] = np.repeat(terms.matrix(s), n, axis=0)
                yield X, y, None

    life = []
    at = kept.num_rows
    for p in range(1, P + 1):
        for ty in types:
            e = events[(float(p), float(kinds[ty]))]
            life.append([p, ty, at, e, e / at if at else None])
        at -= ends[float(p)]
    coef = []
    b, ll, H = newton(logit_parts(blocks, len(types) + 1, width), np.zeros(width * len(types)), n_rows, 300 if competing else 200)
    se = np.sqrt(np.diag(np.linalg.inv(-H)))
    for i, ty in enumerate(types):
        own = slice(i * width, (i + 1) * width)
        for r in coef_rows(allnames, b[own], se[own], prefix=(ty,)):
            coef.append(r + [math.exp(r[2]) if r[2] is not None and abs(r[2]) < 700 else None])
    if hasattr(ctx, "note"):
        ctx.note(units=kept.num_rows, person_periods=n_rows, types=len(types))
    return {
        "coefficients": result([("event_type", STRING)] + COEF_COLS + [("odds_ratio", NUMBER)], coef),
        "life_table": result([("period", NUMBER), ("event_type", STRING), ("at_risk", NUMBER), ("events", NUMBER), ("hazard", NUMBER)], life),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["units", kept.num_rows], ["person_periods", n_rows], ["events", sum(c for (_, k), c in events.items() if k)], ["event_types", len(types)], ["log_likelihood", ll]]),
    }
