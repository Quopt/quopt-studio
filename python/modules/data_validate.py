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

Kind `combine`. The table passes through unchanged. Rules: not_empty,
range ("0-120", "-5-5", "18-" or "-65"; the bounds are included), unique,
in_list ("a, b, c"), pattern (a regular expression the whole value must
match) and number (the text reads as a number). An empty value only breaks
not_empty (and number). With on_failure stop the step fails with the first
broken rule, so the pipeline shows a red ! with that sentence.
"""
import re

import numpy as np

from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, label, result, table

RULES = ("not_empty", "range", "unique", "in_list", "pattern", "number")
NUM = re.compile(r"^\s*-?\d+([.,]\d+)?\s*$")


def _range(v):
    m = re.fullmatch(r"\s*(-?\d+(?:[.,]\d+)?)?\s*-\s*(-?\d+(?:[.,]\d+)?)?\s*", str(v or ""))
    if not m or (m.group(1) is None and m.group(2) is None):
        raise ValueError(f"rules: a range is written as min-max, like 0-120 (got {v!r})")
    f = lambda s: None if s is None else float(s.replace(",", "."))
    return f(m.group(1)), f(m.group(2))


def combine(params, ctx, inputs=None):
    T = table(inputs, "data.validate")
    rules = list(params.get("rules") or [])
    if not rules:
        raise ValueError("rules: add at least one rule")
    issues, summary = [], []
    for k, r in enumerate(rules, 1):
        c = column(T, r.get("column"), f"rule {k}: column")
        rule = r.get("rule")
        if rule not in RULES:
            raise ValueError(f"rule {k}: rule must be one of {', '.join(RULES)}")
        vals = T[c].tolist()
        bad = []
        if rule == "not_empty":
            bad = [(i, v, "is empty") for i, v in enumerate(vals) if is_missing(v)]
        elif rule == "number":
            bad = [(i, v, "is not a number") for i, v in enumerate(vals) if is_missing(v) or (isinstance(v, str) and not NUM.match(v))]
        elif rule == "range":
            lo, hi = _range(r.get("value"))
            for i, v in enumerate(vals):
                if is_missing(v):
                    continue
                try:
                    x = float(str(v).replace(",", ".")) if isinstance(v, str) else float(v)
                except ValueError:
                    bad.append((i, v, "is not a number"))
                    continue
                if (lo is not None and x < lo) or (hi is not None and x > hi):
                    bad.append((i, v, f"is outside {label(lo) if lo is not None else ''}-{label(hi) if hi is not None else ''}"))
        elif rule == "unique":
            seen = {}
            for i, v in enumerate(vals):
                if is_missing(v):
                    continue
                key = label(v)
                if key in seen:
                    bad.append((i, v, f"also in row {seen[key] + 1}"))
                else:
                    seen[key] = i
        elif rule == "in_list":
            allowed = {s.strip() for s in str(r.get("value") or "").split(",") if s.strip()}
            if not allowed:
                raise ValueError(f"rule {k}: in_list needs the allowed values, separated by commas")
            bad = [(i, v, "is not in the list") for i, v in enumerate(vals) if not is_missing(v) and label(v) not in allowed]
        else:
            try:
                pat = re.compile(str(r.get("value") or ""))
            except re.error as e:
                raise ValueError(f"rule {k}: not a valid pattern ({e})") from None
            bad = [(i, v, "does not match the pattern") for i, v in enumerate(vals) if not is_missing(v) and not pat.fullmatch(label(v))]
        desc = f"{c} {rule}" + (f" {r.get('value')}" if r.get("value") not in (None, "") else "")
        summary.append([k, desc, float(len(vals)), float(len(bad))])
        for i, v, why in bad:
            issues.append([k, desc, c, float(i + 1), None if is_missing(v) else label(v), why])
        if bad and params.get("on_failure", "warn") == "stop":
            i, v, why = bad[0]
            raise ValueError(f"rule {k} ({desc}) is broken in {len(bad)} row(s); first: row {i + 1}, value {label(v) if not is_missing(v) else 'empty'} {why}")
    return {"data": T,
            "issues": result([("rule", NUMBER), ("check", STRING), ("column", STRING), ("row", NUMBER), ("value", STRING), ("problem", STRING)], issues),
            "summary": result([("rule", NUMBER), ("check", STRING), ("rows_checked", NUMBER), ("rows_broken", NUMBER)], summary)}
