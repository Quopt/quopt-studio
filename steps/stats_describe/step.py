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
"""stats.describe — descriptive statistics per numeric column, optionally per group.

Kind `streaming`, mergeable (ADR-0005). Per column (and group) the state is
count, mean, M2 (sum of squared deviations), min and max. Batches are
combined with the parallel update of Chan, Golub and LeVeque, which is
numerically stable (no naive sum of squares) and associative, so `merge`
gives the same result as one long stream within rounding.

Output `table`, one row per (group,) column:
  [group_by,] column, count, missing, mean, std, min, max, sum
`std` is the sample standard deviation (n - 1); null when count < 2.
"""
import numpy as np

from qstudio.calclog import MAX_PARTS, FirstRows, is_mark
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import coded

_MISSING_KEY = "\x00missing"


def init(params, schema):
    cols = params["columns"] or [c for c in schema.numeric() if c != params.get("group_by")]
    if not cols:
        raise ValueError("no numeric columns to describe")
    for c in cols:
        if c not in schema:
            raise ValueError(f"column '{c}' does not exist. Columns: {schema.names}")
        if schema[c].type != NUMBER:
            raise ValueError(f"column '{c}' is not numeric")
    g = params.get("group_by")
    if g is not None and g not in schema:
        raise ValueError(f"group_by column '{g}' does not exist. Columns: {schema.names}")
    return {"cols": list(cols), "group_by": g, "group_type": schema[g].type if g else None, "groups": {}, "blocks": 0, "marks": {}, "first": {}}


def _empty(k):
    return {"n": np.zeros(k), "total": np.zeros(k), "mean": np.zeros(k), "m2": np.zeros(k), "missing": np.zeros(k),
            "min": np.full(k, np.inf), "max": np.full(k, -np.inf)}


def _block_stats(X):
    valid = ~np.isnan(X)
    n = valid.sum(axis=0).astype(float)
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = np.where(n > 0, np.nansum(X, axis=0) / np.where(n > 0, n, 1), 0.0)
        m2 = np.nansum((X - mean) ** 2, axis=0)
    return {"n": n, "total": np.nansum(X, axis=0), "mean": mean, "m2": m2, "missing": (~valid).sum(axis=0).astype(float),
            "min": np.fmin.reduce(X, axis=0, initial=np.inf), "max": np.fmax.reduce(X, axis=0, initial=-np.inf)}


def _combine(a, b):
    n = a["n"] + b["n"]
    delta = b["mean"] - a["mean"]
    with np.errstate(invalid="ignore", divide="ignore"):
        w = np.where(n > 0, b["n"] / np.where(n > 0, n, 1), 0.0)
        mean = a["mean"] + delta * w
        m2 = a["m2"] + b["m2"] + delta**2 * a["n"] * w
    return {"n": n, "total": a["total"] + b["total"], "mean": mean, "m2": m2, "missing": a["missing"] + b["missing"],
            "min": np.minimum(a["min"], b["min"]), "max": np.maximum(a["max"], b["max"])}


def _keys(a, t):
    if t == STRING:
        return np.array([_MISSING_KEY if v is None else v for v in a], dtype=object)
    return np.where(np.isnan(a), np.inf, a)  # inf stands for the missing group


def update(state, batch):
    if batch.num_rows == 0:
        return state
    X = np.column_stack([batch[c] for c in state["cols"]]).astype(float, copy=False)
    groups = state["groups"]
    k = len(state["cols"])
    state["blocks"] += 1
    if state["group_by"] is None:
        groups[None] = _combine(groups.get(None) or _empty(k), _block_stats(X))
        _write_down(state, None, X)
        return state
    keys = _keys(batch[state["group_by"]], state["group_type"])
    if state["group_type"] == STRING:  # sorting only the different texts
        different, code = coded(keys)
        uniq = np.array(sorted(different), dtype=object)
        place = {v: i for i, v in enumerate(uniq)}
        inv = np.array([place[v] for v in different], dtype=np.intp)[code]
    else:
        uniq, inv = np.unique(keys, return_inverse=True)
    order = np.argsort(inv, kind="stable")
    bounds = np.cumsum(np.bincount(inv, minlength=len(uniq)))[:-1]
    for key, rows in zip(uniq.tolist(), np.split(order, bounds)):
        groups[key] = _combine(groups.get(key) or _empty(k), _block_stats(X[rows]))
        _write_down(state, key, X[rows])
    return state


def _write_down(state, key, X):
    """For the calculation log: the first rows of a group, and its totals after a few blocks."""
    if key not in state["first"]:
        if len(state["first"]) >= 4 * MAX_PARTS:
            return
        state["first"][key] = [FirstRows(["x"]) for _ in state["cols"][:MAX_PARTS]]
    for j, f in enumerate(state["first"][key]):
        x = X[:, j]
        f.add(x[~np.isnan(x)])
    if is_mark(state["blocks"]):
        state["marks"].setdefault(key, []).append((state["blocks"], state["groups"][key]))


def merge(a, b):
    k = len(a["cols"])
    groups = dict(a["groups"])
    for key, s in b["groups"].items():
        groups[key] = _combine(groups.get(key) or _empty(k), s)
    first = dict(a["first"])
    for key, f in b["first"].items():
        first[key] = [p.merge(q) for p, q in zip(first[key], f)] if key in first else f
    return {**a, "groups": groups, "first": first, "marks": {}, "blocks": a["blocks"] + b["blocks"]}


def _sort_key(key):
    missing = key is None or key == _MISSING_KEY or key == np.inf
    return (missing, "" if missing else key)


def finalize(state):
    g, t = state["group_by"], state["group_type"]
    fields = ([Field(g, t)] if g else []) + [Field("column", STRING)] + [
        Field(n, NUMBER) for n in ("count", "missing", "mean", "std", "min", "max", "sum")]
    rows = []
    for key in sorted(state["groups"], key=_sort_key):
        s = state["groups"][key]
        label = None if key in (_MISSING_KEY, np.inf) else key
        for j, c in enumerate(state["cols"]):
            n = s["n"][j]
            mean = s["mean"][j] if n > 0 else None
            std = float(np.sqrt(s["m2"][j] / (n - 1))) if n > 1 else None
            rows.append(([label] if g else []) + [c, n, s["missing"][j], mean, std,
                         s["min"][j] if n > 0 else None, s["max"][j] if n > 0 else None,
                         mean * n if n > 0 else 0.0])
    return {"table": Batch.from_rows(Schema(fields), rows)}


def explain(state):
    """The calculation log: per row of the result the totals behind the mean and the standard deviation."""
    parts, cols = [], state["cols"]
    keys = sorted(state["groups"], key=_sort_key)
    for key in keys:
        s = state["groups"][key]
        name = "" if key is None else f"{state['group_by']} = {'(missing)' if key in (_MISSING_KEY, np.inf) else key}: "
        for j, c in enumerate(cols):
            if len(parts) >= MAX_PARTS:
                break
            part = {"name": f"{name}{c}", "at": {"output": "table", "row": len(parts)}, "column": c,
                    "values": {"n": s["n"][j], "missing": s["missing"][j], "total": s["total"][j], "S": s["m2"][j]}}
            if key in state["first"] and j < len(state["first"][key]):
                part["rows"] = state["first"][key][j].log()
            if state["blocks"] > 1:
                part["blocks"] = [{"block": b, "n": g["n"][j], "mean": g["mean"][j], "S": g["m2"][j]} for b, g in state["marks"].get(key, [])]
            parts.append(part)
    return {"blocks": state["blocks"], "parts": parts, "more_parts": len(keys) * len(cols) - len(parts)}
