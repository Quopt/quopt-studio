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

Kind `combine` with one input: the table is read whole (at most 1,000,000
rows).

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

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import coded
from stats_frequencies import _label, weights

SHOW = ("counts", "row_percent", "column_percent", "total_percent")


def combine(params, ctx, inputs=None):
    inputs = inputs or {}
    if "data" not in inputs:
        raise ValueError("stats.crosstab needs an input table")
    T = inputs["data"]
    r, c = params.get("rows"), params.get("columns")
    for k, n in (("rows", r), ("columns", c)):
        if n not in T.schema:
            raise ValueError(f"{k}: column '{n}' does not exist. Columns: {T.schema.names}")
    if r == c:
        raise ValueError("rows and columns must be two different columns")
    show = params.get("show", "counts")
    if show not in SHOW:
        raise ValueError(f"show must be one of {', '.join(SHOW)}")
    w = weights(T, params.get("weight"))
    (rv, rk), (cv, ck) = coded(T[r]), coded(T[c])
    n = len(cv)
    total = np.bincount(rk.astype(np.int64) * n + ck, weights=w, minlength=len(rv) * n) if n else []
    seen = np.unique(rk.astype(np.int64) * n + ck).tolist()
    cells = {(rv[k // n], cv[k % n]): total[k] for k in seen if rv[k // n] is not None and cv[k % n] is not None}
    gone = np.array([v is None for v in rv], dtype=bool)[rk] | np.array([v is None for v in cv], dtype=bool)[ck]
    dropped = np.cumsum(w[gone])[-1] if gone.any() else 0.0  # added up row by row
    rv, cv = sorted({a for a, _ in cells}), sorted({b for _, b in cells})
    rt = {a: sum(cells.get((a, b), 0.0) for b in cv) for a in rv}
    ct = {b: sum(cells.get((a, b), 0.0) for a in rv) for b in cv}
    N = sum(rt.values())

    def val(n, a=None, b=None):
        if show == "counts":
            return n
        d = rt[a] if show == "row_percent" and a is not None else ct[b] if show == "column_percent" and b is not None else N
        return 100 * n / d if d else None

    labels = [_label(b) for b in cv]
    if len(set(labels + [_label(r)])) < len(labels) + 1 or "Total" in labels:
        raise ValueError(f"a value of '{c}' clashes with a column name of the table; recode it first")
    rows = [[_label(a)] + [val(cells.get((a, b), 0.0), a, b) for b in cv] + [val(rt[a], a, None)] for a in rv]
    rows.append(["Total"] + [val(ct[b], None, b) for b in cv] + [val(N)])
    schema = Schema([Field(r, STRING)] + [Field(l, NUMBER) for l in labels] + [Field("Total", NUMBER)])
    miss = Batch.from_rows(Schema([Field("left_out", NUMBER), Field("used", NUMBER)]), [[dropped, N]])
    O = np.array([[cells.get((a, b), 0.0) for b in cv] for a in rv])
    E = np.outer(O.sum(axis=1), O.sum(axis=0)) / N if N else O
    out = {"table": Batch.from_rows(schema, rows), "missing": miss,
           "test": Batch.from_rows(Schema([Field("statistic", STRING), Field("value", NUMBER), Field("df", NUMBER), Field("p", NUMBER)]), []),
           "expected": Batch.from_rows(Schema([Field(r, STRING)] + [Field(l, NUMBER) for l in labels]), [])}
    if params.get("expected"):
        out["expected"] = Batch.from_rows(out["expected"].schema, [[_label(a)] + list(E[i]) for i, a in enumerate(rv)])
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
