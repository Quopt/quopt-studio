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
"""psy.norm_table — norm scores per norm group.

Kind `blocks`. Percentile rank (mid-point definition, weighted):
PR = 100 × (W below + ½ W equal) / W. Normalised z = Φ⁻¹(PR / 100) (the
area transformation), clipped to PR 0.1–99.9; linear z = (x - mean) / sd
with the weighted mean and sd. T = 50 + 10z, IQ = 100 + 15z,
stanine = round(2z + 5) and sten = floor(2z + 6), both clipped to their
range (the class bounds lie at half sds: stanine 5 is -0.25 < z < 0.25).
"""
import math
from statistics import NormalDist

import numpy as np

from block_common import ROW, beside, fields, group_keys, in_order, repeated
from qstudio.keytable import Numbering, merge_vars, runs_of
from qstudio.store import empty
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, columns, label, numbers, result, table, weights

ND = NormalDist()
SCORES = ("percentile", "z", "T", "stanine", "sten", "IQ")


def norm_scores(z):
    return {"z": z, "T": 50 + 10 * z, "IQ": 100 + 15 * z, "stanine": np.clip(np.floor(2 * z + 5 + 0.5), 1, 9), "sten": np.clip(np.floor(2 * z + 6), 1, 10)}


async def run(params, ctx, inputs):
    T = table(inputs, "psy.norm_table")
    sc = column(T, params.get("score"), "score", numeric=True)
    gb = list(params.get("groups") or [])
    if gb:
        columns(T, gb, "groups", min_n=0)
    tr = params.get("transform", "normalised")
    if tr not in ("normalised", "linear"):
        raise ValueError("transform must be normalised or linear")
    minn = int(params.get("min_group") or 100)
    weights(empty(T.schema), params.get("weight"))
    # Per group and score how many persons and how much weight; the rows in the same order, to give everyone the norms of their score.
    numbering, counts = Numbering(), ctx.store.key_table([NUMBER, NUMBER], ["sum", "sum"])
    rows, at = ctx.store.sorter(fields(("g", NUMBER), ("x", NUMBER), (ROW, NUMBER)), ["g", "x"]), 0
    person = ctx.store.sorter(fields((ROW, NUMBER), *[(k, NUMBER) for k in SCORES]), [ROW])
    async for b in T:
        x, w = numbers(b, sc), weights(b, params.get("weight"))
        g = numbering.codes(group_keys(b, gb)).astype(float) if gb else np.zeros(b.num_rows)
        place, ok = np.arange(at, at + b.num_rows, dtype=float), np.isfinite(x) & (w > 0)
        at += b.num_rows
        x = x + 0.0
        counts.add([g[ok], x[ok]], [w[ok], np.ones(int(ok.sum()))])
        rows.add(Batch(rows.schema, {"g": g[ok], "x": x[ok], ROW: place[ok]}))
        person.add(Batch(person.schema, {ROW: place[~ok], **{k: np.full(int((~ok).sum()), np.nan) for k in SCORES}}))
    names = [[label(k) for k in key] for key in numbering.keys] if gb else [[]]
    size = len(names)
    W, mean, S, n, whole = np.zeros(size), np.zeros(size), np.zeros(size), np.zeros(size), np.ones(size, dtype=bool)
    for (g, x), (w, k) in counts.blocks():
        g = g.astype(np.intp)
        W, mean, S = merge_vars(np.r_[np.arange(size), g], size, np.r_[W, w], np.r_[mean, x], np.r_[S, np.zeros(len(x))])
        n += np.bincount(g, weights=k, minlength=size)
        whole[g[x != np.round(x)]] = False
    fill = whole & bool(params.get("fill_scores", True))
    sd = [math.sqrt(S[i] / W[i] * n[i] / (n[i] - 1)) if n[i] > 1 else 0.0 for i in range(size)]
    G = [(c, STRING) for c in gb]
    norms = ctx.store.keep(fields(*G, ("raw_score", NUMBER), ("n", NUMBER), ("cumulative_pct", NUMBER), ("percentile", NUMBER), ("z", NUMBER), ("T", NUMBER), ("stanine", NUMBER), ("sten", NUMBER), ("IQ", NUMBER)))
    marks = ctx.store.keep(fields(("n", NUMBER), *[(k, NUMBER) for k in SCORES]))

    def add(i, x, k, below, w):
        """Scores of one group in order: their norms, for the table and for the persons who have them."""
        pr = 100 * (below + w / 2) / W[i]
        z = np.array([ND.inv_cdf(min(0.999, max(0.001, p / 100))) for p in pr.tolist()]) if tr == "normalised" else (x - mean[i]) / sd[i] if sd[i] > 0 else np.zeros(len(x))
        of = norm_scores(z)
        for c, name in enumerate(gb):
            of[name] = np.full(len(x), names[i][c], dtype=object)
        norms.add(Batch(norms.schema, {**{name: of[name] for name in gb}, "raw_score": x, "n": k, "cumulative_pct": 100 * (below + w) / W[i], "percentile": pr, **{c: of[c] for c in ("z", "T", "stanine", "sten", "IQ")}}))
        had = k > 0
        marks.add(Batch(marks.schema, {"n": k[had], "percentile": pr[had], **{c: of[c][had] for c in SCORES[1:]}}))

    now, low, last = None, 0.0, None
    for (g, x), (w, k) in counts.blocks():
        for a, z in zip(*(lambda s: (s.tolist(), [*s[1:].tolist(), len(g)]))(runs_of([g])[0])):
            i, xs, ws, ks = int(g[a]), x[a:z], w[a:z], k[a:z]
            if i != now:
                now, low, last = i, 0.0, None
            below = low + np.cumsum(ws) - ws
            low, before, last = float(below[-1] + ws[-1]), last, float(xs[-1])
            if fill[i]:  # the scores in between, that nobody has
                first = xs[0] if before is None else before + 1
                for lo in np.arange(first, xs[-1] + 1, 1 << 16):
                    every = np.arange(lo, min(lo + (1 << 16), xs[-1] + 1))
                    j = np.searchsorted(xs, every)
                    here = xs[j] == every
                    add(i, every, np.where(here, ks[j], 0.0), below[j], np.where(here, ws[j], 0.0))
            else:
                add(i, xs, ks, below, ws)
    take = repeated(marks)
    for b in rows.blocks():
        got = take(b.num_rows)
        person.add(Batch(person.schema, {ROW: b[ROW], **{k: got[k] for k in SCORES}}))
    groups = [[*names[i], float(n[i]), float(W[i]), float(mean[i]), sd[i], "" if n[i] >= minn else f"only {int(n[i])} persons; at least {minn} are needed for a usable norm"] for i in range(size) if n[i]]
    new = {f"{sc}_{k}": k for k in SCORES}
    return {"norms": norms,
            "data": beside(T, in_order(ctx.store, person, fields(*[(c, NUMBER) for c in new]), new)),
            "groups": result(G + [("n", NUMBER), ("sum_weights", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("warning", STRING)], groups)}
