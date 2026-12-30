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
"""stats.panel_regression — regression on panel data (entities × periods):
pooled OLS, fixed effects (entity, time or both), or random effects.

Kind `blocks`. Fixed effects use the within transformation (each variable
minus its entity mean; for two-way effects the entity and period means are
removed together, which also works for unbalanced panels);
the coefficients equal those of OLS with a dummy per entity (and period).
Random effects: Swamy–Arora feasible GLS, quasi-demeaning with
θ_i = 1 − √(σ²_e / (T_i σ²_u + σ²_e)). Standard errors: classical, or
clustered by entity (Liang & Zeger 1986, with the small-sample factor
G/(G−1)·(n−1)/(n−k)). With effects = random the Hausman test against fixed
effects is reported (both covariances with the within estimate of σ²_e).
"""
import numpy as np

from block_common import group_keys, in_order, new_segments
from fit_common import CELLS, Moments, Runs, Terms, Triangle, by_cluster
from qstudio.keytable import KeyTable, Numbering
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, columns, numbers, result, table

EFFECTS = ("pooled", "entity", "time", "twoway", "random")


def without_periods(store, matrix, lead, few, width):
    """matrix() minus the effects of the other groups (`few` of them), so that taking the means of the leading groups
    off gives the two-way within transformation. The effects are the coefficients of a dummy per group, from the
    normal equations of the dummies and the matrix, both within the leading groups (Frisch, Waugh and Lovell)."""
    codes, other = Numbering(), "h" if lead == "g" else "g"

    def rows():
        for b, key, M in matrix():
            yield (b, codes.codes([b[other]])), key, M

    means = Runs(store, rows, width)
    A, B, C, last = np.zeros((few, few)), np.zeros((few, width)), np.zeros((1, few)), None

    def close(C):
        """Groups that are complete: per group how often each of the few is in it."""
        n = C.sum(axis=1, keepdims=True)
        A[np.diag_indices(few)] += C.sum(axis=0)
        A[:] -= C.T @ (C / n)

    most = max(1, CELLS // few)
    for (b, code), M, _, m in means:
        np.add.at(B, code, M - m)
        new = new_segments([b[lead]], len(M), last)
        last = [b[lead][-1]]
        run = np.cumsum(new)
        for i in range(0, len(run), max(1, most)):
            r, c = run[i:i + most] - run[i], code[i:i + most]
            if new[i] and C.any():
                close(C)
                C = np.zeros((1, few))
            now = np.bincount(r * few + c, minlength=(int(r[-1]) + 1) * few).reshape(-1, few).astype(float)
            now[0] += C[0]
            if len(now) > 1:
                close(now[:-1])
            C = now[-1:]
    close(C)
    effect = np.linalg.pinv(A, hermitian=True, rcond=1e-11) @ B

    def less():
        for (b, code), key, M in rows():
            yield b, key, M - effect[code]

    return less


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.panel_regression")
    dep = column(T, params.get("dependent"), "dependent", numeric=True)
    preds = columns(T, params.get("predictors"), "predictors")
    ent = column(T, params.get("entity"), "entity")
    tim = column(T, params.get("time"), "time")
    eff = params.get("effects", "entity")
    if eff not in EFFECTS:
        raise ValueError(f"effects must be one of {', '.join(EFFECTS)}")
    errors = params.get("errors", "clustered")
    if errors not in ("classical", "clustered"):
        raise ValueError("errors must be classical or clustered")
    terms = Terms(T, preds, constant=False)
    kinds = [T.schema[ent].type, T.schema[tim].type]
    rows = ctx.store.keep(Schema([Field("y", NUMBER), Field("g", kinds[0]), Field("h", kinds[1]), *terms.fields]))
    seen = [KeyTable(ctx.store, [t], ["sum"]) for t in kinds]
    async for b in T:
        y = numbers(b, dep)
        cols, keep = terms.read(b)
        g, h = group_keys(b, [ent, tim])
        for a in (g, h):
            keep &= ~np.isnan(a) if a.dtype != object else np.not_equal(a, None).astype(bool)
        got = Batch(rows.schema, {"y": y, "g": g, "h": h, **cols}).filter(keep & ~np.isnan(y))
        rows.add(got)
        for s, c in zip(seen, ("g", "h")):
            s.add([got[c]], [np.ones(got.num_rows)])
    terms.close()
    names, k, n = terms.names, terms.width, rows.num_rows
    N, P = (sum(len(v[0]) for v in s.unordered()) for s in seen)
    # The rows in order of the groups whose means are needed; for two-way effects those are the larger of the two.
    lead = "h" if eff == "time" or (eff == "twoway" and P > N) else "g"
    sorter = ctx.store.sorter(rows.schema, [lead, "h" if lead == "g" else "g"])
    for b in rows:
        sorter.add(b)
    rows.drop()
    rows = in_order(ctx.store, sorter, rows.schema)
    last = None
    for b in rows:
        if not new_segments([b["g"], b["h"]], b.num_rows, last).all():
            raise ValueError("entity and time: some entity has two rows for one period; aggregate first")
        last = [b["g"][-1], b["h"][-1]]
    if N < 2:
        raise ValueError("entity: at least two entities are needed")

    def matrix():
        """[X y] per row, with the group the means are taken of."""
        for b, X in terms.over(rows, extra=1):
            X[:, -1] = b["y"]
            yield b, [b[lead]], X

    def centred(means):
        for b, M, _, m in means:
            yield b, M - m

    def least_squares(blocks):
        tri = Triangle(blocks.width)
        for _, M in blocks():
            tri.add(M)
        return tri.solve(blocks.width - 1)

    info, absorbed = [], 0
    if eff == "pooled":
        def final():
            for b, X in terms.over(rows, extra=2):
                yield b, np.column_stack([np.ones(len(X)), X[:, :-2], b["y"]])
        names_out = ["(constant)", *names]
        final.width = k + 2
    elif eff in ("entity", "time", "twoway"):
        make = matrix
        if eff == "twoway":
            make = without_periods(ctx.store, matrix, lead, min(N, P), k + 1)
        means = Runs(ctx.store, make, k + 1)

        def final():
            return centred(means)
        final.width = k + 1
        top = np.zeros(k)
        for _, M in final():
            top = np.maximum(top, np.abs(M[:, :-1]).max(axis=0, initial=0))
        if np.any(top < 1e-10):
            bad = [nm for nm, c in zip(names, top) if c < 1e-10]
            raise ValueError(f"predictors: {', '.join(bad)} do not vary within an entity (or period), so fixed effects absorb them; use random effects or leave them out")
        absorbed = (N if eff in ("entity", "twoway") else 0) + (P if eff in ("time", "twoway") else 0) - (1 if eff == "twoway" else 0)
        names_out = list(names)
    else:  # random effects, Swamy-Arora
        means = Runs(ctx.store, matrix, k + 1)

        def inside():
            return centred(means)
        inside.width = k + 1
        within = least_squares(inside)
        s2e = within[2] / (n - N - k)
        between, turned = Triangle(k + 2), 0.0
        for Ti, m in means.runs:
            between.add(np.column_stack([np.ones(len(Ti)), m]))
            turned += float(np.sum(1 / Ti))
        Tbar = N / turned  # harmonic mean of the periods per entity
        s2u = max(0.0, between.solve(k + 1)[2] / (N - k - 1) - s2e / Tbar)

        def theta(Ti):
            return 1 - np.sqrt(s2e / (Ti * s2u + s2e))

        def final():
            for b, M, Ti, m in means:
                th = theta(Ti)
                yield b, np.column_stack([1 - th, M - th[:, None] * m])
        final.width = k + 2
        names_out = ["(constant)", *names]
        mean = sum(float(theta(Ti).sum()) for Ti, _ in means.runs) / N
        info += [("sigma_u", np.sqrt(s2u)), ("sigma_e", np.sqrt(s2e)), ("theta_mean", mean), ("rho", s2u / (s2u + s2e) if s2u + s2e else 0.0)]
    b, inv, rss = least_squares(final)
    spread = Moments(1)
    for _, M in final():
        spread.add(M[:, -1:])
    ss_w = float(spread.S[0, 0])
    p = len(b)
    df = n - p - absorbed
    if errors == "clustered":
        S, G = by_cluster(ctx.store, ((M[:, :-1] * (M[:, -1] - M[:, :-1] @ b)[:, None], [r["g"]]) for r, M in final()), p)
        V = G / (G - 1) * (n - 1) / (n - p - absorbed) * inv @ S @ inv
        dfr = G - 1
    else:
        V = inv * rss / df
        dfr = df
    se = np.sqrt(np.diag(V))
    tval = b / se
    pval = 2 * stats.t.sf(np.abs(tval), dfr)
    q = stats.t.ppf(0.975, dfr)
    coef = [[nm, float(bi), float(s), float(t), float(pv), float(bi - q * s), float(bi + q * s)] for nm, bi, s, t, pv in zip(names_out, b, se, tval, pval)]
    r2 = 1 - rss / ss_w if ss_w else float("nan")
    summary = [("observations", n), ("entities", N), ("periods", P), ("r_squared" + ("_within" if eff in ("entity", "time", "twoway") else ""), r2), ("residual_df", df)] + info
    if eff == "random":  # Hausman: fixed against random effects, on the slopes
        bf, invf, rss_w = within
        s2 = rss_w / (n - k - N)  # one sigma for both, so the difference stays positive definite
        Vf = invf * s2
        Vr = inv[1:, 1:] * s2
        d = bf - b[1:]
        Dv = Vf - Vr
        H = float(d @ np.linalg.pinv(Dv) @ d)
        summary += [("hausman_chi2", H), ("hausman_df", k), ("hausman_p", float(stats.chi2.sf(H, k)))]
    ctx.note(effects=eff, errors=errors)
    return {"coefficients": result([("term", STRING), ("B", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], coef),
            "summary": result([("statistic", STRING), ("value", NUMBER)], [[a, float(v)] for a, v in summary])}
