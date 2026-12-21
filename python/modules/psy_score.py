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

Kind `combine`. Reversed items become min + max - answer. A scale score is
the sum or mean of its items; with up to max_missing missing answers a sum
is prorated (mean of the answered items × number of items), a mean uses the
answered items; with more missing answers the score is empty. Ipsative
(forced-choice) scoring counts, per scale, the items where the person chose
the option that belongs to that scale; the scale scores of a person then add
up to the number of answered items, which is why ipsative scales are not
independent (and alpha does not apply).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, numbers, result, table, with_columns
from stats_reliability import alpha


def combine(params, ctx, inputs=None):
    T = table(inputs, "psy.score")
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
        column(T, e.get("item"), f"item {k}", numeric=method != "ipsative")
        if method == "ipsative" and (e.get("option") in (None, "")):
            raise ValueError(f"item {k} ({e.get('item')}): an ipsative item needs the option that scores for {sc}")
        scales.setdefault(sc, []).append(e)
    n = T.num_rows
    new, srows = [], []
    if method == "ipsative":
        items = sorted({e["item"] for e in entries})
        answered = np.zeros(n)
        for it in items:
            answered += np.array([0.0 if is_missing(v) else 1.0 for v in T[it].tolist()])
        total = np.zeros(n)
        for sc, es in scales.items():
            s = np.zeros(n)
            for e in es:
                s += np.array([1.0 if not is_missing(v) and label(v) == label(e["option"]) else 0.0 for v in T[e["item"]].tolist()])
            total += s
            new.append((sc, NUMBER, s))
            srows.append([sc, float(len(es)), float(n), float(s.mean()), float(s.std(ddof=1)) if n > 1 else None, float(s.min()), float(s.max()), None])
        if params.get("consistency"):
            new.append(("answered_items", NUMBER, answered))
            new.append(("consistent", STRING, np.array(["yes" if a == b else "no" for a, b in zip(total, answered)], dtype=object)))
    else:
        allc = sorted({e["item"] for e in entries})
        data = {c: numbers(T, c) for c in allc}
        lo = params.get("scale_min")
        hi = params.get("scale_max")
        stack = np.column_stack([data[c] for c in allc])
        lo = float(np.nanmin(stack)) if lo is None else float(lo)
        hi = float(np.nanmax(stack)) if hi is None else float(hi)
        mm = int(params.get("max_missing") or 0)
        for sc, es in scales.items():
            X = np.column_stack([(lo + hi - data[e["item"]]) if e.get("reversed") else data[e["item"]] for e in es])
            miss = np.isnan(X).sum(axis=1)
            with np.errstate(all="ignore"):
                mean = np.where(miss < X.shape[1], np.nansum(X, axis=1) / np.maximum(1, X.shape[1] - miss), np.nan)
            score = mean * X.shape[1] if method == "sum" else mean
            score = np.where(miss <= mm, score, np.nan)
            new.append((sc, NUMBER, score))
            new.append((f"{sc}_missing", NUMBER, miss.astype(float)))
            ok = score[np.isfinite(score)]
            full = X[miss == 0]
            a = alpha(full) if X.shape[1] > 1 and len(full) > 2 else None
            srows.append([sc, float(X.shape[1]), float(len(ok)), float(ok.mean()) if len(ok) else None, float(ok.std(ddof=1)) if len(ok) > 1 else None,
                          float(ok.min()) if len(ok) else None, float(ok.max()) if len(ok) else None, a])
        if params.get("consistency"):
            same = np.array(["yes" if np.all(np.isfinite(r)) and np.ptp(r) == 0 else "no" for r in stack], dtype=object)
            new.append(("straight_lining", STRING, same))
    return {"data": with_columns(T, new),
            "scales": result([("scale", STRING), ("items", NUMBER), ("persons", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("min", NUMBER), ("max", NUMBER), ("alpha", NUMBER)], srows)}
