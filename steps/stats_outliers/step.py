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
"""stats.outliers — flag, drop or cap outliers by IQR, z-score or MAD.

Kind `blocks`, per group. IQR: Tukey's fences Q1 - k·IQR and Q3 + k·IQR
with the quartiles as NumPy's default (linear interpolation; SPSS's
weighted average differs slightly in small samples). z-score: |x - mean| /
sd > k. MAD: |x - median| / (1.4826 × MAD) > k (Iglewicz and Hoaglin's
modified z-score uses 0.6745 × (x - median) / MAD, which is the same).
"""
import numpy as np

from block_common import fields, group_keys, rowwise
from qstudio.keytable import Numbering, medians, quantiles
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, columns, label, numbers, table, with_columns

K = {"iqr": 1.5, "zscore": 3.0, "mad": 3.5}


async def run(params, ctx, inputs=None):
    data = table(inputs, "stats.outliers")
    names = columns(data, params.get("columns"), "columns", numeric=True)
    method = params.get("method", "iqr")
    if method not in K:
        raise ValueError("method must be iqr, zscore or mad")
    k = float(params.get("threshold") or K[method])
    action = params.get("action", "flag")
    if action not in ("flag", "drop", "cap"):
        raise ValueError("action must be flag, drop or cap")
    group = list(params.get("group_by") or [])
    for g in group:
        column(data, g, "group by")
    store, groups = ctx.store, Numbering()

    def codes(b):
        return groups.codes(group_keys(b, group)) if group and b.num_rows else np.zeros(b.num_rows, dtype=np.intp)

    tables = [store.key_table([NUMBER], ["var"]) if method == "zscore" else store.key_table([NUMBER, NUMBER], ["sum"]) for _ in names]
    async for b in data:
        g = codes(b).astype(float)
        for c, t in zip(names, tables):
            x = numbers(b, c)
            ok = ~np.isnan(x)
            one = np.ones(int(ok.sum()))
            t.add([g[ok]] if method == "zscore" else [g[ok], x[ok]], [one, x[ok], 0 * one] if method == "zscore" else [one])
    G = max(len(groups), 1)
    limits = []  # per column and group: whether it is judged, the limits, and what the score is measured from and in
    for t in tables:
        judged, lo, hi, a, z, unit = np.zeros(G, dtype=bool), *(np.full(G, np.nan) for _ in range(4)), np.ones(G)

        def put(at, n, judged=judged):
            i = at.astype(np.intp)
            judged[i] = n >= 3
            return i

        if method == "iqr":
            for (g,), n, q in quantiles(t, 1, [.25, .75]):
                i = put(g, n)
                a[i], z[i] = q[:, 0], q[:, 1]
                lo[i], hi[i] = q[:, 0] - k * (q[:, 1] - q[:, 0]), q[:, 1] + k * (q[:, 1] - q[:, 0])
                unit[i] = np.where(q[:, 1] - q[:, 0] != 0, q[:, 1] - q[:, 0], 1)
        elif method == "zscore":
            for (g,), (n, mean, ss) in t.blocks():
                i = put(g, n)
                with np.errstate(divide="ignore", invalid="ignore"):
                    s = np.sqrt(ss / (n - 1))
                a[i] = z[i] = mean
                lo[i], hi[i], unit[i] = mean - k * s, mean + k * s, np.where(s != 0, s, 1)
        else:
            for (g,), _, n, med in medians(t, 1):
                a[put(g, n)] = med
            z = a
            far = store.key_table([NUMBER, NUMBER], ["sum"])
            for (g, x), (n,) in t.blocks():
                far.add([g, np.abs(x - a[g.astype(np.intp)])], [n])
            for (g,), _, n, med in medians(far, 1):
                i, mad = g.astype(np.intp), 1.4826 * med
                lo[i], hi[i], unit[i] = a[i] - k * mad, a[i] + k * mad, np.where(mad != 0, mad, 1)
        limits.append((judged, lo, hi, a, z, unit))
    where = [", ".join("None" if v is None else label(v) for v in key) for key in groups.keys] if group else [""]
    report = store.sorter(fields(("c", NUMBER), ("g", NUMBER), ("row", NUMBER), ("value", NUMBER), ("score", NUMBER)), ["c", "g", "row"])

    def judge(b, note=None):
        """Which rows are outliers, and the columns with the values cut off at the limits."""
        g, flag, cut = codes(b), np.zeros(b.num_rows, dtype=bool), []
        for j, (c, (judged, lo, hi, a, z, unit)) in enumerate(zip(names, limits)):
            x = numbers(b, c)
            with np.errstate(invalid="ignore"):
                out = judged[g] & ((x < lo[g]) | (x > hi[g]))
                cut.append(np.where(judged[g] & ~np.isnan(x), np.clip(x, lo[g], hi[g]), x))
            flag |= out
            if note is not None and out.any():
                i = np.flatnonzero(out)
                v, h = x[i], g[i]
                score = np.where(v < a[h], a[h] - v, np.where(v > z[h], v - z[h], 0)) / unit[h]
                report.add(Batch(report.schema, {"c": np.full(len(i), float(j)), "g": h.astype(float), "row": note + i + 1.0, "value": v, "score": score}))
        return flag, cut

    at = 0
    async for b in data:
        judge(b, at)
        at += b.num_rows
    out = store.keep(fields(("row", NUMBER), ("column", STRING), ("group", STRING), ("value", NUMBER), ("lower_limit", NUMBER), ("upper_limit", NUMBER), ("score", NUMBER)))
    L, H = np.array([x[1] for x in limits]), np.array([x[2] for x in limits])
    for b in report.blocks():
        c, g = b["c"].astype(np.intp), b["g"].astype(np.intp)
        out.add(Batch(out.schema, {"row": b["row"], "column": np.array(names, dtype=object)[c], "group": np.array(where, dtype=object)[g], "value": b["value"],
                                   "lower_limit": L[c, g], "upper_limit": H[c, g], "score": b["score"]}))
    if action == "flag":
        made = rowwise(data, lambda b: with_columns(b, [("outlier", NUMBER, judge(b)[0].astype(float))]))
    elif action == "drop":
        made = data.map(data.schema, lambda: lambda b: b.filter(~judge(b)[0]))
    else:
        made = rowwise(data, lambda b: with_columns(b, [(c, NUMBER, x) for c, x in zip(names, judge(b)[1])]))
    return {"data": made, "outliers": out}
