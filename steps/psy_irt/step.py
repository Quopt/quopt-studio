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

from block_common import fields
from fit_common import CELLS, Levels, Moments, logit_parts, newton, pieces, solve
from qstudio.keytable import KeyTable
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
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


async def run(params, ctx, inputs=None):
    from scipy.optimize import minimize
    from scipy import stats

    D = table(inputs, "Fit item response model")
    items = columns(D, params.get("items"), "items", numeric=True, min_n=3)
    model = params.get("model", "2pl")
    if model not in ("rasch", "2pl", "graded"):
        raise ValueError("model must be rasch, 2pl or graded")
    J = len(items)
    pid, grp = params.get("id"), params.get("group")
    if pid:
        column(D, pid, "id")
    if grp:
        column(D, grp, "group")
    # Persons with the same answers count as one: per pattern of answers how many persons gave it.
    patterns = KeyTable(ctx.store, [NUMBER] * J, ["sum"])
    by_group = Levels()
    N, ok = 0, True

    def answered(b):
        X = np.column_stack([numbers(b, i) for i in items])
        return X, ~np.isnan(X).all(axis=1)

    async for b in D:
        X, keep = answered(b)
        X = X[keep]
        x = X[~np.isnan(X)]
        ok = ok and not (x < 0).any() and np.allclose(x, np.round(x))
        N += len(X)
        patterns.add(list(X.T), [np.ones(len(X))])
        if grp:
            by_group.codes(np.array([label(v) for v in b[grp][keep].tolist()], dtype=object))
    if not ok:
        raise ValueError("items: answers must be whole numbers from 0 (0/1 for right/wrong, 0..K-1 for ordered answers)")
    kept = ctx.store.keep(Schema([Field(f"i{j}", NUMBER) for j in range(J)] + [Field("n", NUMBER)]))
    for keys, (n,) in patterns.blocks():
        kept.add(Batch(kept.schema, {**{f"i{j}": k for j, k in enumerate(keys)}, "n": n}))

    def answers():
        """[(answers, whether there is one, answers as whole numbers, persons)] over the patterns."""
        for b in kept:
            for s in pieces(b, len(Q) + J):
                X = np.column_stack([s[f"i{j}"] for j in range(J)])
                there = ~np.isnan(X)
                yield X, there, np.where(there, X, 0).astype(int), s["n"]

    top = np.zeros(J)
    for X, there, Xi, _ in answers():
        top = np.maximum(top, Xi.max(axis=0))
    K = [int(k) + 1 for k in top]
    if model in ("rasch", "2pl") and max(K) > 2:
        raise ValueError(f"{model} needs 0/1 answers; use model graded for ordered answers")
    for j, k in enumerate(K):
        if k < 2:
            raise ValueError(f"item '{items[j]}' has only one answer value")
    seen = [np.zeros(k) for k in K]  # per item how often each answer was given
    for X, there, Xi, n in answers():
        for j in range(J):
            seen[j] += np.bincount(Xi[there[:, j], j], weights=n[there[:, j]], minlength=K[j])
    # Start: b from the logit of the proportions at or above each category.
    vs = []
    for j in range(J):
        share = np.clip(np.cumsum(seen[j][::-1])[::-1] / seen[j].sum(), 0.01, 0.99)
        b0 = [-math.log(s / (1 - s)) / 1.0 for s in share[1:].tolist()]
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

    def posterior(P, there, Xi):
        """(the posterior of every person over the ability points, the log-likelihood of every person)"""
        logL = np.zeros((len(Xi), len(Q)))
        for j in range(J):
            lp = np.log(P[j]).T  # (K, Q)
            logL += np.where(there[:, j][:, None], lp[Xi[:, j]], 0.0)
        m = logL.max(axis=1, keepdims=True)
        Lw = np.exp(logL - m) * W0
        s = Lw.sum(axis=1, keepdims=True)
        return Lw / s, (np.log(s) + m)[:, 0]

    def estep(P):
        """The expected number of persons per ability point and answer of every item, and the log-likelihood."""
        R, ll = [np.zeros((len(Q), k)) for k in K], 0.0
        for X, there, Xi, n in answers():
            post, one = posterior(P, there, Xi)
            ll += float(n @ one)
            post *= n[:, None]
            for j in range(J):
                here = np.zeros((len(Xi), K[j]))
                here[np.arange(len(Xi)), Xi[:, j]] = there[:, j]
                R[j] += post.T @ here
        return R, ll

    ll_old = -math.inf
    max_iter = int(params.get("max_iter", 500))
    for it in range(max_iter):
        R, ll = estep(probs_all())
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
    R, ll = estep(P)
    # Standard errors: cross-product of person scores, with d log P / d parameter by finite differences.
    slopes, names = [], []
    for j in range(J):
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
        slopes.append(dl)
        names += ([f"{items[j]}:a"] if model != "rasch" else []) + [f"{items[j]}:b{k}" for k in range(1, K[j])]
    size = sum(d.shape[2] for d in slopes)
    cross, spread, noise, mass = np.zeros((size, size)), Moments(1), 0.0, np.zeros((J, len(Q)))
    for X, there, Xi, n in answers():
        post, _ = posterior(P, there, Xi)
        Sc = np.hstack([np.einsum("nq,nqp->np", post, slopes[j].transpose(1, 0, 2)[Xi[:, j]]) * there[:, j][:, None] for j in range(J)])
        cross += Sc.T @ (Sc * n[:, None])
        eap = post @ Q
        spread.add(eap[:, None], n)
        noise += float(n @ np.maximum(post @ Q ** 2 - eap ** 2, 0))
        mass += (there * n[:, None]).T @ post
    try:
        cov = np.linalg.inv(cross)
        se = np.sqrt(np.clip(np.diag(cov), 0, None))
    except np.linalg.LinAlgError:
        se = np.full(size, np.nan)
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
        obs_score = R[j] @ np.arange(K[j]) / np.maximum(mass[j], 1e-12)
        exp_score = pc @ np.arange(K[j])
        wq = mass[j] / mass[j].sum()
        r_ = math.sqrt(float(np.sum(wq * (obs_score - exp_score) ** 2))) / (K[j] - 1)
        rmsd.append(r_)
        row = [items[j], a, se_of.get(f"{items[j]}:a"), float(np.mean(b)), int(seen[j].sum()), float(seen[j] @ np.arange(K[j]) / seen[j].sum()), r_]
        row += [float(b[k]) if k < len(b) else None for k in range(max(K) - 1)]
        row += [se_of.get(f"{items[j]}:b{k + 1}") if k < len(b) else None for k in range(max(K) - 1)]
        item_rows.append(row)
    var = float(spread.S[0, 0] / spread.w)
    rel = float(var / (var + noise / N))
    schema = fields(("id", STRING), ("theta", NUMBER), ("theta_se", NUMBER), ("sum_score", NUMBER), ("answered", NUMBER))

    def persons():
        at = 0

        def one(b):
            nonlocal at
            X, keep = answered(b)
            ids = [label(v) for v in b[pid].tolist()] if pid else [str(at + i + 1) for i in range(b.num_rows)]
            at += b.num_rows
            X, there = X[keep], ~np.isnan(X[keep])
            Xi, step = np.where(there, X, 0).astype(int), max(64, CELLS // len(Q))
            both = [np.zeros((0, 2))]
            for i in range(0, len(X), step):
                post, _ = posterior(P, there[i:i + step], Xi[i:i + step])
                eap = post @ Q
                both.append(np.column_stack([eap, np.sqrt(np.maximum(post @ Q ** 2 - eap ** 2, 0))]))
            both = np.concatenate(both)
            return Batch(schema, {"id": np.array(ids, dtype=object)[keep], "theta": both[:, 0], "theta_se": both[:, 1], "sum_score": np.nansum(X, axis=1), "answered": there.sum(axis=1).astype(float)})

        return one

    info_rows = [[float(q), float(v), float(1 / math.sqrt(v + 1)) if v >= 0 else None] for q, v in zip(Q, info) if -4 <= q <= 4]
    dif_rows = []
    if grp:
        lv = sorted(by_group.place)
        if len(lv) != 2:
            raise ValueError(f"group: DIF needs exactly two groups; '{grp}' has {len(lv)}")
        most = sum(k - 1 for k in K) + 1
        cells = [np.zeros((most, K[j], 2)) for j in range(J)]  # persons per rest score, answer and group
        async for b in D:
            X, keep = answered(b)
            keep &= ~np.isnan(X).any(axis=1)
            X, g = X[keep].astype(int), np.array([label(v) == lv[1] for v in b[grp][keep].tolist()], dtype=int)
            for j in range(J):
                rest = X.sum(axis=1) - X[:, j]
                cells[j] += np.bincount((rest * K[j] + X[:, j]) * 2 + g, minlength=cells[j].size).reshape(cells[j].shape)
        for j in range(J):
            rest, y, gg = (a.astype(float) for a in np.nonzero(cells[j]))
            w = cells[j][cells[j] > 0]
            ones = np.ones(len(w))
            if K[j] == 2:
                f0, f1, f2 = (newton(logit_parts(lambda: [(M, y, w)], 2, M.shape[1]), np.zeros(M.shape[1]), w.sum(), 35)[1] for M in (np.column_stack(c) for c in ([ones, rest], [ones, rest, gg], [ones, rest, gg, rest * gg])))
                u_chi, n_chi = 2 * (f1 - f0), 2 * (f2 - f1)
                # Mantel-Haenszel common odds ratio over rest-score strata
                num = den = 0.0
                for (B_, D_), (A_, C_) in cells[j]:
                    tot = A_ + B_ + C_ + D_
                    if tot:
                        num += A_ * D_ / tot
                        den += B_ * C_ / tot
                alpha = num / den if den > 0 else math.nan
                delta = -2.35 * math.log(alpha) if alpha and alpha > 0 else math.nan
                pu = float(stats.chi2.sf(u_chi, 1))
                cls = "C" if abs(delta) >= 1.5 and pu < 0.05 else ("A" if abs(delta) < 1 or pu >= 0.05 else "B")
                dif_rows.append([items[j], float(u_chi), pu, float(n_chi), float(stats.chi2.sf(n_chi, 1)), float(delta), cls])
            else:
                root = np.sqrt(w)
                f1, f2, f3 = (solve(M * root[:, None], y * root)[2] for M in (np.column_stack(c) for c in ([ones, rest], [ones, rest, gg], [ones, rest, gg, rest * gg])))
                d2, d3 = w.sum() - 3, w.sum() - 4
                Fu = (f1 - f2) / (f2 / d2)
                Fn = (f2 - f3) / (f3 / d3)
                dif_rows.append([items[j], float(Fu), float(stats.f.sf(Fu, 1, d2)), float(Fn), float(stats.f.sf(Fn, 1, d3)), None, None])
    kmax = max(K) - 1
    if hasattr(ctx, "note"):
        ctx.note(persons=N, items=J, iterations=it + 1, model=model)
    out = {
        "items": result([("item", STRING), ("discrimination", NUMBER), ("discrimination_se", NUMBER), ("difficulty", NUMBER), ("n", NUMBER), ("mean_score", NUMBER), ("rmsd", NUMBER)]
                        + [(f"threshold_{k + 1}", NUMBER) for k in range(kmax)] + [(f"threshold_{k + 1}_se", NUMBER) for k in range(kmax)], item_rows),
        "persons": D.map(schema, persons),
        "information": result([("theta", NUMBER), ("test_information", NUMBER), ("theta_se", NUMBER)], info_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["persons", N], ["items", J], ["log_likelihood", ll], ["iterations", it + 1], ["marginal_reliability", rel],
                                                                        ["items_rmsd_above_0.1", int(sum(r > 0.1 for r in rmsd))]]),
    }
    if grp:
        out["dif"] = result([("item", STRING), ("uniform_statistic", NUMBER), ("uniform_p", NUMBER), ("nonuniform_statistic", NUMBER), ("nonuniform_p", NUMBER), ("mh_delta", NUMBER), ("ets_class", STRING)], dif_rows)
    return out
