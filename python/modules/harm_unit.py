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
"""harm.unit — a visible unit correction (ADR-0036): thousands to persons,
percent to share, per capita, a rate from counts, a currency, or any factor.
Every converted column gets a new name (or replaces the old one) and the
step lists what it did, so nothing is harmonised silently."""
import numpy as np

from block_common import rowwise
from qstudio.table import NUMBER, STRING
from stats_common import column, columns, numbers, result, table, with_columns

CONV = {
    "factor": "multiply by the factor",
    "thousands_to_units": "× 1000 (thousands to units)",
    "units_to_thousands": "÷ 1000 (units to thousands)",
    "millions_to_units": "× 1 000 000 (millions to units)",
    "percent_to_share": "÷ 100 (percent to share)",
    "share_to_percent": "× 100 (share to percent)",
    "per_capita": "÷ the 'by' column × per (per capita, per 1000, per 100 000)",
    "rate_from_counts": "÷ the 'by' column × 100 (a percentage from a count and its base)",
    "base_from_rate": "÷ (the 'by' column / 100) (the base, such as the labour force, from a count and its rate)",
    "currency": "× the exchange rate (a number, or the 'by' column per row)",
}


async def run(params, ctx, inputs):
    data = table(inputs, "Convert units")
    cols = columns(data, params.get("columns"), "columns", numeric=True)
    conv = params.get("conversion", "factor")
    if conv not in CONV:
        raise ValueError(f"conversion: one of {', '.join(CONV)}")
    by = params.get("by")
    need_by = conv in ("per_capita", "rate_from_counts", "base_from_rate")
    if need_by or (conv == "currency" and by):
        column(data, by, "by", numeric=True)
    factor = params.get("factor")
    per = float(params.get("per", 1) or 1)
    if conv == "factor" and factor is None:
        raise ValueError("factor: give the number to multiply by")
    if conv == "currency" and factor is None and not by:
        raise ValueError("currency: give the exchange rate as factor, or a column with the rate per row as by")
    suffix = params.get("suffix")
    replace = bool(params.get("replace", False))
    names = [c if replace else f"{c}{suffix if suffix else '_' + conv}" for c in cols]

    def convert(b):
        bv = numbers(b, by) if by else None
        new = []
        for c, name in zip(cols, names):
            x = numbers(b, c)
            with np.errstate(divide="ignore", invalid="ignore"):
                y = {
                    "factor": lambda: x * float(factor),
                    "thousands_to_units": lambda: x * 1000,
                    "units_to_thousands": lambda: x / 1000,
                    "millions_to_units": lambda: x * 1e6,
                    "percent_to_share": lambda: x / 100,
                    "share_to_percent": lambda: x * 100,
                    "per_capita": lambda: x / bv * per,
                    "rate_from_counts": lambda: x / bv * 100,
                    "base_from_rate": lambda: x / (bv / 100),
                    "currency": lambda: x * (bv if by else float(factor)),
                }[conv]()
            new.append((name, NUMBER, np.where(np.isfinite(y), y, np.nan)))
        return new

    lost = np.zeros(len(cols), dtype=np.int64)
    async for b in data:
        lost += [int(np.sum(~np.isnan(numbers(b, c)) & np.isnan(y))) for c, (_, _, y) in zip(cols, convert(b))]
    log = [[c, name, CONV[conv], float(factor) if factor is not None else None, by or "", params.get("unit_label") or "", int(k)] for c, name, k in zip(cols, names, lost)]
    if hasattr(ctx, "note"):
        ctx.note(columns=len(cols), conversion=conv)
    return {
        "data": rowwise(data, lambda b: with_columns(b, convert(b))),
        "log": result([("column", STRING), ("new_column", STRING), ("conversion", STRING), ("factor", NUMBER), ("by", STRING), ("unit", STRING), ("lost_values", NUMBER)], log),
    }
