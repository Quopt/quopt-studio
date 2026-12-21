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
"""Scenario sets (ADR-0011, SPEC-003) in Python: the same expansion as
app/compute/scenario-set.js, for CPython runs and tests
(python/tools/run_scenario_set.py).

expand(set) -> [{"id", "label", "value", "workflow"}], one plain SPEC-002
workflow per task. The seeded generator is the same mulberry32 as in
JavaScript, so a Monte Carlo set gives the same draws in both (bit for bit for
uniform, triangular and choice; "normal" uses log and cos, whose last bit may
differ between JavaScript engines and C libraries).
"""
import copy
import math

SET_KINDS = ("partition", "scenarios", "monte_carlo")
_M = 0xFFFFFFFF


def check(s):
    errors = []
    if not isinstance(s, dict):
        return ["a scenario set must be a JSON object"]
    if s.get("type") != "scenario_set":
        errors.append('"type" must be "scenario_set"')
    if s.get("schema_version") != "0.1":
        errors.append('"schema_version" must be "0.1"')
    steps = (s.get("base") or {}).get("steps")
    if not isinstance(steps, list) or not steps:
        errors.append('"base" must be a workflow with steps')
        steps = []
    kinds = [k for k in SET_KINDS if k in s]
    if len(kinds) != 1:
        errors.append(f"exactly one of {', '.join(SET_KINDS)} is needed (found: {', '.join(kinds) or 'none'})")
    ids = {st.get("id") for st in steps if isinstance(st, dict)}
    if "partition" in s:
        p = s["partition"]
        if p.get("step") not in ids:
            errors.append(f"partition.step {p.get('step')!r} is not a step of the base")
        if not p.get("values"):
            errors.append("partition.values must be a non-empty list")
    if "monte_carlo" in s:
        m = s["monte_carlo"]
        if not isinstance(m.get("seed"), int):
            errors.append("monte_carlo.seed must be a whole number (results must be reproducible)")
        if m.get("step") not in ids:
            errors.append(f"monte_carlo.step {m.get('step')!r} is not a step of the base")
    return errors


def rng(seed):
    """mulberry32, identical to rng() in scenario-set.js."""
    a = seed & _M

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & _M
        t = a
        t = ((t ^ (t >> 15)) * (t | 1)) & _M
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & _M)) & _M
        return ((t ^ (t >> 14)) & _M) / 4294967296

    return nxt


def _draw(d, u):
    kind = d["dist"]
    if kind == "uniform":
        return d["min"] + (d["max"] - d["min"]) * u()
    if kind == "normal":
        u1 = max(u(), 2.220446049250313e-16)
        u2 = u()
        return d["mean"] + d["sd"] * math.sqrt(-2 * math.log(u1)) * math.cos(2 * math.pi * u2)
    if kind == "triangular":
        x = u()
        lo, mo, hi = d["min"], d["mode"], d["max"]
        c = (mo - lo) / (hi - lo) if hi > lo else 0
        return lo + math.sqrt(x * (hi - lo) * (mo - lo)) if x < c else hi - math.sqrt((1 - x) * (hi - lo) * (hi - mo))
    if kind == "choice":
        vals = d["values"]
        return vals[min(len(vals) - 1, math.floor(u() * len(vals)))]
    raise ValueError(f"unknown distribution {kind!r}")


def deep_merge(base, over):
    if not isinstance(base, dict) or not isinstance(over, dict):
        return copy.deepcopy(over)
    out = copy.deepcopy(base)
    for k, v in over.items():
        out[k] = deep_merge(out[k], v) if isinstance(v, dict) and isinstance(out.get(k), dict) else copy.deepcopy(v)
    return out


def _set_path(obj, path, value):
    keys = path.split(".")
    for k in keys[:-1]:
        if not isinstance(obj.get(k), dict):
            obj[k] = {}
        obj = obj[k]
    obj[keys[-1]] = value


def _variant(base, wid, title, step_params):
    wf = copy.deepcopy(base)
    wf["id"] = wid
    wf["title"] = title
    for step in wf["steps"]:
        over = step_params.get(step["id"])
        if over:
            step["params"] = deep_merge(step.get("params") or {}, over)
    return wf


def _slug(v):
    import re

    return re.sub(r"[^A-Za-z0-9_-]+", "_", _js_str(v))[:40]


def _js_str(v):
    """String(v) as JavaScript writes it (2017.0 -> "2017")."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def expand(s):
    errors = check(s)
    if errors:
        raise ValueError("invalid scenario set: " + "; ".join(errors))
    base = s["base"]
    base_id = base.get("id") or s.get("id") or "workflow"
    base_title = base.get("title") or s.get("title") or base_id
    if "partition" in s:
        p = s["partition"]
        where = next(st for st in base["steps"] if st["id"] == p["step"]).get("params", {}).get("where", [])
        out = []
        for v in p["values"]:
            wid = f"{base_id}-{_slug(v)}"
            cond = {"column": p["column"], "op": "==", "value": v}
            out.append({"id": wid, "label": f"{p['column']} = {_js_str(v)}", "value": v,
                        "workflow": _variant(base, wid, f"{base_title} ({p['column']} = {_js_str(v)})",
                                             {p["step"]: {"where": list(where) + [cond]}})})
        return out
    if "scenarios" in s:
        return [{"id": sc["id"], "label": sc.get("title", sc["id"]), "value": sc["id"],
                 "workflow": _variant(base, f"{base_id}-{_slug(sc['id'])}", sc.get("title") or f"{base_title} ({sc['id']})",
                                      {k: v.get("params", {}) for k, v in (sc.get("overrides") or {}).items()})}
                for sc in s["scenarios"]]
    m = s["monte_carlo"]
    u = rng(m["seed"])
    paths = sorted(m["draws"])
    tasks = []
    if m.get("include_base"):
        tasks.append({"id": "base", "label": "base", "value": None, "workflow": _variant(base, f"{base_id}-base", f"{base_title} (base)", {})})
    width = len(str(m["n"]))
    for i in range(m["n"]):
        params, value = {}, {}
        for p in paths:
            v = _draw(m["draws"][p], u)
            value[p] = v
            _set_path(params, p, v)
        tid = f"mc{str(i + 1).zfill(width)}"
        tasks.append({"id": tid, "label": f"#{i + 1}", "value": value,
                      "workflow": _variant(base, f"{base_id}-{tid}", f"{base_title} (draw {i + 1} of {m['n']}, seed {m['seed']})",
                                           {m["step"]: params})})
    return tasks
