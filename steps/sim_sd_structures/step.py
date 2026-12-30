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
"""sim.sd_structures: add a tested building block to a stock-and-flow
model's equations table, written out as plain stocks and flows so it can be
read and changed (Sterman 2000 ch. 11; Hines' molecules)."""
import re

from qstudio.table import STRING
from stats_common import is_missing, label, result, rows_of

STRUCTURES = ("material_delay", "information_delay", "trend", "aging_chain", "goal_seeking", "s_shaped_growth")
COLS = ["name", "kind", "equation", "inflows", "outflows", "table", "group", "units", "doc"]
NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def block(structure, x, T, n, p, init):
    """Rows [name, kind, equation, inflows, outflows, doc] of one structure."""
    R = []
    if structure == "material_delay":
        R.append([f"{p}_in", "flow", x, "", "", f"What enters the delay: {x}"])
        for i in range(1, n + 1):
            inflow = f"{p}_in" if i == 1 else f"{p}_out{i - 1}"
            R.append([f"{p}_stage{i}", "stock", init or f"({x}) * ({T}) / {n}", inflow, f"{p}_out{i}" if i < n else p, f"Stage {i} of {n} of the delay"])
            R.append([f"{p}_out{i}" if i < n else p, "flow", f"{p}_stage{i} / (({T}) / {n})", "", "", "What leaves the delay" if i == n else f"From stage {i} to stage {i + 1}"])
    elif structure == "information_delay":
        for i in range(1, n + 1):
            prev = x if i == 1 else f"{p}_stage{i - 1}"
            stock = p if i == n else f"{p}_stage{i}"
            R.append([stock, "stock", init or f"{x}", f"{p}_adjust{i}", "", "The perceived value" if i == n else f"Stage {i} of {n} of the smoothing"])
            R.append([f"{p}_adjust{i}", "flow", f"({prev} - {stock}) / (({T}) / {n})", "", "", f"Adjusts stage {i} towards {'the input' if i == 1 else f'stage {i - 1}'}"])
    elif structure == "trend":
        R.append([f"{p}_average", "stock", init or f"{x}", f"{p}_change", "", f"The average of {x} over the averaging time"])
        R.append([f"{p}_change", "flow", f"({x} - {p}_average) / ({T})", "", "", "Moves the average towards the input"])
        R.append([p, "aux", f"({x} - {p}_average) / ({p}_average * ({T}))", "", "", f"Fractional growth rate of {x} per time unit (TREND)"])
    elif structure == "aging_chain":
        R.append([f"{p}_entry", "flow", x, "", "", f"Who enters the chain: {x}"])
        for i in range(1, n + 1):
            inflow = f"{p}_entry" if i == 1 else f"{p}_mature{i - 1}"
            R.append([f"{p}_{i}", "stock", init or "0", inflow, f"{p}_mature{i}", f"Cohort {i} of {n}"])
            R.append([f"{p}_mature{i}", "flow", f"{p}_{i} / (({T}) / {n})", "", "", "Leaves the chain" if i == n else f"Moves on to cohort {i + 1}"])
        R.append([p, "aux", " + ".join(f"{p}_{i}" for i in range(1, n + 1)), "", "", "Everyone in the chain"])
    elif structure == "goal_seeking":
        R.append([p, "stock", init or "0", f"{p}_adjustment", "", "The state that moves towards its goal"])
        R.append([f"{p}_gap", "aux", f"({x}) - {p}", "", "", "How far the state is from the goal"])
        R.append([f"{p}_adjustment", "flow", f"{p}_gap / ({T})", "", "", "Closes the gap over the adjustment time"])
    elif structure == "s_shaped_growth":
        R.append([p, "stock", init or "1", f"{p}_growth", "", "Grows fast at first, then levels off at the capacity"])
        R.append([f"{p}_growth", "flow", f"{p} / ({T}) * (1 - {p} / ({x}))", "", "", "Logistic growth: fraction 1/T per time unit, slowing as the capacity is reached"])
    return R


def combine(params, ctx, inputs=None):
    E = (inputs or {}).get("equations")
    if E is None:
        raise ValueError("Add delay or standard structure needs the equations table of a stock-and-flow model (input 'equations')")
    for c in ("name", "kind", "equation"):
        if c not in E.schema.names:
            raise ValueError(f"the equations table has no column '{c}': connect a System dynamics equations table")
    structure = params.get("structure") or "material_delay"
    if structure not in STRUCTURES:
        raise ValueError(f"structure must be one of {', '.join(STRUCTURES)}")
    x = str(params.get("input") or "").strip()
    if not x:
        raise ValueError({"goal_seeking": "input: give the goal (a variable, a constant or a number)", "s_shaped_growth": "input: give the capacity (a variable, a constant or a number)"}
                         .get(structure, "input: name the variable that goes into the structure"))
    T = str(params.get("time") if params.get("time") is not None else "").strip()
    if not T:
        raise ValueError("time: give the delay, averaging or adjustment time (a number or a constant's name)")
    n = int(params.get("order", 3)) if structure in ("material_delay", "information_delay", "aging_chain") else 1
    if not 1 <= n <= 10:
        raise ValueError("order must be between 1 and 10")
    p = str(params.get("name") or "").strip() or f"{re.sub(r'[^A-Za-z0-9_]', '_', x)}_{ {'material_delay': 'delayed', 'information_delay': 'perceived', 'trend': 'trend', 'aging_chain': 'chain', 'goal_seeking': 'state', 's_shaped_growth': 'level'}[structure]}"
    if not NAME.match(p):
        raise ValueError(f"name: '{p}' must start with a letter and hold only letters, digits and _")
    rows = rows_of(E)
    cols = list(E.schema.names)
    have = {str(r[cols.index("name")]).strip().lower() for r in rows}
    new = block(structure, x, T, n, p, str(params.get("initial") or "").strip())
    clash = [r[0] for r in new if r[0].lower() in have]
    if clash:
        raise ValueError(f"the model already has {', '.join(clash)}; give the structure another name")
    group = str(params.get("group") or "").strip() or structure.replace("_", " ").capitalize()
    out_cols = cols + [c for c in COLS if c not in cols]
    # Every column as text: an empty column of the source may have come in as numbers.
    out = [[None if is_missing(v) else (v if isinstance(v, str) else label(v)) for v in r] + [None] * (len(out_cols) - len(cols)) for r in rows]
    for name, kind, eq, inf, outf, doc in new:
        d = {"name": name, "kind": kind, "equation": eq, "inflows": inf, "outflows": outf, "table": "", "group": group, "units": "", "doc": doc}
        out.append([d.get(c) for c in out_cols])
    if hasattr(ctx, "note"):
        ctx.note(structure=structure, added=len(new), output=p)
    return {"equations": result([(c, STRING) for c in out_cols], out),
            "added": result([("name", STRING), ("kind", STRING), ("equation", STRING), ("inflows", STRING), ("outflows", STRING), ("doc", STRING)], new)}
