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
"""stats.causal_effect — the effect of a policy or treatment from
observational data: difference-in-differences or propensity score matching.

Kind `blocks`.
- did: y = a + b·treated + c·after + δ·treated·after (+ covariates); δ is
  the effect: the change in the treated group minus the change in the
  others. Standard errors clustered by unit when a unit column is given
  (Bertrand, Duflo & Mullainathan 2004). Parallel trends check: before the
  policy, the difference in slope over time between the groups (it should
  be close to zero).
- matching: a logistic regression of treated on the covariates gives each
  row a propensity score; each treated row is matched to the untreated row
  with the nearest score (with replacement, within a caliper of 0.2 sd of
  the logit score, Austin 2011). The effect on the treated (ATT) is the mean
  difference over matched pairs, with the Abadie–Imbens-style standard error
  that counts how often a control is reused. Balance: standardised mean
  differences of the covariates before and after matching.
"""
import math

import numpy as np

from block_common import ROW, carried, fields, in_order, tidy
from fit_common import Moments, Terms, Triangle, by_cluster
from qstudio.keytable import KeyTable
from qstudio.sorter import aligned
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, numbers, per_value, result, table

TRUE = {"1", "1.0", "true", "yes", "treated", "y"}
FALSE = {"0", "0.0", "false", "no", "control", "untreated", "n"}


def flag(T, name, what):
    def read(v):
        if is_missing(v):
            return np.nan
        s = label(v).strip().lower()
        if s not in TRUE | FALSE:
            raise ValueError(f"{what}: use 1 (or yes) and 0 (or no); found '{label(v)}'")
        return 1.0 if s in TRUE else 0.0
    return np.array(per_value(read, T[name]))


def logit_fit(rows, k, iters=50):
    b = np.zeros(k)
    for _ in range(iters):
        H, g = 1e-8 * np.eye(k), np.zeros(k)
        for _, X, d in rows():
            p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
            H += X.T @ (X * (p * (1 - p))[:, None])
            g += X.T @ (d - p)
        step = np.linalg.solve(H, g)
        b += step
        if np.max(np.abs(step)) < 1e-10:
            break
    return b


async def run(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.causal_effect")
    yc = column(T, params.get("outcome"), "outcome", numeric=True)
    tc = column(T, params.get("treated"), "treated")
    method = params.get("method", "did")
    covs = list(params.get("covariates") or [])

    def read(b, X, keep, *more):
        """The rows of a block with an outcome, whether they were treated, and everything else."""
        y, d = numbers(b, yc), flag(b, tc, "treated")
        cols = {"y": y, "d": d, **X, **dict(zip(("post", "t", "u"), more))}
        for a in (y, d, *more[:1]):
            keep = keep & ~np.isnan(a)
        kept.add(Batch(kept.schema, cols).filter(keep))

    if method == "did":
        timec = column(T, params.get("time"), "time")
        after_v = params.get("after")
        if after_v is None or after_v == "":
            raise ValueError("after: the first period after the policy started (rows from this period on count as after)")
        num_time, uc = T.schema[timec].type == NUMBER, params.get("unit")
        if uc:
            column(T, uc, "unit")
        terms = Terms(T, covs, constant=False)
        kept = ctx.store.keep(Schema([*[Field(c, NUMBER) for c in ("y", "d")], *terms.fields, *[Field(c, NUMBER) for c in ("post", "t")], *([Field("u", T.schema[uc].type)] if uc else [])]))
        async for b in T:
            v = b[timec]
            post = np.where(np.isnan(v), np.nan, v >= float(after_v)) if num_time else np.array([np.nan if is_missing(x) else float(label(x) >= str(after_v)) for x in v.tolist()], dtype=float)
            read(b, *terms.read(b), post, v if num_time else np.zeros(len(v)), *([b[uc]] if uc else []))
        terms.close()
        names = ["(constant)", "treated", "after", "treated × after (effect)", *terms.names]
        n, k = kept.num_rows, len(names)

        def rows():
            for b, X in terms.over(kept, extra=5):
                yield b, np.column_stack([np.ones(len(X)), b["d"], b["post"], b["d"] * b["post"], X[:, :-5], b["y"]])

        tri, cells = Triangle(k + 1), {(g, p): Moments(1) for g in (1.0, 0.0) for p in (0.0, 1.0)}
        slope, first, last = Triangle(5), math.inf, -math.inf  # the rows before the policy
        for b, M in rows():
            tri.add(M)
            for (g, p), m in cells.items():
                m.add(b["y"][(b["d"] == g) & (b["post"] == p)][:, None])
            pre = b["post"] == 0
            if num_time and pre.any():
                t = b["t"][pre]
                slope.add(np.column_stack([np.ones(len(t)), b["d"][pre], t, b["d"][pre] * t, b["y"][pre]]))
                first, last = min(first, float(t.min())), max(last, float(t.max()))
        b, inv, rss = tri.solve(k)
        if uc:
            S, G = by_cluster(ctx.store, ((M[:, :-1] * (M[:, -1] - M[:, :-1] @ b)[:, None], [r["u"]]) for r, M in rows()), k)
            V = G / (G - 1) * (n - 1) / (n - k) * inv @ S @ inv
            dfr = G - 1
        else:
            V = inv * rss / (n - k)
            dfr = n - k
        se = np.sqrt(np.diag(V))
        tq = stats.t.ppf(0.975, dfr)
        coef = [[nm, float(bi), float(s), float(bi / s), float(2 * stats.t.sf(abs(bi / s), dfr)), float(bi - tq * s), float(bi + tq * s)] for nm, bi, s in zip(names, b, se)]
        means = []
        for gname, gv in (("treated", 1.0), ("control", 0.0)):
            for pname, pv in (("before", 0.0), ("after", 1.0)):
                m = cells[gv, pv]
                means.append([gname, pname, float(m.mean[0]) if m.n else None, m.n])
        # Parallel trends before the policy (numeric time only): slope difference between groups.
        check = []
        if first < last:
            bp, invp, rssp = slope.solve(4)
            sp = np.sqrt(np.diag(invp) * rssp / max(1, slope.n - 4))
            check.append(["pre-period slope difference (treated − control)", float(bp[3]), float(sp[3]), float(2 * stats.t.sf(abs(bp[3] / sp[3]), max(1, slope.n - 4))) if sp[3] > 0 else None])
        ctx.note(method="did", rows=int(n))
        return {"effect": result([("term", STRING), ("estimate", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], coef),
                "groups": result([("group", STRING), ("period", STRING), ("mean", NUMBER), ("n", NUMBER)], means),
                "checks": result([("check", STRING), ("estimate", NUMBER), ("se", NUMBER), ("p", NUMBER)], check)}
    if method != "matching":
        raise ValueError("method must be did or matching")
    if not covs:
        raise ValueError("covariates: matching needs the characteristics that explain who was treated")
    terms = Terms(T, covs)
    kept = ctx.store.keep(Schema([Field("y", NUMBER), Field("d", NUMBER), *terms.fields]))
    async for b in T:
        read(b, *terms.read(b))
    cn, k = terms.close().names, terms.width
    outcome = {1.0: Moments(1), 0.0: Moments(1)}
    for b in kept:
        for g, m in outcome.items():
            m.add(b["y"][b["d"] == g][:, None])
    if any(m.n < 2 for m in outcome.values()):
        raise ValueError("treated: both groups need at least two rows")

    def rows():
        return ((b, X, b["d"]) for b, X in terms.over(kept))

    b_ = logit_fit(rows, k)
    # All rows in order of their score, of equal scores the treated first: the nearest control below a treated row is
    # the last control before it, the nearest above the first one after it.
    every = {1.0: Moments(k + 1), 0.0: Moments(k + 1)}  # the covariates and the score, per group
    line = ctx.store.sorter(fields(("lp", NUMBER), ("control", NUMBER), ("row", NUMBER), ("y", NUMBER)), ["lp", "control"])
    score, at = Moments(1), 0
    for b, X, d in rows():
        lp = tidy(X @ b_)  # equal characteristics give equal scores, whatever the block
        score.add(lp[:, None])
        for g, m in every.items():
            m.add(np.column_stack([X, lp])[d == g])
        line.add(Batch(line.schema, {"lp": lp, "control": 1 - d, "row": np.arange(at, at + len(lp), dtype=float), "y": b["y"]}))
        at += len(lp)
    cal = float(params.get("caliper", 0.2)) * math.sqrt(float(score.var()[0]))
    line = in_order(ctx.store, line, line.schema)
    after = ctx.store.keep(fields(("lp", NUMBER), ("row", NUMBER), ("y", NUMBER)))
    state = {}
    for b in line.backwards():  # the first control after each row, made from the last row to the first
        c = b["control"][::-1] == 1
        after.add(Batch(after.schema, {n: carried(b[n][::-1], c, state, n)[::-1] for n in after.schema.names}))
    after.flip()
    pairs, used, dropped, state, take = Moments(1), KeyTable(ctx.store, [NUMBER], ["sum"]), 0, {}, aligned(after)
    for b in line:
        c, next_ = b["control"] == 1, take(b.num_rows)
        before = {n: carried(b[n], c, state, n)[~c] for n in after.schema.names}
        next_ = {n: next_[n][~c] for n in after.schema.names}
        lp, y = b["lp"][~c], b["y"][~c]
        under, over = np.abs(before["lp"] - lp), np.abs(next_["lp"] - lp)
        below = (under <= over) | np.isnan(over)  # with a tie the one below
        far = np.where(below, under, over)
        near = ~((cal > 0) & (far > cal))
        dropped += int((~near).sum())
        pairs.add((y - np.where(below, before["y"], next_["y"]))[near][:, None])
        who = np.where(below, before["row"], next_["row"])[near]
        used.add([who], [np.ones(len(who))])
    N = pairs.n
    if N < 2:
        raise ValueError("too few treated rows found a match within the caliper; widen it or check the overlap of the groups")
    att = float(pairs.mean[0])
    times = ctx.store.keep(fields((ROW, NUMBER), ("times", NUMBER)))
    reused, controls, most = 0.0, 0, 0.0
    for (who,), (u,) in used.blocks():
        times.add(Batch(times.schema, {ROW: who, "times": u}))
        reused, controls, most = reused + float((u * (u - 1)).sum()), controls + len(u), max(most, float(u.max()))
    # variance with reused controls (K_j = times control j is used): Var = (sum over pairs of squared deviations + sum K_j(K_j - 1) s2_c) / N^2
    s2c = float(outcome[0.0].var()[0])
    var = (float(pairs.S[0, 0]) + reused * s2c) / N ** 2
    se = math.sqrt(var)
    z = stats.norm.ppf(0.975)
    effect = [["effect on the treated (ATT)", att, se, att / se, float(2 * stats.norm.sf(abs(att / se))), att - z * se, att + z * se],
              ["naive difference in means", float(outcome[1.0].mean[0] - outcome[0.0].mean[0]), None, None, None, None, None]]
    bal = []
    matched, at, it, have = np.zeros(k + 1), 0, iter(times), None  # the sum over the controls used, as often as they are used
    for b, X, _ in rows():
        end = at + len(X)
        while True:
            have = next(it, None) if have is None or not have.num_rows else have
            if have is None:
                break
            i = int(np.searchsorted(have[ROW], end))
            idx = (have[ROW][:i] - at).astype(np.intp)
            matched += have["times"][:i] @ np.column_stack([X[idx], X[idx] @ b_])
            have = Batch(have.schema, {c: a[i:] for c, a in have.columns.items()})
            if have.num_rows:
                break
        at = end
    sd = np.sqrt((every[1.0].var() + every[0.0].var()) / 2)
    with np.errstate(divide="ignore", invalid="ignore"):
        smd = [np.where(sd > 0, (every[1.0].mean - other) / sd, np.nan).tolist() for other in (every[0.0].mean, matched / N)]
    bal += [[nm, smd[0][i], smd[1][i]] for i, nm in enumerate(cn) if i] + [["propensity score (logit)", smd[0][k], smd[1][k]]]
    checks = [["treated rows matched", N, None, None], ["treated rows without a match within the caliper", dropped, None, None],
              ["controls used", controls, None, None], ["largest reuse of one control", int(most), None, None]]
    ctx.note(method="matching", pairs=N)
    return {"effect": result([("term", STRING), ("estimate", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], effect),
            "groups": result([("covariate", STRING), ("smd_before", NUMBER), ("smd_after", NUMBER)], bal),
            "checks": result([("check", STRING), ("estimate", NUMBER), ("se", NUMBER), ("p", NUMBER)], checks)}
