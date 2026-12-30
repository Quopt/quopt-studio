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
"""Shared by the A18 simulation steps (Monte Carlo, replications, scenario
comparison): find the model step a step reads, change its constants or
settings, and summarise many runs of it.

A step reads a model through its input `model`, connected to any output of
an earlier simulation step; the pipeline lets it run that step again
(ctx.rerun) with changed params or input tables.
"""
import math
import numpy as np

from qstudio.table import NUMBER, STRING, Batch
from stats_common import result

DEFAULT_TABLE = {"sim.system_dynamics": "data", "sim.discrete_event": "summary", "sim.agent_based": "data", "sim.supply_chain": "data", "sim.world3_solve": "all", "sim.world3": "all", "sim.cases_and_checks": "summary"}


def model_step(ctx, what, table=None):
    """table: the output the step will read. When that is the usual one, a model that can leave its other
    tables out (setting details) does so in the runs of this step."""
    refs = getattr(ctx, "refs", None) or {}
    ref = refs.get("model")
    if not ref:
        raise ValueError(f"{what}: connect its input 'model' to an output of a simulation step (System dynamics or Discrete events)")
    sid = ref.split(".")[0]
    m = ctx.model_of(sid)
    m["step"] = sid
    if m["params"].get("details") is True and (not table or table == DEFAULT_TABLE.get(m["module"])):
        m["params"] = {**m["params"], "details": False}
    return m


def change(model, name, value):
    """The params and input tables of `model` with one thing changed. `name` is,
    in this order: a constant (a row of the constants table), a resource (its
    capacity), a process of the sources table (its time between arrivals), or a
    setting of the step (stop, dt, seed, ...)."""
    for tname, key, col in (("constants", "name", "value"), ("resources", "name", "capacity"), ("sources", "process", "interarrival")):
        T = model["inputs"].get(tname)
        if T is None or key not in T.schema.names:
            continue
        keys = [str(k) for k in T[key].tolist()]
        low = [k.lower() for k in keys]
        if str(name).lower() in low:
            i = low.index(str(name).lower())
            cols = {n: T[n].copy() for n in T.schema.names}
            if T.schema[col].type == NUMBER:
                cols[col][i] = float(value)
            else:
                v = value if isinstance(value, str) else f"exp({float(value):g})"
                cols[col] = np.array([v if j == i else x for j, x in enumerate(cols[col].tolist())], dtype=object)
            model["inputs"] = {**model["inputs"], tname: Batch(T.schema, cols)}
            return model
    # World3 (sim.world3_solve): constants travel as rows part = constant of the sector tables.
    for tname, T in model["inputs"].items():
        if T is None or not {"part", "name", "value"} <= set(T.schema.names):
            continue
        hit = [i for i, (p, n) in enumerate(zip(T["part"].tolist(), T["name"].tolist())) if p == "constant" and str(n).lower() == str(name).lower()]
        if hit:
            cols = {n: T[n].copy() for n in T.schema.names}
            cols["value"][hit[0]] = float(value)
            model["inputs"] = {**model["inputs"], tname: Batch(T.schema, cols)}
            return model
    if name in model["params"]:
        model["params"] = {**model["params"], name: value}
        return model
    raise ValueError(f"'{name}' is no constant, resource, arrival process or setting of step '{model['step']}'. {known(model)}")


def known(model):
    out = []
    for tname, T in model["inputs"].items():
        if T is not None and {"part", "name", "value"} <= set(T.schema.names):
            out.append(f"{tname}: {', '.join(str(n) for p, n in zip(T['part'].tolist(), T['name'].tolist()) if p == 'constant')[:300]}")
    for tname, key in (("constants", "name"), ("resources", "name"), ("sources", "process")):
        T = model["inputs"].get(tname)
        if T is not None and key in T.schema.names:
            out.append(f"{tname}: {', '.join(str(k) for k in T[key].tolist()[:12])}")
    return "Known: " + "; ".join(out + [f"settings: {', '.join(sorted(model['params']))}"])


def base_value(model, name):
    T = model["inputs"].get("constants")
    if T is not None and "name" in T.schema.names:
        low = [str(k).lower() for k in T["name"].tolist()]
        if str(name).lower() in low:
            return float(T["value"][low.index(str(name).lower())])
    for T in model["inputs"].values():  # World3 sector tables
        if T is not None and {"part", "name", "value"} <= set(T.schema.names):
            for p, n, v in zip(T["part"].tolist(), T["name"].tolist(), T["value"].tolist()):
                if p == "constant" and str(n).lower() == str(name).lower():
                    return float(v)
    v = model["params"].get(name)
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def run(ctx, model, changes, seed=None):
    m = {**model, "params": dict(model["params"]), "inputs": dict(model["inputs"])}
    for name, value in changes:
        m = change(m, name, value)
    if seed is not None:
        m["params"]["seed"] = int(seed)
    return ctx.rerun(m["step"], m["params"], m["inputs"])


def pick(outs, model, table):
    name = table or DEFAULT_TABLE.get(model["module"]) or next(iter(outs))
    if name not in outs:
        raise ValueError(f"the model step has no output '{name}'. Outputs: {', '.join(outs)}")
    return name, outs[name]


def keys_and_values(T, outputs):
    """Key columns (time and text columns) and the number columns to summarise."""
    keys = [n for n in T.schema.names if n == "time" or T.schema[n].type == STRING]
    nums = [n for n in T.schema.names if n not in keys and T.schema[n].type == NUMBER]
    if outputs:
        for o in outputs:
            if o not in nums:
                raise ValueError(f"outputs: '{o}' is no number column of the model's result. Columns: {', '.join(nums)}")
        nums = list(outputs)
    if not nums:
        raise ValueError("the model's result has no number columns to summarise")
    return keys, nums


def stack(tables, keys, nums):
    """runs x rows x variables, after checking every run has the same rows."""
    first = tables[0]
    kv = list(zip(*[first[k].tolist() for k in keys])) if keys else [()] * first.num_rows
    arr = np.full((len(tables), first.num_rows, len(nums)), np.nan)
    for r, T in enumerate(tables):
        n = min(T.num_rows, first.num_rows)  # a run that stopped early leaves NaN
        for j, v in enumerate(nums):
            arr[r, :n, j] = np.asarray(T[v], dtype=float)[:n]
    return kv, arr


def t_quantile(p, df):
    """Student t quantile (SciPy, loaded only when a step summarises runs)."""
    if df <= 0:
        return math.nan
    from scipy.stats import t

    return float(t.ppf(p, df))


PCT = (5, 25, 50, 75, 95)


def summary(kv, keys, nums, arr, confidence, schema):
    """Long table: keys, variable, runs, mean, sd, ci_low, ci_high, p5..p95."""
    rows = []
    for i, k in enumerate(kv):
        for j, v in enumerate(nums):
            x = arr[:, i, j]
            x = x[~np.isnan(x)]
            n = len(x)
            if n == 0:
                rows.append([*k, v, 0] + [None] * (4 + len(PCT)))
                continue
            mean = float(x.mean())
            sd = float(x.std(ddof=1)) if n > 1 else math.nan
            h = t_quantile(0.5 + confidence / 2, n - 1) * sd / math.sqrt(n) if n > 1 else math.nan
            rows.append([*k, v, n, mean, sd, mean - h, mean + h, *[float(np.percentile(x, p)) for p in PCT]])
    cols = [(k, NUMBER if schema[k].type == NUMBER else STRING) for k in keys]
    cols += [("variable", STRING), ("runs", NUMBER), ("mean", NUMBER), ("sd", NUMBER), ("ci_low", NUMBER), ("ci_high", NUMBER)]
    cols += [(f"p{p}", NUMBER) for p in PCT]
    return result(cols, rows)


def bands(kv, keys, nums, arr, schema):
    """Wide table for a chart: keys, then per variable its p5, p50, p95 and mean."""
    rows = []
    for i, k in enumerate(kv):
        r = list(k)
        for j in range(len(nums)):
            x = arr[:, i, j]
            x = x[~np.isnan(x)]
            r += [float(np.percentile(x, 5)), float(np.percentile(x, 50)), float(np.percentile(x, 95)), float(x.mean())] if len(x) else [None] * 4
        rows.append(r)
    cols = [(k, NUMBER if schema[k].type == NUMBER else STRING) for k in keys]
    for v in nums:
        cols += [(f"{v}_p5", NUMBER), (f"{v}_p50", NUMBER), (f"{v}_p95", NUMBER), (f"{v}_mean", NUMBER)]
    return result(cols, rows)
