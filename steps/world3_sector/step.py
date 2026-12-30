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
"""sim.world3_sector: one sector of World3 as a pipeline step (ADR-0020).

The five sectors of World3 depend on each other in every time step, so they
cannot run one after the other. Each sector step therefore owns the sector's
inputs: its constants (with this step's changes applied) and its lookup
tables. sim.world3_solve integrates the five together. Splitting the model
this way makes a change visible where it belongs: a change to a population
constant changes the population step's fingerprint, not the others.
"""
import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

SECTORS = ("population", "capital", "agriculture", "pollution", "resource")
SCHEMA = Schema([Field("part", STRING), Field("name", STRING), Field("x", NUMBER), Field("value", NUMBER)])


def parts(sector, constants, tables, changes=None):
    """The sector's parts as columns {part, name, x, value}."""
    changes = dict(changes or {})
    consts = [(str(n), float(v)) for n, v, s in zip(constants["name"], constants["value"], constants["sector"]) if s == sector]
    own = {n for n, _ in consts}
    wrong = sorted(set(changes) - own)
    if wrong:
        raise ValueError(f"not constants of the {sector} sector: {wrong} (this sector has: {sorted(own)})")
    cols = {"part": [], "name": [], "x": [], "value": []}
    for n, v in consts:
        cols["part"].append("constant")
        cols["name"].append(n)
        cols["x"].append(float("nan"))
        cols["value"].append(float(changes.get(n, v)))
    for t, s, x, y in zip(tables["table"], tables["sector"], tables["x"], tables["y"]):
        if s == sector:
            cols["part"].append("table")
            cols["name"].append(str(t))
            cols["x"].append(float(x))
            cols["value"].append(float(y))
    return {"part": np.array(cols["part"], dtype=object), "name": np.array(cols["name"], dtype=object),
            "x": np.array(cols["x"], dtype=float), "value": np.array(cols["value"], dtype=float)}


def simulate(params, ctx, inputs=None):
    if not inputs or "constants" not in inputs or "tables" not in inputs:
        raise ValueError("a World3 sector needs the constants and lookup tables as inputs")
    sector = params["sector"]
    cols = parts(sector, inputs["constants"], inputs["tables"], params.get("constants"))
    n_const = int((cols["part"] == "constant").sum())
    n_tab = len({n for p, n in zip(cols["part"], cols["name"]) if p == "table"})
    ctx.note(sector=sector, constants=n_const, lookup_tables=n_tab, changed=sorted((params.get("constants") or {}).keys()))
    return {"sector": Batch(SCHEMA, cols)}
