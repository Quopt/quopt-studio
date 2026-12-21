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
"""stats.survey_estimate — design-based means, totals and shares.

Kind `combine`. The estimators are the Horvitz-Thompson total Σ w·y and the
ratio mean Σ w·y / Σ w. Variances by Taylor linearisation with the
with-replacement approximation for the first stage (as R survey's default
and SPSS Complex Samples): per stratum h with n_h clusters, the cluster
totals z_hj of the linearised values u give
    V = Σ_h n_h / (n_h - 1) · Σ_j (z_hj - z̄_h)²,
with u = w·y for a total and u = w·(y - R) / Σw for a mean or share.
A group is a domain: rows outside it get u = 0 but keep their cluster, so
the degrees of freedom (clusters - strata) are those of the whole design.
A stratum with one cluster adds nothing (R's survey.lonely.psu = "remove").
The design effect compares with simple random sampling of the same size:
V_srs = s²_w / n for a mean (s²_w the weighted variance), N²·s²_w / n for a total.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, group_index, is_missing, label, numbers, result, stat_table, table, weights


def design_variance(u, strata, clusters):
    """The linearised variance of Σ u over the design."""
    v = 0.0
    for h in np.unique(strata):
        inh = strata == h
        cl = clusters[inh]
        ids, inv = np.unique(cl, return_inverse=True)
        n_h = len(ids)
        if n_h < 2:
            continue
        z = np.bincount(inv, weights=u[inh], minlength=n_h)
        v += n_h / (n_h - 1) * float(((z - z.mean()) ** 2).sum())
    return v


def _codes(T, name, n):
    if not name:
        return np.zeros(n, dtype=int)
    column(T, name, name)
    vals = [label(v) if not is_missing(v) else "" for v in T[name].tolist()]
    _, inv = np.unique(np.array(vals, dtype=object).astype(str), return_inverse=True)
    return inv


def combine(params, ctx, inputs=None):
    from scipy.stats import t as tdist

    T = table(inputs, "stats.survey_estimate")
    stat = params.get("statistic", "mean")
    if stat not in ("mean", "total", "share"):
        raise ValueError("statistic must be mean, total or share")
    vc = column(T, params.get("value"), "value", numeric=stat != "share")
    n_all = T.num_rows
    w = weights(T, params.get("weight"))
    if params.get("strata"):
        column(T, params["strata"], "strata")
    if params.get("cluster"):
        column(T, params["cluster"], "cluster")
    strata = _codes(T, params.get("strata"), n_all)
    clusters = _codes(T, params.get("cluster"), n_all) if params.get("cluster") else np.arange(n_all)
    # clusters are numbered within their stratum
    clusters = strata.astype(np.int64) * (int(clusters.max()) + 1 if n_all else 1) + clusters
    n_strata = len(np.unique(strata))
    n_clusters = len(np.unique(clusters))
    df = max(1, n_clusters - n_strata)
    conf = float(params.get("confidence", 0.95))
    if not 0.5 <= conf < 1:
        raise ValueError("confidence must be between 0.5 and 1, like 0.95")
    tq = float(tdist.ppf(0.5 + conf / 2, df))
    if stat == "share":
        raw = [None if is_missing(v) else label(v) for v in T[vc].tolist()]
        ok = np.array([r is not None for r in raw])
        cats = sorted({r for r in raw if r is not None}, key=lambda s: (len(s), s) if s.lstrip("-").isdigit() else (1e9, s))
        targets = [(c, np.array([1.0 if r == c else 0.0 for r in raw])) for c in cats]
    else:
        y = numbers(T, vc)
        ok = np.isfinite(y)
        targets = [(None, np.where(ok, y, 0.0))]
    gb = [g for g in (params.get("group_by") or []) if g]
    columns(T, gb, "group by", min_n=0) if gb else None
    rows = []
    for key, idx in group_index(T, gb).items():
        dom = np.zeros(n_all, dtype=bool)
        dom[idx] = True
        dom &= ok
        wd = np.where(dom, w, 0.0)
        N = wd.sum()
        n = int((dom & (w > 0)).sum())
        for cat, yv in targets:
            Y = float((wd * yv).sum())
            if stat == "total":
                est = Y
                u = wd * yv
            else:
                if N <= 0:
                    continue
                est = Y / N
                u = wd * (yv - est) / N
            var = design_variance(u, strata, clusters)
            se = math.sqrt(var)
            if n > 1 and N > 0:
                m = float((wd * yv).sum() / N)
                s2 = float((wd * (yv - m) ** 2).sum() / N) * n / (n - 1)
                v_srs = s2 / n * (N ** 2 if stat == "total" else 1)
                deff = var / v_srs if v_srs > 0 else None
            else:
                deff = None
            rows.append([*[label(k) for k in key], *([cat] if stat == "share" else []), est, se, est - tq * se, est + tq * se,
                         100 * se / abs(est) if est else None, deff, float(n), float(N)])
    cols_ = [(g, STRING) for g in gb] + ([("category", STRING)] if stat == "share" else []) + [
        ("estimate", NUMBER), ("se", NUMBER), ("ci_lower", NUMBER), ("ci_upper", NUMBER), ("cv_pct", NUMBER), ("deff", NUMBER), ("n", NUMBER), ("sum_weights", NUMBER)]
    wpos = w[ok & (w > 0)]
    design = stat_table([("rows used", float(len(wpos))), ("strata", float(n_strata)), ("clusters", float(n_clusters)), ("degrees of freedom", float(df)),
                         ("sum of weights", float(wpos.sum())), ("effective sample size (Kish)", float(wpos.sum() ** 2 / (wpos ** 2).sum()) if len(wpos) else None),
                         ("confidence", conf)])
    return {"estimates": result(cols_, rows), "design": design}
