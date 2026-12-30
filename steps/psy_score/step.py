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
"""psy.score — scale scores from item answers.

Kind `blocks`. Reversed items become min + max - answer. A scale score is
the sum or mean of its items; with up to max_missing missing answers a sum
is prorated (mean of the answered items × number of items), a mean uses the
answered items; with more missing answers the score is empty. Ipsative
(forced-choice) scoring counts, per scale, the items where the person chose
the option that belongs to that scale; the scale scores of a person then add
up to the number of answered items, which is why ipsative scales are not
independent (and alpha does not apply).
"""
import numpy as np

from block_common import rowwise
from fit_common import Moments
from qstudio.table import NUMBER, STRING
from stats_common import column, label, labels, numbers, result, table, with_columns
from stats_reliability import alpha_of


async def run(params, ctx, inputs=None):
    data = table(inputs, "psy.score")
    entries = list(params.get("items") or [])
    if not entries:
        raise ValueError("items: add the items, each with its scale")
    method = params.get("method", "sum")
    if method not in ("sum", "mean", "ipsative"):
        raise ValueError("method must be sum, mean or ipsative")
    scales = {}
    for k, e in enumerate(entries, 1):
        sc = str(e.get("scale") or "").strip()
        if not sc:
            raise ValueError(f"item {k}: give the scale it counts for")
        column(data, e.get("item"), f"item {k}", numeric=method != "ipsative")
        if method == "ipsative" and (e.get("option") in (None, "")):
            raise ValueError(f"item {k} ({e.get('item')}): an ipsative item needs the option that scores for {sc}")
        scales.setdefault(sc, []).append(e)
    items = sorted({e["item"] for e in entries})
    consistency = params.get("consistency")
    if method == "ipsative":
        def score(b):
            """The new columns of a block, and per scale its scores."""
            given = {it: np.array(["" if v is None else v for v in labels(b, it)], dtype=object) for it in items}
            sums, new = {}, []
            for sc, es in scales.items():
                sums[sc] = sum((np.equal(given[e["item"]], label(e["option"])).astype(float) for e in es), np.zeros(b.num_rows))
                new.append((sc, NUMBER, sums[sc]))
            if consistency:
                answered = sum((np.not_equal(a, "").astype(float) for a in given.values()), np.zeros(b.num_rows))
                new.append(("answered_items", NUMBER, answered))
                new.append(("consistent", STRING, np.where(sum(sums.values()) == answered, "yes", "no").astype(object)))
            return new, sums
    else:
        lo, hi = params.get("scale_min"), params.get("scale_max")
        if lo is None or hi is None:
            low, high = np.nan, np.nan
            async for b in data:
                for c in items:
                    low, high = np.fmin(low, np.fmin.reduce(numbers(b, c), initial=np.nan)), np.fmax(high, np.fmax.reduce(numbers(b, c), initial=np.nan))
            lo, hi = float(low) if lo is None else lo, float(high) if hi is None else hi
        turn, mm = float(lo) + float(hi), int(params.get("max_missing") or 0)
        full = {sc: Moments(len(es)) for sc, es in scales.items()}

        def score(b, count=False):
            sums, new = {}, []
            for sc, es in scales.items():
                X = np.column_stack([(turn - numbers(b, e["item"])) if e.get("reversed") else numbers(b, e["item"]) for e in es])
                miss = np.isnan(X).sum(axis=1)
                k = X.shape[1]
                with np.errstate(all="ignore"):
                    mean = np.where(miss < k, np.nansum(X, axis=1) / np.maximum(1, k - miss), np.nan)
                s = np.where(miss <= mm, mean * k if method == "sum" else mean, np.nan)
                sums[sc] = s
                new += [(sc, NUMBER, s), (f"{sc}_missing", NUMBER, miss.astype(float))]
                if count:
                    full[sc].add(X[miss == 0])
            if consistency:
                A = np.column_stack([numbers(b, c) for c in items])
                same = np.isfinite(A).all(axis=1) & (A == A[:, :1]).all(axis=1)
                new.append(("straight_lining", STRING, np.where(same, "yes", "no").astype(object)))
            return new, sums
    figures = {sc: [Moments(1), np.inf, -np.inf] for sc in scales}
    async for b in data:
        for sc, s in (score(b) if method == "ipsative" else score(b, True))[1].items():
            s = s[np.isfinite(s)]
            f = figures[sc]
            if len(s):
                f[0].add(s[:, None])
                f[1], f[2] = min(f[1], float(s.min())), max(f[2], float(s.max()))
    srows = []
    for sc, es in scales.items():
        m, least, most = figures[sc]
        a = alpha_of(full[sc].S / (full[sc].n - 1)) if method != "ipsative" and len(es) > 1 and full[sc].n > 2 else None
        srows.append([sc, float(len(es)), float(m.n), float(m.mean[0]) if m.n else None, float(np.sqrt(m.var()[0])) if m.n > 1 else None,
                      least if m.n else None, most if m.n else None, a])
    return {"data": rowwise(data, lambda b: with_columns(b, score(b)[0])),
            "scales": result([("scale", STRING), ("items", NUMBER), ("persons", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("min", NUMBER), ("max", NUMBER), ("alpha", NUMBER)], srows)}
