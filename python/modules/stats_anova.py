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
"""stats.anova — one-way and two-way analysis of variance with post-hoc tests.

Kind `blocks`. The model is fitted by least squares on the means of the groups, weighted by
their size, which gives the same table as a fit on the rows.
Two factors use sum-to-zero coding and Type III sums of squares, as SPSS
GLM Univariate does, so unequal group sizes give the same table as SPSS.
Post-hoc comparisons use the error mean square of the model: Tukey (the
Tukey-Kramer form for unequal sizes, from the studentized range) or
Bonferroni (t-tests, p times the number of pairs). Rows with a missing
value or a missing group are left out.
"""
import itertools

import numpy as np

from block_common import group_keys
from fit_common import solve
from qstudio.keytable import KeyTable, merge_vars
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, label, numbers, result, table


def coding(codes, n):
    """Sum-to-zero columns for a factor of n groups: the last group is -1 in each."""
    X = np.zeros((len(codes), n))
    X[np.arange(len(codes)), codes] = 1
    return X[:, :-1] - X[:, -1:]


async def run(params, ctx, inputs=None):
    from scipy import stats

    data = table(inputs, "stats.anova")
    v = column(data, params.get("value"), "value", numeric=True)
    fac = columns(data, params.get("factors"), "factors")
    if len(fac) > 2:
        raise ValueError("factors: one or two columns (more factors come with the general linear model)")
    if v in fac:
        raise ValueError("value cannot also be a factor")
    # Everything follows from the size, mean and sum of squares of every combination of groups.
    groups = KeyTable(ctx.store, [data.schema[f].type for f in fac], ["var"])
    async for b in data:
        y, keys = numbers(b, v), group_keys(b, fac)
        ok = ~np.isnan(y)
        for a in keys:
            ok &= ~np.isnan(a) if a.dtype != object else np.not_equal(a, None).astype(bool)
        y = y[ok]
        groups.add([a[ok] for a in keys], [np.ones(len(y)), y, np.zeros(len(y))])
    cells = [([label(x) for x in k], n, m, s) for keys, vals in groups.blocks() for *k, n, m, s in zip(*[a.tolist() for a in (*keys, *vals)])]
    levels = [sorted({c[0][i] for c in cells}) for i in range(len(fac))]
    for f, lv in zip(fac, levels):
        if len(lv) < 2:
            raise ValueError(f"factors: '{f}' has fewer than two groups with a value")
    code = np.array([[lv.index(x) for x, lv in zip(c[0], levels)] for c in cells])
    size, mean, ss_in = (np.array([c[j] for c in cells], dtype=float) for j in (1, 2, 3))
    n = float(size.sum())

    def merged(at):
        """[(labels, n, mean, sum of squares)] of the cells joined to the groups of the factors in at, in order of their labels."""
        u, inv = np.unique(code[:, at], axis=0, return_inverse=True)
        W, M, S = merge_vars(inv.ravel(), len(u), size, mean, ss_in)
        return [([levels[i][j] for i, j in zip(at, row)], *f) for row, *f in zip(u.tolist(), W.tolist(), M.tolist(), S.tolist())]

    parts = [coding(code[:, i], len(lv)) for i, lv in enumerate(levels)]
    names = list(fac)
    if len(fac) == 2 and params.get("interaction", True):
        parts.append((parts[0][:, :, None] * parts[1][:, None, :]).reshape(len(cells), -1))
        names.append(" × ".join(fac))
    X = np.column_stack([np.ones(len(cells)), *parts])
    root = np.sqrt(size)
    middle = float(size @ mean / n)
    beta, inv, ss_model = solve(X * root[:, None], (mean - middle) * root)
    ss_err = ss_model + float(ss_in.sum())
    df_err = n - np.linalg.matrix_rank(X * root[:, None])
    mse = ss_err / df_err if df_err else float("nan")
    rows, at = [], 1
    for name, part in zip(names, parts):
        own = slice(at, at + part.shape[1])
        at += part.shape[1]
        ss = float(beta[own] @ np.linalg.pinv(inv[own, own]) @ beta[own])
        with np.errstate(divide="ignore", invalid="ignore"):
            F = np.float64(ss / part.shape[1]) / mse
        rows.append([name, ss, float(part.shape[1]), ss / part.shape[1], F, float(stats.f.sf(F, part.shape[1], df_err)), ss / (ss + ss_err)])
    rows.append(["Error", ss_err, df_err, mse, None, None, None])
    rows.append(["Total (corrected)", float(ss_in.sum() + size @ (mean - middle) ** 2), n - 1, None, None, None, None])
    anova = result([("source", STRING), ("sum_sq", NUMBER), ("df", NUMBER), ("mean_sq", NUMBER), ("F", NUMBER), ("p", NUMBER), ("partial_eta_sq", NUMBER)], rows)

    mrows = []
    for at in [[i] for i in range(len(fac))] + ([[0, 1]] if len(fac) == 2 else []):
        for g, w, m, s in merged(at):
            mrows.append([" × ".join(fac[i] for i in at), " × ".join(g), w, m, float(np.sqrt(s / (w - 1))) if w > 1 else None])
    means = result([("factor", STRING), ("group", STRING), ("n", NUMBER), ("mean", NUMBER), ("sd", NUMBER)], mrows)

    how = params.get("posthoc", "tukey")
    prow = []
    if how != "none":
        for i, f in enumerate(fac):
            per = merged([i])
            pairs = list(itertools.combinations(per, 2))
            for ((a,), na, ma, _), ((b,), nb, mb, _) in pairs:
                diff = ma - mb
                se = float(np.sqrt(mse * (1 / na + 1 / nb)))
                if how == "tukey":
                    qv = abs(diff) / se * np.sqrt(2)
                    p = float(stats.studentized_range.sf(qv, len(per), df_err))
                    half = float(stats.studentized_range.ppf(0.95, len(per), df_err)) / np.sqrt(2) * se
                else:
                    p = min(1.0, float(2 * stats.t.sf(abs(diff) / se, df_err)) * len(pairs))
                    half = float(stats.t.ppf(1 - 0.025 / len(pairs), df_err)) * se
                prow.append([f, how, a, b, diff, se, p, diff - half, diff + half])
    post = result([("factor", STRING), ("method", STRING), ("group_a", STRING), ("group_b", STRING), ("difference", NUMBER), ("se", NUMBER), ("p", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)], prow)
    return {"anova": anova, "means": means, "posthoc": post}
