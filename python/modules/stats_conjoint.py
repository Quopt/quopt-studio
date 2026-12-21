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
"""stats.conjoint — average marginal component effects (AMCE) and marginal
means from a choice-based conjoint experiment (Hainmueller, Hopkins &
Yamamoto 2014; Leeper, Hobolt & Tilley 2020).

Input: one row per profile shown: respondent, task, the attribute values of
the profile and whether it was chosen (or a rating). With fully randomised
attributes, the AMCE of a level is the coefficient of its dummy in a linear
regression of chosen on all attribute dummies (each against its reference
level), with standard errors clustered by respondent. The marginal mean of
a level is the share of profiles with that level that were chosen; in a
two-profile task the marginal means average 0.5. For subgroups, compare
marginal means (with their difference and its test), not AMCEs: an AMCE
difference depends on the reference level (Leeper et al. 2020)."""
import math

import numpy as np

from econ_common import ols
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, is_missing, label, numbers, result, table, weights


def cluster_cov(Xw, e, inv, g):
    G = int(g.max()) + 1
    S = np.zeros((G, Xw.shape[1]))
    np.add.at(S, g, Xw * e[:, None])
    n, k = Xw.shape
    c = G / max(G - 1, 1) * (n - 1) / max(n - k, 1)
    return c * inv @ (S.T @ S) @ inv, G


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "Analyse conjoint experiment")
    rc = column(T, params.get("respondent"), "respondent")
    atts = columns(T, params.get("attributes"), "attributes")
    yc = column(T, params.get("chosen"), "chosen", numeric=True)
    y = numbers(T, yc)
    wc = params.get("weight")
    w = weights(T, wc) if wc else np.ones(T.num_rows)
    refs = params.get("reference") or {}
    resp = [label(v) for v in T[rc].tolist()]
    keep = ~np.isnan(y) & np.array([not is_missing(v) for v in T[rc].tolist()])
    vals = {}
    for a in atts:
        v = [None if is_missing(x) else label(x) for x in T[a].tolist()]
        keep &= np.array([x is not None for x in v])
        vals[a] = v
    idx = np.where(keep)[0]
    yk, wk = y[idx], w[idx]
    _, g = np.unique([resp[i] for i in idx], return_inverse=True)
    q = stats.norm.ppf(0.975)
    cols_, names, levels = [np.ones(len(idx))], ["(constant)"], {}
    for a in atts:
        lv = sorted({vals[a][i] for i in idx})
        if len(lv) < 2:
            raise ValueError(f"attributes: '{a}' has only one level")
        ref = label(refs[a]) if a in refs else lv[0]
        if ref not in lv:
            raise ValueError(f"reference: '{ref}' is no level of '{a}'. Levels: {', '.join(lv)}")
        levels[a] = (ref, lv)
        for l in lv:
            if l != ref:
                cols_.append(np.array([1.0 if vals[a][i] == l else 0.0 for i in idx]))
                names.append((a, l))
    X = np.column_stack(cols_)
    b, e, inv, Xw = ols(X, yk, wk)
    ew = e  # residuals already on the weighted scale
    V, G = cluster_cov(Xw, ew, inv, g)
    se = np.sqrt(np.clip(np.diag(V), 0, None))
    amce = []
    for a in atts:
        ref, lv = levels[a]
        for l in lv:
            if l == ref:
                amce.append([a, l, 0.0, None, None, None, None, None, "yes"])
                continue
            j = names.index((a, l))
            z = b[j] / se[j] if se[j] > 0 else math.nan
            amce.append([a, l, float(b[j]), float(se[j]), float(z), float(2 * stats.norm.sf(abs(z))), float(b[j] - q * se[j]), float(b[j] + q * se[j]), "no"])

    def mm(sel_idx):
        out = []
        gg = g[sel_idx]
        for a in atts:
            for l in levels[a][1]:
                m = np.array([vals[a][idx[k]] == l for k in sel_idx])
                if not m.any():
                    continue
                yy, ww, gm = yk[sel_idx][m], wk[sel_idx][m], gg[m]
                mean = float(np.sum(ww * yy) / np.sum(ww))
                # cluster-robust standard error of a weighted mean
                Gs = np.unique(gm)
                if len(Gs) > 1:
                    s = np.array([np.sum(ww[gm == c_] * (yy[gm == c_] - mean)) for c_ in Gs])
                    sem = math.sqrt(len(Gs) / (len(Gs) - 1) * float(np.sum(s ** 2))) / float(np.sum(ww))
                else:
                    sem = math.nan
                out.append([a, l, mean, sem, mean - q * sem, mean + q * sem, int(m.sum())])
        return out

    allk = np.arange(len(idx))
    mms = mm(allk)
    sub = []
    grp = params.get("subgroup")
    if grp:
        column(T, grp, "subgroup")
        gv = [label(T[grp][i]) for i in idx]
        levels_g = sorted(set(gv))
        if len(levels_g) != 2:
            raise ValueError(f"subgroup: '{grp}' must have exactly two values to compare; it has {len(levels_g)}")
        A = mm(np.array([k for k in allk if gv[k] == levels_g[0]]))
        Bm = mm(np.array([k for k in allk if gv[k] == levels_g[1]]))
        bkey = {(r[0], r[1]): r for r in Bm}
        for r in A:
            o = bkey.get((r[0], r[1]))
            if not o:
                continue
            d = o[2] - r[2]
            s = math.sqrt(r[3] ** 2 + o[3] ** 2)
            z = d / s if s > 0 else math.nan
            sub.append([r[0], r[1], levels_g[0], r[2], levels_g[1], o[2], d, s, float(2 * stats.norm.sf(abs(z))) if s > 0 else None])
    tasks = None
    tcol = params.get("task")
    if tcol:
        column(T, tcol, "task")
        tasks = len({(resp[i], label(T[tcol][i])) for i in idx})
    if hasattr(ctx, "note"):
        ctx.note(respondents=G, profiles=len(idx))
    out = {
        "amce": result([("attribute", STRING), ("level", STRING), ("estimate", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("reference", STRING)], amce),
        "marginal_means": result([("attribute", STRING), ("level", STRING), ("mean", NUMBER), ("se", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER), ("profiles", NUMBER)], mms),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["respondents", G], ["tasks", tasks], ["profiles", len(idx)], ["attributes", len(atts)]]),
    }
    if grp:
        out["subgroups"] = result([("attribute", STRING), ("level", STRING), ("group_a", STRING), ("mean_a", NUMBER), ("group_b", STRING), ("mean_b", NUMBER), ("difference", NUMBER), ("se", NUMBER), ("p", NUMBER)], sub)
    return out
