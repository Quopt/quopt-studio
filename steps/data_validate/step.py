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
"""data.validate — rules per column, an issues table, and stop on failure.

Kind `blocks`. The table passes through unchanged. Rules: not_empty,
range ("0-120", "-5-5", "18-" or "-65"; the bounds are included), unique,
in_list ("a, b, c"), pattern (a regular expression the whole value must
match) and number (the text reads as a number). An empty value only breaks
not_empty (and number). With on_failure stop the step fails with the first
broken rule, so the pipeline shows a red ! with that sentence.
"""
import re

import numpy as np

from block_common import ROW, carried, fields, group_keys, new_segments
from qstudio.rows import Chain
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, result, table

RULES = ("not_empty", "range", "unique", "in_list", "pattern", "number")
NUM = re.compile(r"^\s*-?\d+([.,]\d+)?\s*$")


def _range(v):
    m = re.fullmatch(r"\s*(-?\d+(?:[.,]\d+)?)?\s*-\s*(-?\d+(?:[.,]\d+)?)?\s*", str(v or ""))
    if not m or (m.group(1) is None and m.group(2) is None):
        raise ValueError(f"rules: a range is written as min-max, like 0-120 (got {v!r})")
    f = lambda s: None if s is None else float(s.replace(",", "."))
    return f(m.group(1)), f(m.group(2))


ISSUES = [("rule", NUMBER), ("check", STRING), ("column", STRING), ("row", NUMBER), ("value", STRING), ("problem", STRING)]


def _checker(k, r, data):
    """The test of one rule: a function that gives [(place in the block, value, problem)]; None for unique, which needs all rows."""
    column(data, r.get("column"), f"rule {k}: column")
    rule = r.get("rule")
    if rule not in RULES:
        raise ValueError(f"rule {k}: rule must be one of {', '.join(RULES)}")
    if rule == "not_empty":
        return lambda vals: [(i, v, "is empty") for i, v in enumerate(vals) if is_missing(v)]
    if rule == "number":
        return lambda vals: [(i, v, "is not a number") for i, v in enumerate(vals) if is_missing(v) or (isinstance(v, str) and not NUM.match(v))]
    if rule == "range":
        lo, hi = _range(r.get("value"))
        outside = f"is outside {label(lo) if lo is not None else ''}-{label(hi) if hi is not None else ''}"

        def in_range(vals):
            bad = []
            for i, v in enumerate(vals):
                if is_missing(v):
                    continue
                try:
                    x = float(str(v).replace(",", ".")) if isinstance(v, str) else float(v)
                except ValueError:
                    bad.append((i, v, "is not a number"))
                    continue
                if (lo is not None and x < lo) or (hi is not None and x > hi):
                    bad.append((i, v, outside))
            return bad

        return in_range
    if rule == "in_list":
        allowed = {s.strip() for s in str(r.get("value") or "").split(",") if s.strip()}
        if not allowed:
            raise ValueError(f"rule {k}: in_list needs the allowed values, separated by commas")
        return lambda vals: [(i, v, "is not in the list") for i, v in enumerate(vals) if not is_missing(v) and label(v) not in allowed]
    if rule == "pattern":
        try:
            pat = re.compile(str(r.get("value") or ""))
        except re.error as e:
            raise ValueError(f"rule {k}: not a valid pattern ({e})") from None
        return lambda vals: [(i, v, "does not match the pattern") for i, v in enumerate(vals) if not is_missing(v) and not pat.fullmatch(label(v))]
    return None


def _doubles(store, sorter):
    """Of rows sorted by value and row number: every row whose value came before, with the first row that has it."""
    found = store.sorter(fields((ROW, NUMBER), ("value", STRING), ("problem", STRING)), [ROW])
    last, state = None, {}
    for b in sorter.blocks():
        new = new_segments([b["value"]], b.num_rows, last)
        last = [b["value"][-1]]
        first = carried(b[ROW], new, state)
        again = ~new
        found.add(Batch(found.schema, {ROW: b[ROW][again], "value": np.array([label(v) for v in b["value"][again].tolist()], dtype=object),
                                       "problem": np.array([f"also in row {int(i) + 1}" for i in first[again]], dtype=object)}))
    return found


async def run(params, ctx, inputs):
    data = table(inputs, "data.validate")
    rules = list(params.get("rules") or [])
    if not rules:
        raise ValueError("rules: add at least one rule")
    checks = [_checker(k, r, data) for k, r in enumerate(rules, 1)]
    schema = Schema([Field(n, t) for n, t in ISSUES])
    names = [f"{r['column']} {r['rule']}" + (f" {r.get('value')}" if r.get("value") not in (None, "") else "") for r in rules]
    found = [ctx.store.keep(schema) for _ in rules]
    seen = {k: ctx.store.sorter(fields(("value", data.schema[rules[k]["column"]].type), (ROW, NUMBER)), ["value", ROW]) for k, f in enumerate(checks) if f is None}

    def issues(k, rows, values, problems):
        n = len(rows)
        found[k].add(Batch(schema, {"rule": np.full(n, k + 1.0), "check": np.full(n, names[k], dtype=object), "column": np.full(n, rules[k]["column"], dtype=object),
                                    "row": np.asarray(rows, dtype=float), "value": np.array(values, dtype=object), "problem": np.array(problems, dtype=object)}))

    at = 0
    async for b in data:
        for k, (r, check) in enumerate(zip(rules, checks)):
            if check is None:
                v, = group_keys(b, [r["column"]])
                there = np.flatnonzero(~np.isnan(v) if v.dtype != object else np.not_equal(v, None).astype(bool))
                seen[k].add(Batch(seen[k].schema, {"value": v[there], ROW: there + float(at)}))
                continue
            vals = b[r["column"]].tolist()
            bad = check(vals)
            if bad:
                issues(k, [at + i + 1 for i, _, _ in bad], [None if is_missing(v) else label(v) for _, v, _ in bad], [why for _, _, why in bad])
        at += b.num_rows
    for k, sorter in seen.items():
        for b in _doubles(ctx.store, sorter).blocks():
            issues(k, b[ROW] + 1, b["value"], b["problem"])
    if params.get("on_failure", "warn") == "stop":
        for k, f in enumerate(found):
            if f.num_rows:
                b = next(iter(f))
                raise ValueError(f"rule {k + 1} ({names[k]}) is broken in {f.num_rows} row(s); first: row {int(b['row'][0])}, value {b['value'][0] if b['value'][0] is not None else 'empty'} {b['problem'][0]}")
    summary = [[k + 1, names[k], float(at), float(f.num_rows)] for k, f in enumerate(found)]
    return {"data": data, "issues": Chain(schema, found),
            "summary": result([("rule", NUMBER), ("check", STRING), ("rows_checked", NUMBER), ("rows_broken", NUMBER)], summary)}
