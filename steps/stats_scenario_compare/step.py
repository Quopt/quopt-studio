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
"""stats.scenario_compare: run a model once per scenario (a set of changed
constants, capacities or settings) and compare indicators with the base run:
value, difference, ratio, rank and the first time the scenario crosses the
base. Random models are run with the same seeds in every scenario (common
random numbers), so differences are not chance between seeds."""
import math

import numpy as np

from qstudio.table import NUMBER, STRING
from sim_common import keys_and_values, model_step, pick, run, stack
from stats_common import result


def scenarios_of(rows, base):
    order, changes = [], {}
    for i, r in enumerate(rows or []):
        s = str(r.get("scenario") or "").strip()
        if not s:
            raise ValueError(f"scenarios, row {i + 1}: name the scenario")
        if s == base:
            raise ValueError(f"scenarios, row {i + 1}: '{base}' is the unchanged run; give the scenario another name")
        if s not in changes:
            order.append(s)
            changes[s] = []
        if str(r.get("change") or "").strip():
            if r.get("value") is None:
                raise ValueError(f"scenarios, row {i + 1} ({s}): give the new value of {r['change']}")
            changes[s].append((str(r["change"]).strip(), r["value"]))
    if not order:
        raise ValueError("scenarios: add at least one scenario, with what it changes")
    return order, changes


def crossing(t, d):
    """First time at which the difference d (scenario minus base) changes sign
    against its sign at the start; linear interpolation between saved points."""
    s0 = next((np.sign(x) for x in d if x != 0 and not math.isnan(x)), 0)
    if s0 == 0:
        return None
    for i in range(1, len(d)):
        if np.sign(d[i]) == -s0 and np.sign(d[i - 1]) != -s0:
            return float(t[i - 1] + (0 - d[i - 1]) / (d[i] - d[i - 1]) * (t[i] - t[i - 1])) if d[i] != d[i - 1] else float(t[i])
    return None


def combine(params, ctx, inputs=None):
    model = model_step(ctx, "Compare scenarios", params.get("table"))
    base = str(params.get("base") or "base")
    order, changes = scenarios_of(params.get("scenarios"), base)
    reps = int(params.get("replications", 1))
    if not 1 <= reps <= 200:
        raise ValueError("replications must be between 1 and 200")
    random_model = "seed" in model["params"]
    seed0 = int(model["params"].get("seed", 1))
    names = [base] + order
    first = None
    means, below, tname, keys, nums, kv, schema = {}, {}, None, None, None, None, None
    for s in names:
        tabs = []
        for r in range(reps if random_model else 1):
            outs = run(ctx, model, changes.get(s, []), seed0 + r if random_model else None)
            tname, T = pick(outs, model, params.get("table"))
            tabs.append(T)
        if keys is None:
            schema = tabs[0].schema
            keys, nums = keys_and_values(tabs[0], params.get("indicators"))
        k, arr = stack(tabs, keys, nums)
        kv = kv or k
        means[s] = np.nanmean(arr, axis=0)  # rows x indicators
        first = arr if s == base else first
        below[s] = (arr < first).sum(axis=0)  # run for run with the same seed
    timed = "time" in keys
    other = [k for k in keys if k != "time"]
    ti = keys.index("time") if timed else None
    times = np.array([k[ti] for k in kv], dtype=float) if timed else None
    at = params.get("at")
    rows_at = list(range(len(kv)))
    if timed:
        groups = {}
        for i, k in enumerate(kv):
            groups.setdefault(tuple(x for j, x in enumerate(k) if j != ti), []).append(i)
        rows_at = []
        for g in groups.values():
            if at is None:
                rows_at.append(g[-1])
            else:
                hit = [i for i in g if abs(times[i] - float(at)) < 1e-9]
                if not hit:
                    raise ValueError(f"at: the model has no saved time {at}; it saves {times[g[0]]:g} to {times[g[-1]]:g}")
                rows_at.append(hit[0])
    comp = []
    for i in rows_at:
        label = " ".join(str(x) for j, x in enumerate(kv[i]) if j != ti and x is not None)
        for v, name in enumerate(nums):
            b = float(means[base][i, v])
            vals = {s: float(means[s][i, v]) for s in order}
            rank = {s: 1 + sum(1 for o in names if (means[o][i, v] if o != base else b) > vals[s]) for s in order}
            for s in order:
                x = vals[s]
                cross = None
                if timed:
                    g = [j for j in range(len(kv)) if tuple(y for q, y in enumerate(kv[j]) if q != ti) == tuple(y for q, y in enumerate(kv[i]) if q != ti)]
                    cross = crossing(times[g], means[s][g, v] - means[base][g, v])
                comp.append([s, name, label or None, float(times[i]) if timed else None, b, x, x - b,
                             x / b if b else None, (x - b) / abs(b) * 100 if b else None, rank[s], cross, float(below[s][i, v]) if len(tabs) > 1 else None])
    series = []
    if timed and not other:
        for i in range(len(kv)):
            series.append([float(times[i])] + [float(means[s][i, v]) for v in range(len(nums)) for s in names])
    ser_cols = [("time", NUMBER)] + [(f"{n}_{s}", NUMBER) for n in nums for s in names]
    if hasattr(ctx, "note"):
        ctx.note(scenarios=len(order), model=model["step"], table=tname, replications=reps if random_model else 1)
    return {"comparison": result([("scenario", STRING), ("indicator", STRING), ("row", STRING), ("at", NUMBER), ("base", NUMBER), ("value", NUMBER),
                                  ("difference", NUMBER), ("ratio", NUMBER), ("difference_pct", NUMBER), ("rank", NUMBER), ("crosses_base_at", NUMBER), ("runs_lower", NUMBER)], comp),
            "series": result(ser_cols, series)}
