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
"""psy.thurstonian_irt — normative trait scores from forced-choice answers with
the Thurstonian IRT model (Brown & Maydeu-Olivares 2011), built from the
paper.

In a forced-choice pair the person picks statement a over b when its
utility is higher: t_a − t_b > 0, with t_i = μ_i + λ_i η_s(i) + ε_i. For a
person with traits η, P(a preferred) = Φ((−γ_l + λ_a η_sa − λ_b η_sb) / √2)
with γ_l the pair's threshold (the uniquenesses are fixed to 1: in pairs
they are not identified). An item that appears in several pairs keeps one
loading λ_i; negatively keyed items get negative loadings.
Estimation: maximum a posteriori of all person scores and item parameters
together, with η ~ N(0, Φ); the trait correlations Φ are re-estimated from
the scores between rounds. Each score's standard error comes from its
posterior curvature, and reliability per trait from the scores and their
errors. The classical ipsative score (the number of times a trait's
statement was chosen) is given alongside: it sums to the same total for
everybody, which is why it cannot compare people (Hicks 1970).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, is_missing, label, numbers, result, table

SQ2 = math.sqrt(2.0)


def combine(params, ctx, inputs=None):
    from scipy.optimize import minimize
    from scipy.special import log_ndtr, ndtr

    A = table(inputs, "Score forced-choice test", "answers")
    Dg = table(inputs, "Score forced-choice test", "design")
    need = ["pair", "item_a", "item_b", "scale_a", "scale_b"]
    for c_ in need:
        column(Dg, c_, f"design ({c_})")
    pairs = [label(v) for v in Dg["pair"].tolist()]
    ia, ib = [label(v) for v in Dg["item_a"].tolist()], [label(v) for v in Dg["item_b"].tolist()]
    sa, sb = [label(v) for v in Dg["scale_a"].tolist()], [label(v) for v in Dg["scale_b"].tolist()]
    ka = [float(v) if "key_a" in Dg.schema.names and not is_missing(v) else 1.0 for v in (Dg["key_a"].tolist() if "key_a" in Dg.schema.names else [1] * len(pairs))]
    kb = [float(v) if "key_b" in Dg.schema.names and not is_missing(v) else 1.0 for v in (Dg["key_b"].tolist() if "key_b" in Dg.schema.names else [1] * len(pairs))]
    for p_ in pairs:
        if p_ not in A.schema.names:
            raise ValueError(f"answers: no column for pair '{p_}' (1 when the first statement was chosen, 0 for the second)")
    traits = sorted(set(sa) | set(sb))
    items = list(dict.fromkeys(ia + ib))
    key = {}
    for i_, k_ in zip(ia + ib, ka + kb):
        key[i_] = k_
    item_scale = {}
    for i_, s_ in zip(ia + ib, sa + sb):
        if item_scale.setdefault(i_, s_) != s_:
            raise ValueError(f"design: item '{i_}' belongs to two scales")
    if any(a == b for a, b in zip(sa, sb)):
        raise ValueError("design: a pair compares two statements of the same scale; Thurstonian IRT needs pairs across scales for those, which this step does not model")
    Y = np.column_stack([numbers(A, p_) for p_ in pairs])
    N, P = Y.shape
    D = len(traits)
    obs = ~np.isnan(Y)
    Y0 = np.where(obs, Y, 0)
    ta = np.array([traits.index(s) for s in sa]); tb = np.array([traits.index(s) for s in sb])
    la = np.array([items.index(i_) for i_ in ia]); lb = np.array([items.index(i_) for i_ in ib])
    I = len(items)
    keys = np.array([key[i_] for i_ in items])
    # Start values: thresholds from the proportions, loadings from the keys, scores from the ipsative counts.
    pm = np.clip(np.nanmean(Y, axis=0), 0.02, 0.98)
    from scipy.stats import norm as _n
    gam0 = -SQ2 * _n.ppf(pm)
    lam0 = keys * 1.0
    ips = np.zeros((N, D))
    for l in range(P):
        ips[:, ta[l]] += np.where(obs[:, l], Y0[:, l] * (1 if ka[l] > 0 else -1), 0)
        ips[:, tb[l]] += np.where(obs[:, l], (1 - Y0[:, l]) * (1 if kb[l] > 0 else -1), 0)
    eta0 = (ips - ips.mean(axis=0)) / np.maximum(ips.std(axis=0), 1e-9) * 0.5
    Phi = np.eye(D)
    sg, sl = 5.0, 3.0

    def unpack(v):
        eta = v[:N * D].reshape(N, D)
        lam = v[N * D:N * D + I]
        gam = v[N * D + I:]
        return eta, lam, gam

    def f(v, Pinv):
        eta, lam, gam = unpack(v)
        z = (-gam[None, :] + lam[la][None, :] * eta[:, ta] - lam[lb][None, :] * eta[:, tb]) / SQ2
        lp, lq = log_ndtr(z), log_ndtr(-z)
        ll = np.sum(np.where(obs, Y0 * lp + (1 - Y0) * lq, 0))
        # d ll / d z
        dz = np.where(obs, Y0 * np.exp(-0.5 * z ** 2 - lp) - (1 - Y0) * np.exp(-0.5 * z ** 2 - lq), 0) / math.sqrt(2 * math.pi) / SQ2
        geta = np.zeros((N, D))
        for l in range(P):
            geta[:, ta[l]] += dz[:, l] * lam[la[l]]
            geta[:, tb[l]] -= dz[:, l] * lam[lb[l]]
        glam = np.zeros(I)
        np.add.at(glam, la, np.sum(dz * eta[:, ta], axis=0))
        np.add.at(glam, lb, -np.sum(dz * eta[:, tb], axis=0))
        ggam = -np.sum(dz, axis=0)
        prior = -0.5 * np.sum((eta @ Pinv) * eta) - 0.5 * np.sum((lam - keys) ** 2) / sl ** 2 - 0.5 * np.sum(gam ** 2) / sg ** 2
        g = np.concatenate([(geta - eta @ Pinv).ravel(), glam - (lam - keys) / sl ** 2, ggam - gam / sg ** 2])
        return -(ll + prior), -g

    v = np.concatenate([eta0.ravel(), lam0, gam0])
    rounds = int(params.get("rounds", 5)) if params.get("estimate_correlations", True) else 1
    for rd in range(rounds):
        res = minimize(f, v, args=(np.linalg.inv(Phi),), jac=True, method="L-BFGS-B", options={"maxiter": int(params.get("max_iter", 3000))})
        v = res.x
        eta, lam, gam = unpack(v)
        if rounds > 1:
            C = np.corrcoef(eta.T) if D > 1 else np.eye(1)
            Phi = 0.5 * Phi + 0.5 * C  # damped update
            Phi = (Phi + Phi.T) / 2
            np.fill_diagonal(Phi, 1.0)
    eta, lam, gam = unpack(v)
    Pinv = np.linalg.inv(Phi)
    # Standard errors per person: inverse of the posterior curvature (Fisher information of the probit + prior).
    z = (-gam[None, :] + lam[la][None, :] * eta[:, ta] - lam[lb][None, :] * eta[:, tb]) / SQ2
    p_ = np.clip(ndtr(z), 1e-12, 1 - 1e-12)
    wgt = (np.exp(-z ** 2) / (2 * math.pi)) / (p_ * (1 - p_)) / 2 * obs
    se = np.zeros((N, D))
    for n_ in range(N):
        H = Pinv.copy()
        for l in range(P):
            gvec = np.zeros(D)
            gvec[ta[l]] += lam[la[l]]
            gvec[tb[l]] -= lam[lb[l]]
            H += wgt[n_, l] * np.outer(gvec, gvec)
        se[n_] = np.sqrt(np.diag(np.linalg.inv(H)))
    pid = params.get("id")
    ids = [label(x) for x in A[pid].tolist()] if pid else [str(i + 1) for i in range(N)]
    score_rows = [[ids[n_], traits[d], float(eta[n_, d]), float(se[n_, d]), float(ips[n_, d])] for n_ in range(N) for d in range(D)]
    rel = []
    for d in range(D):
        ve, me = float(np.var(eta[:, d])), float(np.mean(se[:, d] ** 2))
        rel.append([traits[d], ve / (ve + me), float(np.mean(se[:, d])), float(np.std(ips[:, d]))])
    item_rows = [[items[i], item_scale[items[i]], float(keys[i]), float(lam[i]), int(np.sum(la == i) + np.sum(lb == i))] for i in range(I)]
    pred = ndtr(z)
    pair_rows = [[pairs[l], ia[l], ib[l], float(gam[l]), float(np.nanmean(Y[:, l])), float(np.mean(pred[obs[:, l], l]))] for l in range(P)]
    corr_rows = [[traits[a], traits[b], float(Phi[a, b])] for a in range(D) for b in range(a + 1, D)]
    tot_ips = ips.sum(axis=1)
    if hasattr(ctx, "note"):
        ctx.note(persons=N, pairs=P, traits=D, converged=bool(res.success))
    return {
        "scores": result([("id", STRING), ("trait", STRING), ("score", NUMBER), ("se", NUMBER), ("ipsative_score", NUMBER)], score_rows),
        "traits": result([("trait", STRING), ("reliability", NUMBER), ("mean_se", NUMBER), ("ipsative_sd", NUMBER)], rel),
        "items": result([("item", STRING), ("scale", STRING), ("key", NUMBER), ("loading", NUMBER), ("pairs", NUMBER)], item_rows),
        "pairs": result([("pair", STRING), ("item_a", STRING), ("item_b", STRING), ("threshold", NUMBER), ("observed_share_a", NUMBER), ("predicted_share_a", NUMBER)], pair_rows),
        "correlations": result([("trait_1", STRING), ("trait_2", STRING), ("correlation", NUMBER)], corr_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["persons", N], ["pairs", P], ["traits", D], ["items", I], ["mixed_keyed_pairs", int(sum(1 for a, b in zip(ka, kb) if a * b < 0))],
                                                                        ["ipsative_total_sd", float(np.std(tot_ips))], ["converged", int(res.success)]]),
    }
