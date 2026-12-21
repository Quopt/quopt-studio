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
"""sim.explain_spread: which inputs make an outcome spread over many runs? (ADR-0026)

The why-analysis of a Monte Carlo, sensitivity or experiment step (owner,
2026-12-21). Over a table of runs, one row per run with the inputs that were
varied and the outcome, it ranks the inputs by their influence:

- standardised regression coefficients (SRC): the outcome and every input in
  standard deviations, fitted with least squares. SRC² is an input's share of
  the outcome's variance when the inputs were drawn independently, and R² says
  how much of the spread a straight line explains at all;
- Spearman's rank correlation, which also holds for a curved but monotone
  effect;
- a tornado table: the outcome on the fitted line with the input at its 5th
  and at its 95th percentile, the others at their mean.

From a correlation table (the sensitivity output of sim.monte_carlo: constant,
variable, spearman_r) it ranks by |ρ| and gives ρ² as a rough share.
"""
import math

import numpy as np
from stats_common import column, result

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

NOT_INPUTS = {"run", "point", "replication", "seed", "id", "row"}


def _lines(lines):
    return Batch(Schema([Field("line", STRING)]), {"line": np.array([str(x) for x in lines], dtype=object)})


def _fmt(x):
    if x is None or (isinstance(x, float) and math.isnan(x)):
        return "–"
    a = abs(x)
    return f"{x:,.0f}" if a >= 1000 else f"{x:.1f}" if a >= 10 else f"{x:.2f}" if a >= 0.1 else f"{x:.3g}"


def ranks(x):
    from scipy.stats import rankdata
    return rankdata(x)


def from_runs(T, output, inputs):
    column(T, output, "output", numeric=True)
    if not inputs:
        inputs = [c for c in T.schema.names if c != output and T.schema[c].type == NUMBER
                  and c.lower() not in NOT_INPUTS and not c.endswith("_coded")]
    for c in inputs:
        column(T, c, "inputs", numeric=True)
    y = np.asarray(T[output], dtype=float)
    X = np.column_stack([np.asarray(T[c], dtype=float) for c in inputs]) if inputs else np.empty((len(y), 0))
    ok = np.isfinite(y) & np.isfinite(X).all(axis=1)
    y, X = y[ok], X[ok]
    sd = X.std(axis=0, ddof=1) if len(y) > 1 else np.zeros(X.shape[1])
    keep = sd > 0
    inputs = [c for c, k in zip(inputs, keep) if k]
    X, sd = X[:, keep], sd[keep]
    if not inputs:
        raise ValueError("inputs: no input varies over the runs")
    if len(y) < len(inputs) + 3:
        raise ValueError(f"only {len(y)} runs for {len(inputs)} inputs: too few to rank them (at least {len(inputs) + 3})")
    sy = y.std(ddof=1)
    if not sy > 0:
        raise ValueError(f"output: '{output}' is the same in every run, so there is no spread to explain")
    Z = (X - X.mean(axis=0)) / sd
    zy = (y - y.mean()) / sy
    src, *_ = np.linalg.lstsq(Z, zy, rcond=None)
    fit = Z @ src
    r2 = 1 - float(np.sum((zy - fit) ** 2) / np.sum(zy ** 2))
    ry = ranks(y)
    rho = [float(np.corrcoef(ranks(X[:, j]), ry)[0, 1]) for j in range(len(inputs))]
    b = src * sy / sd  # the slope in the outcome's unit per unit of the input
    rows = []
    for j, c in enumerate(inputs):
        lo, hi = np.percentile(X[:, j], [5, 95])
        at_lo = y.mean() + b[j] * (lo - X[:, j].mean())
        at_hi = y.mean() + b[j] * (hi - X[:, j].mean())
        rows.append([c, float(src[j]), float(src[j] ** 2) * 100, rho[j], float(lo), float(hi), float(at_lo), float(at_hi), float(abs(at_hi - at_lo))])
    rows.sort(key=lambda r: -abs(r[1]))
    lines = [f"Spread of {output} over {len(y)} runs: mean {_fmt(float(y.mean()))}, standard deviation {_fmt(float(sy))}, "
             f"5th–95th percentile {_fmt(float(np.percentile(y, 5)))}–{_fmt(float(np.percentile(y, 95)))}.",
             f"A straight line in the {len(inputs)} varied inputs explains {r2 * 100:.0f}% of the variance (R²)"
             f"{'; the rest is chance between seeds, curves or interactions' if r2 < 0.9 else ''}.",
             "Inputs, most influential first (SRC: change of the outcome in standard deviations per standard deviation of the input; "
             "SRC² is its share of the variance):"]
    for c, s, share, r, lo, hi, a, bb, w in rows:
        lines.append(f"- {c}: SRC {s:+.2f}, {share:.0f}% of the variance, Spearman ρ {r:+.2f}; from {_fmt(lo)} to {_fmt(hi)} "
                     f"(5th–95th percentile) moves {output} from {_fmt(a)} to {_fmt(bb)}")
    cols = [("input", STRING), ("src", NUMBER), ("variance_share_pct", NUMBER), ("spearman_r", NUMBER), ("input_p5", NUMBER),
            ("input_p95", NUMBER), ("output_at_p5", NUMBER), ("output_at_p95", NUMBER), ("swing", NUMBER)]
    return lines, result(cols, rows)


def from_correlations(T, output):
    for c in ("constant", "variable", "spearman_r"):
        column(T, c, "correlations")
    vs = list(dict.fromkeys(str(v) for v in T["variable"].tolist()))
    output = output or (vs[0] if vs else "")
    if output not in vs:
        raise ValueError(f"output: '{output}' is not in the correlations. Outputs: {', '.join(vs)}")
    rows = [[str(c), float(r)] for c, v, r in zip(T["constant"].tolist(), T["variable"].tolist(), np.asarray(T["spearman_r"], dtype=float))
            if str(v) == output and math.isfinite(r)]
    tot = sum(r * r for _, r in rows)
    rows = [[c, r, r * r / tot * 100 if tot else math.nan] for c, r in rows]
    rows.sort(key=lambda r: -abs(r[1]))
    lines = [f"Spread of {output}: the varied inputs ranked by Spearman's rank correlation with it (at the last time); "
             "ρ² is a rough share of their influence (exact when the effects are straight and the inputs independent):"]
    lines += [f"- {c}: ρ {r:+.2f}, {s:.0f}% of the squared correlations; a higher {c} gives a {'higher' if r > 0 else 'lower'} {output}" for c, r, s in rows]
    return lines, result([("input", STRING), ("spearman_r", NUMBER), ("share_pct", NUMBER)], rows)


def combine(params, ctx, inputs=None):
    T = (inputs or {}).get("runs")
    if T is None:
        raise ValueError("sim.explain_spread needs a table of runs (or the sensitivity output of sim.monte_carlo)")
    output = str(params.get("output") or "").strip()
    if "spearman_r" in T.schema and "constant" in T.schema:
        lines, tab = from_correlations(T, output)
    else:
        if not output:
            raise ValueError("output: choose the outcome column")
        lines, tab = from_runs(T, output, list(params.get("inputs") or []))
    ctx.note(lines=len(lines), inputs=tab.num_rows)
    return {"text": _lines(lines), "influence": tab}
