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
"""psy.norm_compare — old norms against new norms: per norm group and raw score
the old and new norm score, the shift, and whether the score's category
changes (for T-scores by default: very low < 30 ≤ low < 40 ≤ average ≤ 60 <
high ≤ 70 < very high). With the new norms' counts (column n, as Build norm
table gives it), the summary weighs raw scores by how often they occur, so
the share of people who change category is estimated."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, table

DEFAULT_CUTS = {"T": [30, 40, 60.0001, 70.0001], "IQ": [70, 85, 115.0001, 130.0001], "z": [-2, -1, 1.0001, 2.0001], "stanine": [2.5, 3.5, 6.5, 7.5], "sten": [2.5, 4.5, 6.5, 8.5]}
LABELS = ["very low", "low", "average", "high", "very high"]


def combine(params, ctx, inputs=None):
    O = table(inputs, "Compare norm versions", "old")
    Nw = table(inputs, "Compare norm versions", "new")
    rc = params.get("raw_score") or "raw_score"
    sc = params.get("score") or "T"
    for t_, nm in ((O, "old"), (Nw, "new")):
        column(t_, rc, f"raw_score ({nm} norms)")
        column(t_, sc, f"score ({nm} norms)", numeric=True)
    groups = list(params.get("groups") or [])
    for gname in groups:
        column(O, gname, "groups (old norms)"), column(Nw, gname, "groups (new norms)")
    cuts = params.get("cuts") or DEFAULT_CUTS.get(sc, DEFAULT_CUTS["T"])
    labels = LABELS if len(cuts) == 4 else [f"band {i + 1}" for i in range(len(cuts) + 1)]

    def cat(v):
        return None if v is None or (isinstance(v, float) and math.isnan(v)) else labels[int(np.searchsorted(cuts, v, side="right"))]

    def key(T, i):
        return tuple(label(T[gn][i]) for gn in groups) + (float(T[rc][i]),)

    old = {key(O, i): float(O[sc][i]) for i in range(O.num_rows) if not is_missing(O[sc][i])}
    ncol = "n" if "n" in Nw.schema.names else None
    rows, per = [], {}
    for i in range(Nw.num_rows):
        k = key(Nw, i)
        if is_missing(Nw[sc][i]):
            continue
        nv = float(Nw[sc][i])
        ov = old.get(k)
        w = float(Nw[ncol][i]) if ncol and not is_missing(Nw[ncol][i]) else 1.0
        oc, nc = cat(ov), cat(nv)
        rows.append([*k[:-1], k[-1], ov, nv, None if ov is None else nv - ov, oc, nc, None if ov is None else ("yes" if oc != nc else "no"), w])
        if ov is not None:
            per.setdefault(k[:-1], []).append((nv - ov, oc != nc, w))
    only_old = [k for k in old if k not in {tuple(r[:len(groups)]) + (r[len(groups)],) for r in rows}]
    summ = []
    for gk, v in per.items():
        d = np.array([x[0] for x in v]); ch = np.array([x[1] for x in v]); w = np.array([x[2] for x in v])
        summ.append([*gk, len(v), float(np.average(d, weights=w)) if w.sum() > 0 else None, float(np.max(np.abs(d))), float(np.average(ch, weights=w)) if w.sum() > 0 else None])
    if hasattr(ctx, "note"):
        ctx.note(compared=sum(len(v) for v in per.values()), only_old=len(only_old))
    G = [(gn, STRING) for gn in groups]
    return {
        "comparison": result(G + [("raw_score", NUMBER), ("old", NUMBER), ("new", NUMBER), ("shift", NUMBER), ("old_category", STRING), ("new_category", STRING), ("category_changed", STRING), ("weight", NUMBER)], rows),
        "summary": result(G + [("raw_scores", NUMBER), ("mean_shift", NUMBER), ("largest_shift", NUMBER), ("share_changing_category", NUMBER)], summ),
        "checks": result([("statistic", STRING), ("value", NUMBER)], [["raw_scores_only_in_old", len(only_old)], ["raw_scores_only_in_new", sum(1 for r in rows if r[len(groups) + 1] is None)], ["weighted_by_n", int(bool(ncol))]]),
    }
