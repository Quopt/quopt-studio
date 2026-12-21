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
"""psy.irt — item response models: Rasch (one common discrimination), 2PL and
the graded response model for ordered answers (Samejima 1969), estimated by
marginal maximum likelihood with the EM algorithm over a fixed quadrature
(Bock & Aitkin 1981), built from the published methods (mirt is GPL).

Ability θ ~ N(0, 1). For an item with categories 0..K−1:
P(X ≥ k | θ) = 1 / (1 + exp(−a (θ − b_k))), k = 1..K−1 (2PL when K = 2).
E-step: each person's posterior over 61 quadrature points; M-step: each
item's parameters maximise its expected log-likelihood (Rasch: all items
together with one a). Standard errors from the cross-product of the
persons' score vectors (Fisher identity). Persons get EAP scores with their
posterior standard deviation. Item fit: RMSD between the observed and the
model's expected item score along θ (posterior pseudo-counts). Test
information and the standard error of θ along the scale. DIF between two
groups by logistic regression on the rest score (Swaminathan & Rogers 1990)
with the Mantel–Haenszel Δ and the ETS A/B/C classes for binary items.
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, columns, label, numbers, result, table

Q = np.linspace(-6, 6, 61)
W0 = np.exp(-Q ** 2 / 2)
W0 = W0 / W0.sum()


def cum_probs(a, b):
    """P(X >= k) for k = 1..K-1 at every quadrature point: (len(Q), K-1)."""
    return 1 / (1 + np.exp(-a * (Q[:, None] - np.asarray(b)[None, :])))


def cat_probs(a, b):
    c = cum_probs(a, b)
    ones = np.ones((len(Q), 1))
    zeros = np.zeros((len(Q), 1))
    full = np.hstack([ones, c, zeros])
    return np.clip(full[:, :-1] - full[:, 1:], 1e-300, 1)


def unpack(v, K):
    """a (log scale), b_1 and log increments -> a, ordered b."""
    a = math.exp(v[0])
    b = [v[1]]
    for d in v[2:K]:
        b.append(b[-1] + math.exp(d))
    return a, np.array(b)


def pack(a, b):
    b = np.asarray(b, dtype=float)
    return np.concatenate([[math.log(a)], [b[0]], np.log(np.maximum(np.diff(b), 1e-3))])


def combine(params, ctx, inputs=None):
    from scipy.optimize import minimize
    from scipy import stats

    D = table(inputs, "Fit item response model")
    items = columns(D, params.get("items"), "items", numeric=True, min_n=3)
    model = params.get("model", "2pl")
    if model not in ("rasch", "2pl", "graded"):
        raise ValueError("model must be rasch, 2pl or graded")
    X = np.column_stack([numbers(D, i) for i in items])
    keep = ~np.isnan(X).all(axis=1)
    X = X[keep]
    obs = ~np.isnan(X)
    Xi = np.where(obs, X, 0).astype(int)
    if (X[obs] < 0).any() or not np.allclose(X[obs], np.round(X[obs])):
        raise ValueError("items: answers must be whole numbers from 0 (0/1 for right/wrong, 0..K-1 for ordered answers)")
    N, J = X.shape
    K = [int(np.nanmax(X[:, j])) + 1 for j in range(J)]
    if model in ("rasch", "2pl") and max(K) > 2:
        raise ValueError(f"{model} needs 0/1 answers; use model graded for ordered answers")
    for j, k in enumerate(K):
        if k < 2:
            raise ValueError(f"item '{items[j]}' has only one answer value")
    # Start: b from the logit of the proportions at or above each category.
    vs = []
    for j in range(J):
        x = X[obs[:, j], j]
        b0 = [-math.log(max(min((x >= k).mean(), 0.99), 0.01) / (1 - max(min((x >= k).mean(), 0.99), 0.01))) / 1.0 for k in range(1, K[j])]
        b0 = np.maximum.accumulate(np.array(b0) + np.arange(len(b0)) * 1e-3)
        vs.append(pack(1.0, b0))
    loga = 0.0  # Rasch: common log a

    def item_ll(v, j, r):  # r: (Q, K) expected counts
        a, b = unpack(v, K[j])
        if model == "rasch":
            a = math.exp(loga)
        return float(np.sum(r * np.log(cat_probs(a, b))))

    def probs_all():
        out = []
        for j in range(J):
            a, b = unpack(vs[j], K[j])
            if model == "rasch":
                a = math.exp(loga)
            out.append(cat_probs(a, b))
        return out

    def estep(P):
        logL = np.zeros((N, len(Q)))
        for j in range(J):
            lp = np.log(P[j])  # (Q, K)
            logL += np.where(obs[:, j][:, None], lp[:, Xi[:, j]].T, 0.0)
        m = logL.max(axis=1, keepdims=True)
        Lw = np.exp(logL - m) * W0
        s = Lw.sum(axis=1, keepdims=True)
        return Lw / s, float(np.sum(np.log(s) + m))

    ll_old = -math.inf
    max_iter = int(params.get("max_iter", 500))
    for it in range(max_iter):
        post, ll = estep(probs_all())
        R = []
        for j in range(J):
            r = np.zeros((len(Q), K[j]))
            for k in range(K[j]):
                sel = obs[:, j] & (Xi[:, j] == k)
                r[:, k] = post[sel].sum(axis=0)
            R.append(r)
        if model == "rasch":
            def f_all(z):
                nonlocal loga
                loga = z[0]
                tot = 0.0
                for j in range(J):
                    v = vs[j].copy()
                    v[1] = z[1 + j]
                    tot -= item_ll(v, j, R[j])
                return tot
            z0 = np.concatenate([[loga], [vs[j][1] for j in range(J)]])
            z = minimize(f_all, z0, method="L-BFGS-B").x
            loga = z[0]
            for j in range(J):
                vs[j][1] = z[1 + j]
        else:
            for j in range(J):
                vs[j] = minimize(lambda v: -item_ll(v, j, R[j]), vs[j], method="L-BFGS-B").x
        if abs(ll - ll_old) < 1e-7 * max(1.0, abs(ll)):
            break
        ll_old = ll
    P = probs_all()
    post, ll = estep(P)
    # Standard errors: cross-product of person scores, with d log P / d parameter by finite differences.
    blocks, names = [], []
    for j in range(J):
        npar = 1 + (K[j] - 1) if model != "rasch" else (K[j] - 1)
        base = np.log(P[j])
        dl = np.zeros((len(Q), K[j], K[j]))  # (Q, category, parameter in natural units a, b1..)
        a, b = unpack(vs[j], K[j])
        if model == "rasch":
            a = math.exp(loga)
        nat = np.concatenate([[a], b])
        for t in range(len(nat)):
            e = np.zeros(len(nat))
            h = 1e-5 * max(1.0, abs(nat[t]))
            e[t] = h
            up, dn = nat + e, nat - e
            dl[:, :, t] = (np.log(cat_probs(up[0], up[1:])) - np.log(cat_probs(dn[0], dn[1:]))) / (2 * h)
        if model == "rasch":
            dl = dl[:, :, 1:]
        Sj = np.einsum("nq,nqp->np", post, dl[:, Xi[:, j], :].transpose(1, 0, 2)) * obs[:, j][:, None]
        blocks.append(Sj)
        names += ([f"{items[j]}:a"] if model != "rasch" else []) + [f"{items[j]}:b{k}" for k in range(1, K[j])]
    Sc = np.hstack(blocks)
    try:
        cov = np.linalg.inv(Sc.T @ Sc)
        se = np.sqrt(np.clip(np.diag(cov), 0, None))
    except np.linalg.LinAlgError:
        se = np.full(Sc.shape[1], np.nan)
    se_of = dict(zip(names, se))
    item_rows = []
    info = np.zeros(len(Q))
    rmsd = []
    for j in range(J):
        a, b = unpack(vs[j], K[j])
        if model == "rasch":
            a = math.exp(loga)
        c = cum_probs(a, b)
        full = np.hstack([np.ones((len(Q), 1)), c, np.zeros((len(Q), 1))])
        pc = cat_probs(a, b)
        dP = a * (full[:, :-1] * (1 - full[:, :-1]) - full[:, 1:] * (1 - full[:, 1:]))
        info += np.sum(dP ** 2 / pc, axis=1)
        mass = post[obs[:, j]].sum(axis=0)
        obs_score = (post[obs[:, j]] * X[obs[:, j], j][:, None]).sum(axis=0) / np.maximum(mass, 1e-12)
        exp_score = pc @ np.arange(K[j])
        wq = mass / mass.sum()
        r_ = math.sqrt(float(np.sum(wq * (obs_score - exp_score) ** 2))) / (K[j] - 1)
        rmsd.append(r_)
        row = [items[j], a, se_of.get(f"{items[j]}:a"), float(np.mean(b)), int(obs[:, j].sum()), float(np.nanmean(X[:, j])), r_]
        row += [float(b[k]) if k < len(b) else None for k in range(max(K) - 1)]
        row += [se_of.get(f"{items[j]}:b{k + 1}") if k < len(b) else None for k in range(max(K) - 1)]
        item_rows.append(row)
    eap = post @ Q
    psd = np.sqrt(np.maximum(post @ Q ** 2 - eap ** 2, 0))
    rel = float(np.var(eap) / (np.var(eap) + np.mean(psd ** 2)))
    pid = params.get("id")
    ids = [label(v) for v in D[pid].tolist()] if pid else [str(i + 1) for i in range(D.num_rows)]
    ids = [v for v, k in zip(ids, keep) if k]
    persons = [[i, float(t), float(s), float(np.nansum(x)), int(np.sum(~np.isnan(x)))] for i, t, s, x in zip(ids, eap, psd, X)]
    info_rows = [[float(q), float(v), float(1 / math.sqrt(v + 1)) if v >= 0 else None] for q, v in zip(Q, info) if -4 <= q <= 4]
    dif_rows = []
    grp = params.get("group")
    if grp:
        import statsmodels.api as sm

        column(D, grp, "group")
        gv = np.array([label(v) for v in D[grp].tolist()], dtype=object)[keep]
        lv = sorted(set(gv))
        if len(lv) != 2:
            raise ValueError(f"group: DIF needs exactly two groups; '{grp}' has {len(lv)}")
        g01 = (gv == lv[1]).astype(float)
        for j in range(J):
            m = obs[:, j] & ~np.isnan(X).any(axis=1)
            rest = np.nansum(np.delete(X, j, axis=1), axis=1)[m]
            y, gg = X[m, j], g01[m]
            if K[j] == 2:
                f0 = sm.Logit(y, np.column_stack([np.ones(m.sum()), rest])).fit(disp=0)
                f1 = sm.Logit(y, np.column_stack([np.ones(m.sum()), rest, gg])).fit(disp=0)
                f2 = sm.Logit(y, np.column_stack([np.ones(m.sum()), rest, gg, rest * gg])).fit(disp=0)
                u_chi, n_chi = 2 * (f1.llf - f0.llf), 2 * (f2.llf - f1.llf)
                # Mantel-Haenszel common odds ratio over rest-score strata
                num = den = 0.0
                for sc in np.unique(rest):
                    s_ = rest == sc
                    A_ = np.sum((gg[s_] == 0) & (y[s_] == 1)); B_ = np.sum((gg[s_] == 0) & (y[s_] == 0))
                    C_ = np.sum((gg[s_] == 1) & (y[s_] == 1)); D_ = np.sum((gg[s_] == 1) & (y[s_] == 0))
                    tot = s_.sum()
                    num += A_ * D_ / tot
                    den += B_ * C_ / tot
                alpha = num / den if den > 0 else math.nan
                delta = -2.35 * math.log(alpha) if alpha and alpha > 0 else math.nan
                pu = float(stats.chi2.sf(u_chi, 1))
                cls = "C" if abs(delta) >= 1.5 and pu < 0.05 else ("A" if abs(delta) < 1 or pu >= 0.05 else "B")
                dif_rows.append([items[j], float(u_chi), pu, float(n_chi), float(stats.chi2.sf(n_chi, 1)), float(delta), cls])
            else:
                f1 = sm.OLS(y, np.column_stack([np.ones(m.sum()), rest])).fit()
                f2 = sm.OLS(y, np.column_stack([np.ones(m.sum()), rest, gg])).fit()
                f3 = sm.OLS(y, np.column_stack([np.ones(m.sum()), rest, gg, rest * gg])).fit()
                Fu = (f1.ssr - f2.ssr) / (f2.ssr / f2.df_resid)
                Fn = (f2.ssr - f3.ssr) / (f3.ssr / f3.df_resid)
                dif_rows.append([items[j], float(Fu), float(stats.f.sf(Fu, 1, f2.df_resid)), float(Fn), float(stats.f.sf(Fn, 1, f3.df_resid)), None, None])
    kmax = max(K) - 1
    if hasattr(ctx, "note"):
        ctx.note(persons=N, items=J, iterations=it + 1, model=model)
    out = {
        "items": result([("item", STRING), ("discrimination", NUMBER), ("discrimination_se", NUMBER), ("difficulty", NUMBER), ("n", NUMBER), ("mean_score", NUMBER), ("rmsd", NUMBER)]
                        + [(f"threshold_{k + 1}", NUMBER) for k in range(kmax)] + [(f"threshold_{k + 1}_se", NUMBER) for k in range(kmax)], item_rows),
        "persons": result([("id", STRING), ("theta", NUMBER), ("theta_se", NUMBER), ("sum_score", NUMBER), ("answered", NUMBER)], persons),
        "information": result([("theta", NUMBER), ("test_information", NUMBER), ("theta_se", NUMBER)], info_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["persons", N], ["items", J], ["log_likelihood", ll], ["iterations", it + 1], ["marginal_reliability", rel],
                                                                        ["items_rmsd_above_0.1", int(sum(r > 0.1 for r in rmsd))]]),
    }
    if grp:
        out["dif"] = result([("item", STRING), ("uniform_statistic", NUMBER), ("uniform_p", NUMBER), ("nonuniform_statistic", NUMBER), ("nonuniform_p", NUMBER), ("mh_delta", NUMBER), ("ets_class", STRING)], dif_rows)
    return out
