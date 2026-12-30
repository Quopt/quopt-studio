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
"""sim.world3_solve: integrates the five World3 sectors together (ADR-0020).

The sector steps (sim.world3_sector) pass on each sector's constants and
lookup tables; this step joins them and runs the same engine as sim.world3
1.0.0 (world3_model.Run), with the same checkpoints. The numbers are the same
as sim.world3's for the same constants (python/tests/test_world3_model.py).
"""
import time as _time

from world3_model import (CHECKPOINT_SLOTS, SECTOR_VARIABLES, SECTORS, VARIABLES, Run, _checkpoint_key, _Table,
                          checkpoint_store)

from qstudio.table import NUMBER, Batch, Field, Schema


def join_parts(inputs):
    """{constant: value}, {TABLE: lookup} from the five sector part tables."""
    missing = [s for s in SECTORS if s not in inputs]
    if missing:
        raise ValueError(f"World3 needs all five sectors; missing: {missing}")
    consts, pts = {}, {}
    for s in SECTORS:
        b = inputs[s]
        for part, name, x, v in zip(b["part"], b["name"], b["x"], b["value"]):
            if part == "constant":
                if name in consts:
                    raise ValueError(f"constant {name!r} comes from two sectors")
                consts[str(name)] = float(v)
            else:
                xs, ys = pts.setdefault(str(name).upper(), ([], []))
                xs.append(float(x))
                ys.append(float(v))
    return consts, {k: _Table(*v) for k, v in pts.items()}


def simulate(params, ctx, inputs=None):
    t0 = _time.perf_counter()
    consts, tables = join_parts(inputs or {})
    p = {k: float(params[k]) for k in ("year_min", "year_max", "dt", "pyear", "iphst")}
    if not p["year_min"] < p["year_max"]:
        raise ValueError("year_max must be after year_min")
    run = Run(consts, tables, **p)
    store = checkpoint_store()
    k_snap = int((p["pyear"] - p["year_min"]) / p["dt"] + 1e-9)
    key = _checkpoint_key(p, consts, tables) if store.enabled and 0 < k_snap < run.n - 1 else None
    info = {"checkpoint": "off" if not store.enabled else "none"}
    if key and key in store.slots:
        run.restore(store.slots[key])
        info.update(checkpoint="hit", resumed_from=float(run.time[k_snap]))
    progress = lambda k, n: ctx.report(steps_done=k, steps_total=n - 1)  # noqa: E731
    if key and key not in store.slots:
        run.run(until=k_snap, progress=progress, every=50)
        store.slots[key] = run.snapshot()
        while len(store.slots) > CHECKPOINT_SLOTS:
            store.slots.pop(next(iter(store.slots)))
        info["checkpoint"] = "stored"
    run.run(progress=progress, every=50)
    info["steps_computed"] = run.n - 1 - (k_snap if info["checkpoint"] == "hit" else 0)
    info["seconds"] = round(_time.perf_counter() - t0, 4)
    ctx.note(**info)
    out = {}
    for sector in SECTORS + ("all",):
        names = VARIABLES if sector == "all" else SECTOR_VARIABLES[sector]
        cols = {"time": run.time.copy(), **{v: run.values[v].copy() for v in names}}
        out[sector] = Batch(Schema([Field(n, NUMBER) for n in ["time"] + names]), cols)
    return out
