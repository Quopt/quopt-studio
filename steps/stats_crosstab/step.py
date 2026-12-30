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
"""stats.crosstab — two-way table of counts with row, column and total percentages.

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

One row per value of `rows`, one column per value of `columns`, with a
Total column and a Total row. `show` chooses what the cells hold: counts,
row % (each row adds to 100: "of the renters, how many are poor?"),
column % (each column adds to 100: "of the poor, how many rent?") or
total % (all cells add to 100). Rows with a missing value in either column
are left out, as in SPSS; the `missing` output counts them. With a `weight`
column every row counts its weight.

With `test` (A17): the chi-square test of independence as SPSS Crosstabs
shows it (Pearson, likelihood ratio, Yates and Fisher's exact test for a 2x2
table), Cramer's V and the expected-count check; `expected` gives the
expected counts. SciPy is imported only then.
"""

import numpy as np

from block_common import new_segments
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_frequencies import _label, weights

SHOW = ("counts", "row_percent", "column_percent", "total_percent")


async def run(params, ctx, inputs):
    if "data" not in inputs:
        raise ValueError("stats.crosstab needs an input table")
    data = inputs["data"]
    r, c = params.get("rows"), params.get("columns")
    for k, n in (("rows", r), ("columns", c)):
        if n not in data.schema:
            raise ValueError(f"{k}: column '{n}' does not exist. Columns: {data.schema.names}")
    if r == c:
        raise ValueError("rows and columns must be two different columns")
    show = params.get("show", "counts")
    if show not in SHOW:
        raise ValueError(f"show must be one of {', '.join(SHOW)}")
    cells = ctx.store.key_table([data.schema[r].type, data.schema[c].type], ["sum"])
    dropped = 0.0
    async for b in data:
        w = weights(b, params.get("weight"))
        there = np.ones(b.num_rows, dtype=bool)
        for k in (r, c):
            there &= ~np.isnan(b[k]) if data.schema[k].type == NUMBER else np.not_equal(b[k], None).astype(bool)
        dropped += float(w[~there].sum())
        cells.add([b[r][there], b[c][there]], [w[there]])
    # The table itself: a number per combination of a row value and a column value.
    rv, cv, found = [], {}, []
    for (a, k), (n,) in cells.blocks():
        new = new_segments([a], len(a), None if not rv else [rv[-1]])
        row = np.cumsum(new) + len(rv) - 1
        rv += a[new].tolist()
        place = {v: cv.setdefault(v, len(cv)) for v in dict.fromkeys(k.tolist())}
        found.append((row, np.array([place[v] for v in k.tolist()], dtype=np.int64), n))
    order = sorted(cv, key=lambda v: v)
    at = np.empty(len(cv), dtype=np.int64)
    at[[cv[v] for v in order]] = np.arange(len(cv))
    cv = order
    O = np.zeros((len(rv), len(cv)))
    for row, k, n in found:
        O[row, at[k]] = n
    rt, ct = O.sum(axis=1), O.sum(axis=0)
    N = float(rt.sum())

    def val(n, d):
        """Counts as asked: as they are, or as a percentage of d."""
        n, d = np.asarray(n, dtype=float), np.asarray(d, dtype=float)
        if show == "counts":
            return n
        with np.errstate(divide="ignore", invalid="ignore"):
            return np.where(d != 0, 100 * n / d, np.nan)

    labels = [_label(b) for b in cv]
    if len(set(labels + [_label(r)])) < len(labels) + 1 or "Total" in labels:
        raise ValueError(f"a value of '{c}' clashes with a column name of the table; recode it first")
    base = {"row_percent": rt[:, None], "column_percent": ct[None, :]}.get(show, N)
    body = np.vstack([val(O, base), val(ct, ct if show == "column_percent" else N)])
    side = np.append(val(rt, rt if show == "row_percent" else N), val(N, N))
    names = np.array([_label(a) for a in rv] + ["Total"], dtype=object)
    schema = Schema([Field(r, STRING)] + [Field(l, NUMBER) for l in labels] + [Field("Total", NUMBER)])
    miss = Batch.from_rows(Schema([Field("left_out", NUMBER), Field("used", NUMBER)]), [[dropped, N]])
    E = np.outer(rt, ct) / N if N else O
    out = {"table": Batch(schema, dict(zip(schema.names, [names, *body.T, side]))), "missing": miss,
           "test": Batch.from_rows(Schema([Field("statistic", STRING), Field("value", NUMBER), Field("df", NUMBER), Field("p", NUMBER)]), []),
           "expected": Batch.from_rows(Schema([Field(r, STRING)] + [Field(l, NUMBER) for l in labels]), [])}
    if params.get("expected"):
        out["expected"] = Batch(out["expected"].schema, dict(zip(out["expected"].schema.names, [names[:-1], *E.T])))
    if params.get("test"):
        out["test"] = chi_square(O, E, exact=params.get("exact", True))
    return out


def chi_square(O, E, exact=True):
    """Pearson chi-square, likelihood ratio, Fisher's exact (2x2), Cramer's V."""
    from scipy import stats

    sch = Schema([Field("statistic", STRING), Field("value", NUMBER), Field("df", NUMBER), Field("p", NUMBER)])
    r, c = O.shape
    if r < 2 or c < 2:
        raise ValueError("test: the table needs at least two rows and two columns")
    N, df = O.sum(), (r - 1) * (c - 1)
    with np.errstate(divide="ignore", invalid="ignore"):
        chi = float(np.nansum((O - E) ** 2 / E))
        g = float(2 * np.nansum(np.where(O > 0, O * np.log(O / E), 0.0)))
    rows = [["Pearson chi-square", chi, df, float(stats.chi2.sf(chi, df))],
            ["Likelihood ratio", g, df, float(stats.chi2.sf(g, df))]]
    if r == 2 and c == 2:
        yates = float(np.sum((np.maximum(np.abs(O - E) - 0.5, 0)) ** 2 / E))
        rows.append(["Continuity correction (Yates)", yates, 1, float(stats.chi2.sf(yates, 1))])
        if exact and np.allclose(O, np.round(O)):
            rows.append(["Fisher's exact test (two-sided)", None, None, float(stats.fisher_exact(np.round(O).astype(int)).pvalue)])
    rows.append(["Cramér's V", float(np.sqrt(chi / (N * (min(r, c) - 1)))), None, None])
    low = int((E < 5).sum())
    rows.append(["Cells with expected count below 5", low, None, None])
    rows.append(["Share of cells below 5 (%)", 100 * low / E.size, None, None])
    rows.append(["Smallest expected count", float(E.min()), None, None])
    rows.append(["Valid cases", float(N), None, None])
    return Batch.from_rows(sch, rows)
