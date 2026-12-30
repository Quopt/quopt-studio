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
"""psy.cfa — confirmatory factor analysis: tests whether the items measure the
factors you say they measure.

Maximum likelihood on the item covariances (cfa_common), with the factor
variances fixed at 1 (so loadings are on the item's scale and factors are
correlated), optional correlated errors, standard errors from the
information matrix, standardised loadings, fit indices (χ², CFI, TLI, RMSEA
with 90 % interval, SRMR; Hu & Bentler 1999) and modification indices: the
fixed parameters (cross-loadings, error covariances) whose freeing would
lower χ² most (Sörbom 1989), with the expected change.
"""
import math

import numpy as np

import cfa_common as cc
from qstudio.table import NUMBER, STRING
from stats_common import result, table
from stats_reliability import complete


def build(items, factors, pat, err_pairs, G=1, means=False):
    p, k = len(items), len(factors)
    s = cc.Spec(G, p, k, means)
    for g in range(G):
        for i in range(p):
            for j in range(k):
                if pat[i, j]:
                    s.L[g][i, j] = s.new(f"{factors[j]} =~ {items[i]}")
            s.T[g][i, i] = s.new(f"{items[i]} ~~ {items[i]}")
        for a in range(k):
            for b in range(a + 1, k):
                s.P[g][a, b] = s.new(f"{factors[a]} ~~ {factors[b]}")
        for x, y in err_pairs:
            i, j = sorted((items.index(x), items.index(y)))
            s.T[g][i, j] = s.new(f"{items[i]} ~~ {items[j]}")
    return s


async def run(params, ctx, inputs=None):
    from scipy import stats

    D = table(inputs, "Run confirmatory factor analysis")
    items, factors, pat = cc.parse_factors(params.get("factors"), D.schema.names)
    errs = []
    for k_, e in enumerate(params.get("correlated_errors") or [], 1):
        a, b = (e.get("item_1"), e.get("item_2")) if isinstance(e, dict) else e
        if a not in items or b not in items or a == b:
            raise ValueError(f"correlated_errors, row {k_}: name two different items of the model")
        errs.append((a, b))
    m = (await complete(D, items))[0]
    N = m.n
    p, k = len(items), len(factors)
    if N <= p:
        raise ValueError(f"{N} complete rows for {p} items: too few")
    S, M = m.S / N, m.mean  # the model needs no more than these
    spec = build(items, factors, pat, errs)
    th, F, ok = cc.fit(spec, [S], [M], [N], cc.start_values(spec, [S], [M]))
    chi2 = N * F
    df = p * (p + 1) // 2 - spec.n
    chi2_b, df_b = cc.baseline_chi2([S], [M], [N], False)
    fi = cc.fit_indices(chi2, df, chi2_b, df_b, N, 1)
    fi["srmr"] = cc.srmr(spec, th, [S], [M], [N])
    H = cc.hessian(spec, th, [S], [M], [N])
    try:
        V = np.linalg.inv(N / 2 * H)
        se = np.sqrt(np.clip(np.diag(V), 0, None))
    except np.linalg.LinAlgError:
        se = np.full(spec.n, np.nan)
    L, P, T, _, _ = spec.mats(th, 0)
    Sig = L @ P @ L.T + T
    q = stats.norm.ppf(0.975)
    prow = []
    for idx, name in enumerate(spec.names):
        lhs, op, rhs = name.split(" ")
        v, s_ = float(th[idx]), float(se[idx])
        std = None
        if op == "=~":
            i, j = items.index(rhs), factors.index(lhs)
            std = v * math.sqrt(P[j, j]) / math.sqrt(Sig[i, i])
        elif lhs in factors:
            std = v  # factor variances are 1
        elif lhs == rhs:
            std = v / Sig[items.index(lhs), items.index(lhs)]
        else:
            i, j = items.index(lhs), items.index(rhs)
            std = v / math.sqrt(T[i, i] * T[j, j])
        z = v / s_ if s_ > 0 else math.nan
        prow.append([lhs, op, rhs, v, s_ if s_ > 0 else None, z if s_ > 0 else None, float(2 * stats.norm.sf(abs(z))) if s_ > 0 else None, std])
    # Reliability per factor (omega) and average variance extracted.
    rel = []
    for j, f in enumerate(factors):
        ii = np.where(pat[:, j])[0]
        lam = L[ii, j]
        th_ = np.diag(T)[ii]
        omega = lam.sum() ** 2 / (lam.sum() ** 2 + th_.sum())
        ave = float(np.mean([(L[i, j] ** 2) / Sig[i, i] for i in ii]))
        rel.append([f, len(ii), float(omega), ave])
    # Modification indices: candidates are fixed cross-loadings and error covariances.
    mi_rows = []
    if params.get("modification_indices", True) and df > 0:
        cand = []
        ext = build(items, factors, pat, errs)
        nfree = ext.n
        for i in range(p):
            for j in range(k):
                if not pat[i, j]:
                    ext.L[0][i, j] = ext.new(f"{factors[j]} =~ {items[i]}")
                    cand.append(ext.n - 1)
        for i in range(p):
            for j in range(i + 1, p):
                if ext.T[0][i, j] < 0:
                    ext.T[0][i, j] = ext.new(f"{items[i]} ~~ {items[j]}")
                    cand.append(ext.n - 1)
        if cand:
            th_ext = np.concatenate([th, np.zeros(ext.n - nfree)])
            _, g = cc.objective(ext, th_ext, [S], [M], [N])
            He = cc.hessian(ext, th_ext, [S], [M], [N])
            Hff_inv = np.linalg.pinv(He[:nfree, :nfree])
            for c in cand:
                denom = He[c, c] - He[c, :nfree] @ Hff_inv @ He[:nfree, c]
                if denom > 1e-12:
                    mi_rows.append([*ext.names[c].split(" "), float(N / 2 * g[c] ** 2 / denom), float(-g[c] / denom)])
            mi_rows.sort(key=lambda r: -r[3])
            mi_rows = mi_rows[: int(params.get("max_modifications", 15))]
    if hasattr(ctx, "note"):
        ctx.note(rows=N, items=p, factors=k, converged=ok)
    summ = [["n", N], ["items", p], ["factors", k], ["parameters", spec.n], *[[k_, v] for k_, v in fi.items()], ["baseline_chi2", chi2_b], ["baseline_df", df_b], ["converged", int(ok)]]
    return {
        "parameters": result([("lhs", STRING), ("op", STRING), ("rhs", STRING), ("estimate", NUMBER), ("se", NUMBER), ("z", NUMBER), ("p", NUMBER), ("standardised", NUMBER)], prow),
        "fit": result([("statistic", STRING), ("value", NUMBER)], summ),
        "reliability": result([("factor", STRING), ("items", NUMBER), ("omega", NUMBER), ("average_variance_extracted", NUMBER)], rel),
        "modification_indices": result([("lhs", STRING), ("op", STRING), ("rhs", STRING), ("mi", NUMBER), ("expected_change", NUMBER)], mi_rows),
    }
