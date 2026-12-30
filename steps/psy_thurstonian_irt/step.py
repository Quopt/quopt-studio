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

from block_common import fields
from fit_common import Moments, pieces
from qstudio.table import NUMBER, STRING, Batch
from stats_common import column, columns, is_missing, label, numbers, result, table

SQ2 = math.sqrt(2.0)


async def run(params, ctx, inputs):
    from scipy.special import log_ndtr, ndtr

    A = table(inputs, "Score forced-choice test", "answers")
    Dg = await table(inputs, "Score forced-choice test", "design").table()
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
    P, D = len(pairs), len(traits)
    ta = np.array([traits.index(s) for s in sa]); tb = np.array([traits.index(s) for s in sb])
    la = np.array([items.index(i_) for i_ in ia]); lb = np.array([items.index(i_) for i_ in ib])
    I = len(items)
    keys = np.array([key[i_] for i_ in items])
    # Start values: thresholds from the proportions, loadings from the keys, scores from the ipsative counts.
    data = ctx.store.keep(fields(*[(f"p{l}", NUMBER) for l in range(P)]))
    N, chosen, asked = 0, np.zeros(P), np.zeros(P)
    async for b in A:
        Y = np.column_stack([numbers(b, p_) for p_ in pairs])
        N += len(Y)
        chosen += np.nansum(Y, axis=0)
        asked += (~np.isnan(Y)).sum(axis=0)
        data.add(Batch(data.schema, {f"p{l}": Y[:, l] for l in range(P)}))
    pm = np.clip(chosen / asked, 0.02, 0.98)
    from scipy.stats import norm as _n
    gam0 = -SQ2 * _n.ppf(pm)
    lam0 = keys * 1.0
    # Which item and which trait stand in a pair: z = (B eta - gamma) / sqrt 2, with B from the loadings.
    signs = np.zeros((P, I))
    signs[np.arange(P), la], signs[np.arange(P), lb] = 1.0, -1.0
    trait = np.zeros((I, D))
    trait[la, ta] = trait[lb, tb] = 1.0
    count_a, count_b = np.where(np.array(ka) > 0, 1.0, -1.0), np.where(np.array(kb) > 0, 1.0, -1.0)

    def ipsative(Y):
        obs, Y0 = ~np.isnan(Y), np.nan_to_num(Y)
        out = np.zeros((len(Y), D))
        for l in range(P):
            out[:, ta[l]] += np.where(obs[:, l], Y0[:, l] * count_a[l], 0)
            out[:, tb[l]] += np.where(obs[:, l], (1 - Y0[:, l]) * count_b[l], 0)
        return out

    def slopes(z, obs, Y0):
        """The log-likelihood of the answers and its first two derivatives to z."""
        lp, lq = log_ndtr(z), log_ndtr(-z)
        c = 0.5 * z ** 2 + 0.5 * math.log(2 * math.pi)
        up, down = np.exp(-c - lp), np.exp(-c - lq)
        d1 = np.where(obs, Y0 * up - (1 - Y0) * down, 0.0)
        d2 = np.where(obs, Y0 * up * (z + up) - (1 - Y0) * down * (z - down), 0.0)  # minus the second derivative
        return np.where(obs, Y0 * lp + (1 - Y0) * lq, 0.0).sum(axis=1), d1, d2

    def persons(Y, lam, gam, Pinv):
        """The most likely scores of persons given the items: Newton's method, the same optimum from any start."""
        obs, Y0 = ~np.isnan(Y), np.nan_to_num(Y)
        B = (signs * lam) @ trait / SQ2
        BB = np.einsum("li,lj->lij", B, B).reshape(P, D * D)
        eta = np.zeros((len(Y), D))

        def value(eta, k):
            z = eta @ B.T - gam / SQ2
            ll, d1, d2 = slopes(z, obs[k], Y0[k])
            return ll - 0.5 * np.sum((eta @ Pinv) * eta, axis=1), d1, d2

        now, d1, d2 = value(eta, slice(None))
        todo = np.arange(len(Y))
        for _ in range(100):
            H = Pinv + (d2[todo] @ BB).reshape(-1, D, D)
            step = np.linalg.solve(H, (d1[todo] @ B - eta[todo] @ Pinv)[:, :, None])[:, :, 0]
            size, open_ = 1.0, np.arange(len(todo))
            while len(open_):
                k = todo[open_]
                try_ = eta[k] + size * step[open_]
                v, a, c = value(try_, k)
                good = (v >= now[k] - 1e-12 * np.abs(now[k])) | (size < 1e-6)
                eta[k[good]], now[k[good]], d1[k[good]], d2[k[good]] = try_[good], v[good], a[good], c[good]
                open_, size = open_[~good], size / 2
            todo = todo[np.abs(step).max(axis=1) > 1e-9] if len(todo) else todo
            if not len(todo):
                break
        return eta, now, d1, d2, B

    def answers():
        for b in data:
            for s in pieces(b, (I + P) * D):
                yield np.column_stack([s[f"p{l}"] for l in range(P)])

    def fit(v, Pinv, curve=True):
        """The log posterior with every person at their best score, its gradient and curvature for the items, and the Moments of the scores."""
        lam, gam = v[:I], v[I:]
        total = -0.5 * np.sum((lam - keys) ** 2) / sl ** 2 - 0.5 * np.sum(gam ** 2) / sg ** 2
        g = np.r_[-(lam - keys) / sl ** 2, -gam / sg ** 2]
        H = np.diag(np.r_[np.full(I, 1 / sl ** 2), np.full(P, 1 / sg ** 2)])
        spread, own = Moments(D), trait.argmax(axis=1)
        for Y in answers():
            eta, now, d1, d2, B = persons(Y, lam, gam, Pinv)
            total += float(now.sum())
            spread.add(eta)
            E = eta[:, own] / SQ2  # per item the score of its trait
            g[:I] += ((d1 @ signs) * E).sum(axis=0)
            g[I:] -= d1.sum(axis=0) / SQ2
            if not curve:
                continue
            n = len(Y)
            for i in range(I):
                H[i, :I] += (d2 @ (signs * signs[:, i:i + 1]) * E * E[:, i:i + 1]).sum(axis=0)
            cross = -(signs * (d2.T @ E)) / SQ2
            H[I:, :I] += cross
            H[:I, I:] += cross.T
            H[np.arange(I, I + P), np.arange(I, I + P)] += d2.sum(axis=0) / 2
            # per person how the best score moves with the items
            C = np.empty((n, D, I + P))
            for d in range(D):
                C[:, d, :I] = (d2 @ (signs * B[:, d:d + 1])) * E - (d1 @ signs) * (trait[:, d] / SQ2)
                C[:, d, I:] = -d2 * B[:, d] / SQ2
            K = Pinv + (d2 @ np.einsum("li,lj->lij", B, B).reshape(P, D * D)).reshape(-1, D, D)
            half = np.linalg.solve(np.linalg.cholesky(K), C).reshape(n * D, I + P)
            H -= half.T @ half
        return total, g, H, spread

    Phi = np.eye(D)
    sg, sl = 5.0, 3.0

    v = np.r_[lam0, gam0]
    rounds = int(params.get("rounds", 5)) if params.get("estimate_correlations", True) else 1
    for rd in range(rounds):
        Pinv = np.linalg.inv(Phi)
        now, g, H, spread = fit(v, Pinv)
        converged = False
        for _ in range(int(params.get("max_iter", 3000))):
            vals, vecs = np.linalg.eigh(H)
            step = vecs @ ((vecs.T @ g) / np.maximum(np.abs(vals), 1e-6 * np.abs(vals).max()))  # uphill also where the curve bends the wrong way
            if float(g @ step) < 1e-10 * max(1.0, N ** 0.5):
                converged = True
                break
            size = 1.0
            while size > 1e-8:
                new = fit(v + size * step, Pinv)
                if new[0] > now:
                    break
                size /= 2
            else:
                converged = True  # nothing better within rounding
                break
            v, (now, g, H, spread) = v + size * step, new
        used = Pinv
        if rounds > 1:
            C = spread.corr() if D > 1 else np.eye(1)
            Phi = 0.5 * Phi + 0.5 * C  # damped update
            Phi = (Phi + Phi.T) / 2
            np.fill_diagonal(Phi, 1.0)
    lam, gam = v[:I], v[I:]
    Pinv = np.linalg.inv(Phi)
    pid = params.get("id")
    schema = fields(("id", STRING), ("trait", STRING), ("score", NUMBER), ("se", NUMBER), ("ipsative_score", NUMBER))

    def score(Y):
        """(score, its standard error, ipsative score, predicted shares)"""
        eta, _, _, _, B = persons(Y, lam, gam, used)
        # Standard errors: the inverse of the posterior curvature (Fisher information of the probit + prior).
        z = eta @ B.T - gam / SQ2
        p_ = np.clip(ndtr(z), 1e-12, 1 - 1e-12)
        wgt = np.exp(-z ** 2) / (2 * math.pi) / (p_ * (1 - p_)) * ~np.isnan(Y)
        H = Pinv + (wgt @ np.einsum("li,lj->lij", B, B).reshape(P, D * D)).reshape(-1, D, D)
        return eta, np.sqrt(np.diagonal(np.linalg.inv(H), axis1=1, axis2=2)), ipsative(Y), ndtr(z)

    scores, ses, ipsum, tot, pred = Moments(D), Moments(D), Moments(D), Moments(1), np.zeros(P)
    for Y in answers():
        eta, se, ips, p_ = score(Y)
        scores.add(eta), ses.add(se), ipsum.add(ips), tot.add(ips.sum(axis=1)[:, None])
        pred += np.where(np.isnan(Y), 0, p_).sum(axis=0)

    def start():
        at = 0

        def one(b):
            nonlocal at
            ids = [label(x) for x in b[pid].tolist()] if pid else [str(at + i + 1) for i in range(b.num_rows)]
            at += b.num_rows
            i = 0
            for s in pieces(b, P * D):
                eta, se, ips, _ = score(np.column_stack([numbers(s, p_) for p_ in pairs]))
                yield Batch(schema, {"id": np.repeat(np.array(ids[i:i + len(eta)], dtype=object), D), "trait": np.tile(np.array(traits, dtype=object), len(eta)), "score": eta.ravel(), "se": se.ravel(), "ipsative_score": ips.ravel()})
                i += len(eta)

        return one

    rel = []
    for d in range(D):
        ve, me = float(scores.S[d, d] / N), float(ses.S[d, d] / N + ses.mean[d] ** 2)
        rel.append([traits[d], ve / (ve + me), float(ses.mean[d]), math.sqrt(ipsum.S[d, d] / N)])
    item_rows = [[items[i], item_scale[items[i]], float(keys[i]), float(lam[i]), int(np.sum(la == i) + np.sum(lb == i))] for i in range(I)]
    pair_rows = [[pairs[l], ia[l], ib[l], float(gam[l]), float(chosen[l] / asked[l]), float(pred[l] / asked[l])] for l in range(P)]
    corr_rows = [[traits[a], traits[b], float(Phi[a, b])] for a in range(D) for b in range(a + 1, D)]
    if hasattr(ctx, "note"):
        ctx.note(persons=N, pairs=P, traits=D, converged=bool(converged))
    return {
        "scores": A.map(schema, start),
        "traits": result([("trait", STRING), ("reliability", NUMBER), ("mean_se", NUMBER), ("ipsative_sd", NUMBER)], rel),
        "items": result([("item", STRING), ("scale", STRING), ("key", NUMBER), ("loading", NUMBER), ("pairs", NUMBER)], item_rows),
        "pairs": result([("pair", STRING), ("item_a", STRING), ("item_b", STRING), ("threshold", NUMBER), ("observed_share_a", NUMBER), ("predicted_share_a", NUMBER)], pair_rows),
        "correlations": result([("trait_1", STRING), ("trait_2", STRING), ("correlation", NUMBER)], corr_rows),
        "summary": result([("statistic", STRING), ("value", NUMBER)], [["persons", N], ["pairs", P], ["traits", D], ["items", I], ["mixed_keyed_pairs", int(sum(1 for a, b in zip(ka, kb) if a * b < 0))],
                                                                        ["ipsative_total_sd", math.sqrt(tot.S[0, 0] / N)], ["converged", int(converged)]]),
    }
