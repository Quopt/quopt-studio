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
"""harm.reference_period — a visible reference-period correction (ADR-0036).

- rebase: an index on another base: value / mean(value in the base period)
  × 100 (the base may be one period or a range, such as 2015 or 2015-01 to
  2015-12), per group. Published indices rebased this way agree with the
  office's own rebased series up to the rounding of the published index.
- average_adjacent: a figure on a moment (1 January) to a period average:
  the mean of this moment and the next (population on 1 January t and t+1
  gives the average population of year t), per group.
- shift: relabel the period by a number of periods (a figure for the end of
  year t used as the start of year t+1).
"""
import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, group_index, numbers, result, table, with_columns
from ts_common import label_of, parse_time, times


def base_text(kind, o0, o1):
    """The base period in words: 2013, or 2010–2012 for a range."""
    a, b = (f"{o:.15g}" if kind == "number" else label_of(kind, o) for o in (o0, o1))
    return a if a == b else f"{a}–{b}"


def combine(params, ctx, inputs=None):
    T = table(inputs, "Change reference period")
    tc = column(T, params.get("time"), "time")
    vc = column(T, params.get("value"), "value", numeric=True)
    mode = params.get("mode", "rebase")
    groups = list(params.get("group_by") or [])
    kind, ords = times(T[tc].tolist())
    y = numbers(T, vc)
    gi = group_index(T, groups)
    new = np.full(T.num_rows, np.nan)
    log = []
    name = params.get("new_column") or f"{vc}_{mode}"
    if mode == "rebase":
        b0, b1 = params.get("base_from"), params.get("base_to") or params.get("base_from")
        if b0 is None:
            raise ValueError("base_from: the base period, such as 2015 or 2015-01")
        k0, o0 = parse_time(b0)
        k1, o1 = parse_time(b1)
        if k0 != kind or k1 != kind:
            raise ValueError(f"base_from and base_to must be {kind}s like the time column")
        level = float(params.get("level", 100))
        for key, idx in gi.items():
            sel = [i for i in idx if o0 <= ords[i] <= o1 and not np.isnan(y[i])]
            want = int(o1 - o0 + 1) if kind != "number" else len(sel)
            if not sel:
                raise ValueError(f"group {', '.join(map(str, key)) or 'all'}: no values in the base period")
            base = float(np.mean(y[sel]))
            new[idx] = y[idx] / base * level
            log.append([", ".join(map(str, key)) or "all", f"base {base_text(kind, o0, o1)} = {level:g}", base, len(sel), "" if len(sel) == want else f"base has {len(sel)} of {want} periods"])
    elif mode == "average_adjacent":
        for key, idx in gi.items():
            look = {int(ords[i]): y[i] for i in idx}
            for i in idx:
                nxt = look.get(int(ords[i]) + 1)
                if nxt is not None and not np.isnan(nxt):
                    new[i] = (y[i] + nxt) / 2
            log.append([", ".join(map(str, key)) or "all", "mean of this moment and the next", None, int(np.sum(~np.isnan(new[idx]))), "the last period has no next value"])
    elif mode == "shift":
        by = int(params.get("periods", 1))
        lab = [label_of(kind, o + by) for o in ords]
        out = with_columns(T, [(params.get("new_column") or f"{tc}_shifted", STRING, lab)])
        return {"data": out, "log": result([("group", STRING), ("change", STRING), ("base_value", NUMBER), ("periods", NUMBER), ("note", STRING)], [["all", f"periods moved by {by}", None, T.num_rows, ""]])}
    else:
        raise ValueError("mode: rebase, average_adjacent or shift")
    if hasattr(ctx, "note"):
        ctx.note(mode=mode, groups=len(gi))
    return {
        "data": with_columns(T, [(name, NUMBER, new)]),
        "log": result([("group", STRING), ("change", STRING), ("base_value", NUMBER), ("periods", NUMBER), ("note", STRING)], log),
    }
