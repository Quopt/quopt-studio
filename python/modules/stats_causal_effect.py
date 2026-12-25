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

Kind combine.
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

from qstudio.table import NUMBER, STRING
from stats_common import column, design, is_missing, label, numbers, per_value, result, table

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


def logit_fit(X, d, iters=50):
    b = np.zeros(X.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30)))
        W = p * (1 - p)
        H = X.T @ (X * W[:, None]) + 1e-8 * np.eye(X.shape[1])
        step = np.linalg.solve(H, X.T @ (d - p))
        b += step
        if np.max(np.abs(step)) < 1e-10:
            break
    return b


def smd(x, d, w=None):
    w = np.ones(len(x)) if w is None else w
    t, c = x[d == 1], x[d == 0]
    wc = w[d == 0]
    mt, mc = t.mean(), np.average(c, weights=wc) if wc.sum() > 0 else np.nan
    s = math.sqrt((t.var(ddof=1) + c.var(ddof=1)) / 2) if len(t) > 1 and len(c) > 1 else np.nan
    return (mt - mc) / s if s and s > 0 else np.nan


def combine(params, ctx, inputs=None):
    from scipy import stats

    T = table(inputs, "stats.causal_effect")
    yc = column(T, params.get("outcome"), "outcome", numeric=True)
    tc = column(T, params.get("treated"), "treated")
    method = params.get("method", "did")
    covs = list(params.get("covariates") or [])
    y = numbers(T, yc)
    d = flag(T, tc, "treated")
    if method == "did":
        timec = column(T, params.get("time"), "time")
        after_v = params.get("after")
        if after_v is None or after_v == "":
            raise ValueError("after: the first period after the policy started (rows from this period on count as after)")
        tv = T[timec].tolist()
        num_time = T.schema[timec].type == NUMBER
        post = np.array([np.nan if is_missing(v) else float((float(v) if num_time else label(v)) >= (float(after_v) if num_time else str(after_v))) for v in tv])
        X0, cn, keep = design(T, covs, constant=False) if covs else (np.empty((T.num_rows, 0)), [], np.ones(T.num_rows, dtype=bool))
        keep &= ~np.isnan(y) & ~np.isnan(d) & ~np.isnan(post)
        X = np.column_stack([np.ones(keep.sum()), d[keep], post[keep], d[keep] * post[keep], X0[keep]])
        names = ["(constant)", "treated", "after", "treated × after (effect)", *cn]
        yy = y[keep]
        b, *_ = np.linalg.lstsq(X, yy, rcond=None)
        e = yy - X @ b
        n, k = X.shape
        inv = np.linalg.pinv(X.T @ X)
        uc = params.get("unit")
        if uc:
            column(T, uc, "unit")
            uv = np.array([label(v) for v in T[uc].tolist()], dtype=object)[keep]
            _, gi = np.unique(uv, return_inverse=True)
            G = gi.max() + 1
            S = np.zeros((G, k))
            np.add.at(S, gi, X * e[:, None])
            V = G / (G - 1) * (n - 1) / (n - k) * inv @ (S.T @ S) @ inv
            dfr = G - 1
        else:
            V = inv * float(e @ e) / (n - k)
            dfr = n - k
        se = np.sqrt(np.diag(V))
        tq = stats.t.ppf(0.975, dfr)
        coef = [[nm, float(bi), float(s), float(bi / s), float(2 * stats.t.sf(abs(bi / s), dfr)), float(bi - tq * s), float(bi + tq * s)] for nm, bi, s in zip(names, b, se)]
        means = []
        for gname, gv in (("treated", 1.0), ("control", 0.0)):
            for pname, pv in (("before", 0.0), ("after", 1.0)):
                sel = (d[keep] == gv) & (post[keep] == pv)
                means.append([gname, pname, float(yy[sel].mean()) if sel.any() else None, int(sel.sum())])
        # Parallel trends before the policy (numeric time only): slope difference between groups.
        check = []
        if num_time:
            tt = np.array([float(v) if not is_missing(v) else np.nan for v in tv])[keep]
            pre = post[keep] == 0
            if len(np.unique(tt[pre])) >= 2:
                Xp = np.column_stack([np.ones(pre.sum()), d[keep][pre], tt[pre], d[keep][pre] * tt[pre]])
                bp, *_ = np.linalg.lstsq(Xp, yy[pre], rcond=None)
                ep = yy[pre] - Xp @ bp
                sp = np.sqrt(np.diag(np.linalg.pinv(Xp.T @ Xp)) * float(ep @ ep) / max(1, pre.sum() - 4))
                check.append(["pre-period slope difference (treated − control)", float(bp[3]), float(sp[3]), float(2 * stats.t.sf(abs(bp[3] / sp[3]), max(1, pre.sum() - 4))) if sp[3] > 0 else None])
        ctx.note(method="did", rows=int(n))
        return {"effect": result([("term", STRING), ("estimate", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], coef),
                "groups": result([("group", STRING), ("period", STRING), ("mean", NUMBER), ("n", NUMBER)], means),
                "checks": result([("check", STRING), ("estimate", NUMBER), ("se", NUMBER), ("p", NUMBER)], check)}
    if method != "matching":
        raise ValueError("method must be did or matching")
    if not covs:
        raise ValueError("covariates: matching needs the characteristics that explain who was treated")
    X0, cn, keep = design(T, covs, constant=True)
    keep &= ~np.isnan(y) & ~np.isnan(d)
    X, yy, dd = X0[keep], y[keep], d[keep]
    if dd.sum() < 2 or (1 - dd).sum() < 2:
        raise ValueError("treated: both groups need at least two rows")
    b = logit_fit(X, dd)
    lp = X @ b
    ps = 1 / (1 + np.exp(-lp))
    cal = float(params.get("caliper", 0.2)) * float(lp.std(ddof=1))
    ti, ci = np.flatnonzero(dd == 1), np.flatnonzero(dd == 0)
    order_c = ci[np.argsort(lp[ci])]
    sc = lp[order_c]
    j = np.searchsorted(sc, lp[ti])
    below, above = np.maximum(j - 1, 0), np.minimum(j, len(sc) - 1)  # the nearest controls on both sides; with a tie the one below
    best = np.where(np.abs(sc[below] - lp[ti]) <= np.abs(sc[above] - lp[ti]), below, above)
    near = ~((cal > 0) & (np.abs(sc[best] - lp[ti]) > cal))
    dropped = int((~near).sum())
    pairs = list(zip(ti[near], order_c[best[near]]))
    if len(pairs) < 2:
        raise ValueError("too few treated rows found a match within the caliper; widen it or check the overlap of the groups")
    diff = np.array([yy[i] - yy[j] for i, j in pairs])
    att = float(diff.mean())
    use = np.bincount([j for _, j in pairs], minlength=len(yy))
    # variance with reused controls (K_j = times control j is used): Var = (sum over pairs of squared deviations + sum K_j(K_j - 1) s2_c) / N^2
    s2c = float(np.var(yy[ci], ddof=1))
    N = len(pairs)
    var = (np.sum((diff - att) ** 2) + float(np.sum(use * (use - 1))) * s2c) / N ** 2
    se = math.sqrt(var)
    z = stats.norm.ppf(0.975)
    effect = [["effect on the treated (ATT)", att, se, att / se, float(2 * stats.norm.sf(abs(att / se))), att - z * se, att + z * se],
              ["naive difference in means", float(yy[dd == 1].mean() - yy[dd == 0].mean()), None, None, None, None, None]]
    bal = []
    w = np.zeros(len(yy))
    w[ti] = 1
    for _, j in pairs:
        w[j] += 1
    for c_i, nm in enumerate(cn[1:], 1):
        x = X[:, c_i]
        bal.append([nm, smd(x, dd), smd(x, dd, w)])
    bal.append(["propensity score (logit)", smd(lp, dd), smd(lp, dd, w)])
    checks = [["treated rows matched", N, None, None], ["treated rows without a match within the caliper", dropped, None, None],
              ["controls used", int((use > 0).sum()), None, None], ["largest reuse of one control", int(use.max()), None, None]]
    ctx.note(method="matching", pairs=N)
    return {"effect": result([("term", STRING), ("estimate", NUMBER), ("se", NUMBER), ("t", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], effect),
            "groups": result([("covariate", STRING), ("smd_before", NUMBER), ("smd_after", NUMBER)], bal),
            "checks": result([("check", STRING), ("estimate", NUMBER), ("se", NUMBER), ("p", NUMBER)], checks)}
