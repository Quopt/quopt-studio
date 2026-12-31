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
"""stats.correlation — correlation matrix with p-values and n.

Kind `blocks`. Pearson, Spearman or Kendall (tau-b, as SPSS), with
two-sided p-values from SciPy. Missing values pairwise or listwise.
"""
import math

import numpy as np

from fit_common import Moments
from rank_common import kendall, spearman
from qstudio.calclog import MAX_PARTS, FirstRows, is_mark, write_down
from qstudio.table import NUMBER, STRING
from stats_common import columns, numbers, result, table
from stats_correlation_large import _block, _merge

METHODS = ("pearson", "spearman", "kendall")


def _pearson(r, n):
    """(r, p) with the t distribution of r."""
    from scipy import stats

    with np.errstate(divide="ignore"):
        return float(r), float(2 * stats.t.sf(abs(r) * np.sqrt((n - 2) / np.float64((1 - r) * (1 + r))), n - 2))


def _kendall(n, dis, a, b, both):
    """Kendall's tau-b and its p, exact without ties for few rows or a (nearly) perfect order, as SciPy does."""
    from scipy import stats

    tot = n * (n - 1) / 2
    score = tot - a[0] - b[0] + both - 2 * dis
    tau = float(np.clip(score / np.sqrt(tot - a[0]) / np.sqrt(tot - b[0]), -1, 1))
    c = min(dis, int(tot) - dis)
    if a[0] == 0 and b[0] == 0 and (n <= 33 or c <= 1):
        return tau, _exact(n, c)
    m = n * (n - 1.0)
    var = (m * (2 * n + 5) - a[2] - b[2]) / 18 + 2 * a[0] * b[0] / m + a[1] * b[1] / (9 * m * (n - 2))
    return tau, float(2 * stats.norm.sf(abs(score) / np.sqrt(var)))


def _exact(n, c):
    """The chance of at most c, or at least as many the other way, discordant pairs in a random order of n rows."""
    if 4 * c == n * (n - 1):
        return 1.0
    if n > 33:  # c is 0 or 1
        return 2 * (1 if c == 0 else n) / math.factorial(n) if n < 171 else 0.0
    ways = [1]
    for j in range(2, n + 1):  # how many orders of j rows have k discordant pairs
        ways = [sum(ways[max(0, k - j + 1):k + 1]) for k in range(len(ways) + j - 1)]
    return min(1.0, 2 * sum(ways[:c + 1]) / math.factorial(n))


async def run(params, ctx, inputs=None):
    data = table(inputs, "stats.correlation")
    names = columns(data, params.get("columns"), "columns", numeric=True, min_n=2)
    method = params.get("method", "pearson")
    if method not in METHODS:
        raise ValueError(f"method must be one of {', '.join(METHODS)}")
    listwise = params.get("missing", "pairwise") == "listwise"
    k, sums, low, high, kept = len(names), None, None, None, None
    own = list(dict.fromkeys(names))
    couples = [(i, j) for i in range(k) for j in range(i + 1, k)]
    first, marks, blocks, read, parts = [FirstRows(["x", "y"]) for _ in couples[:MAX_PARTS]], [], 0, 0, []  # for the calculation log
    if method != "pearson":
        kept = ctx.store.keep(data.schema.select(own))
    async for b in data:
        blocks, read = blocks + 1, read + b.num_rows
        if kept is not None:
            kept.add(b.select(own).filter(np.all([~np.isnan(numbers(b, n)) for n in own], axis=0)) if listwise else b.select(own))
            continue
        X = np.column_stack([numbers(b, n) for n in names])
        part = _block(X, listwise)
        sums = part if sums is None else _merge(sums, part)
        there = ~np.isnan(X)
        for f, (i, j) in zip(first, couples):
            ok = there.all(axis=1) if listwise else there[:, i] & there[:, j]
            f.add(X[ok, i], X[ok, j])
        if is_mark(blocks):
            marks.append((blocks, sums))
    pairs, R = [], {(n, n): 1.0 for n in names}
    for i, a in enumerate(names):
        for j in range(i + 1, k):
            b, r, p, n, log = names[j], float("nan"), float("nan"), 0, {}
            if method == "pearson":
                if sums is not None:
                    n, mx, my, sxx, syy, sxy = (s[i, j] for s in sums)
                    n = int(n)
                    log = {"mean_x": mx, "mean_y": my, "Sxx": sxx, "Syy": syy, "Sxy": sxy}
                    if n >= 3 and _varies(n, mx, sxx) and _varies(n, my, syy):
                        r, p = _pearson(np.clip(sxy / np.sqrt(sxx) / np.sqrt(syy), -1, 1), n)
            else:
                def rows(a=a, b=b):
                    for t in kept:
                        x, y = numbers(t, a), numbers(t, b)
                        ok = ~np.isnan(x) & ~np.isnan(y)
                        yield x[ok], y[ok]

                if method == "spearman":
                    m = spearman(ctx.store, rows, Moments(2))
                    n = m.n
                    log = {"mean_x": m.mean[0], "mean_y": m.mean[1], "Sxx": m.S[0, 0], "Syy": m.S[1, 1], "Sxy": m.S[0, 1]}
                    if n >= 3 and (np.diag(m.S) > 0).all():
                        r, p = _pearson(m.corr()[0, 1], n)
                else:
                    n, dis, ta, tb, both = kendall(ctx.store, rows)
                    log = {"pairs": n * (n - 1) / 2, "discordant": dis, "ties_x": ta[0], "ties_y": tb[0], "ties_both": both}
                    if n >= 3 and max(ta[0], tb[0]) < n * (n - 1) / 2:
                        r, p = _kendall(n, dis, ta, tb, both)
            R[(a, b)] = R[(b, a)] = r
            at = len(pairs)
            if at < MAX_PARTS:
                parts.append({"name": f"{a} and {b}", "x": a, "y": b, "at": {"output": "pairs", "row": at}, "values": {"n": n, **log}})
                if method == "pearson":
                    parts[-1]["rows"] = first[at].log()
                    if blocks > 1:
                        parts[-1]["blocks"] = [{"block": q, **{key: s[t][i, j] for t, key in enumerate(("n", "mean_x", "mean_y", "Sxx", "Syy", "Sxy"))}} for q, s in marks]
            pairs.append([a, b, r, p, n])
    pr = result([("column_a", STRING), ("column_b", STRING), ("r", NUMBER), ("p", NUMBER), ("n", NUMBER)], pairs)
    mx = result([("column", STRING)] + [(n, NUMBER) for n in names], [[a] + [R[(a, b)] for b in names] for a in names])
    write_down(ctx, lambda: {"rows": {"read": read}, "blocks": blocks, "parts": parts, "more_parts": len(pairs) - len(parts)})
    return {"pairs": pr, "matrix": mx}


def _varies(n, mean, ss):
    """Whether the values differ at all, or only by the rounding of their mean."""
    return ss > n * (1e-14 * mean) ** 2
