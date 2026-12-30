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
"""data.rules — flag rows by named rules, score them and say why.

Kind `blocks`: the rows are read in blocks (qstudio/rows.py).

Each rule has a `name`, a condition `when` written like a data.compute
expression (`amount > order_amount * 1.1`, `is_missing(order_id)`,
`card_country != shipping_country`), a `weight` (default 1) and a `reason`:
the text a reader gets for a row that meets the rule. The reason may name
columns in braces, `amount {amount} is above the order {order_amount}`; each
is filled in with the row's value.

A condition that is missing (a comparison with a missing value) does not
count as met. A condition that gives a number counts as met when the number
is not 0.

Output `data` is the table with, per rule, a column `rule_<name>` (1 or 0),
then `rule_score` (the sum of the weights of the rules met), `rule_reasons`
(the reasons of the rules met, joined by "; ") and `flagged` (1 when the
score reaches `min_score`). Output `flagged` holds only the flagged rows,
highest score first (ties keep their order). Output `summary` lists per rule
how many rows meet it and which share of all rows that is.
"""
import math
import re

import numpy as np

from block_common import ROW, beside, fields, in_order, schema_with
from qstudio.table import NUMBER, STRING, Batch
from data_compute import parse, _run
from stats_common import label, result, table, with_columns

NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,40}$")
FIELD = re.compile(r"\{([^{}]+)\}")
MAX_RULES = 50


def _rules(params, T):
    rules = list(params.get("rules") or [])
    if not rules:
        raise ValueError("rules: add at least one rule, with a name and a condition (when)")
    if len(rules) > MAX_RULES:
        raise ValueError(f"rules: at most {MAX_RULES} rules")
    out, seen = [], set()
    types = {f.name: f.type for f in T.schema.fields}
    empty = {f.name: np.array([], dtype=float if f.type == NUMBER else object) for f in T.schema.fields}
    for k, r in enumerate(rules, 1):
        name = str(r.get("name") or "").strip()
        if not NAME.match(name):
            raise ValueError(f"rule {k}: name must be letters, digits and _ (starting with a letter), such as amount_above_order")
        if name in seen:
            raise ValueError(f"rule {k}: there is already a rule called {name}")
        seen.add(name)
        if f"rule_{name}" in T.schema:
            raise ValueError(f"rule {k}: the table already has a column rule_{name}; give the rule another name")
        try:
            tree, names = parse(r.get("when"))
            v = _run(tree, names, empty, types, 0, T.schema.names)
        except ValueError as e:
            raise ValueError(f"rule {k} ({name}): {e}") from None
        if v.kind == "text":
            raise ValueError(f"rule {k} ({name}): the condition gives text; write a comparison such as amount > 100")
        w = r.get("weight", 1)
        try:
            w = float(1 if w is None or w == "" else w)
        except (TypeError, ValueError):
            raise ValueError(f"rule {k} ({name}): weight must be a number") from None
        if not math.isfinite(w):
            raise ValueError(f"rule {k} ({name}): weight must be a number")
        reason = str(r.get("reason") or "").strip() or name.replace("_", " ")
        for f in FIELD.findall(reason):
            if f.strip() not in T.schema:
                raise ValueError(f"rule {k} ({name}): the reason names {{{f}}}, which is not a column. Columns: {', '.join(T.schema.names)}")
        out.append({"name": name, "when": str(r.get("when")), "tree": tree, "names": names, "weight": w, "reason": reason})
    return out


def _fmt(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return "—"
    if isinstance(v, float):
        return label(round(v, 6))
    return str(v)


def _reason(text, T, i):
    return FIELD.sub(lambda m: _fmt(T[m.group(1).strip()][i]), text)


async def run(params, ctx, inputs):
    data = table(inputs, "data.rules")
    rules = _rules(params, data)
    try:
        min_score = float(params.get("min_score", 1))
    except (TypeError, ValueError):
        raise ValueError("min_score must be a number") from None
    types = {f.name: f.type for f in data.schema.fields}
    store = ctx.store
    new = [(f"rule_{r['name']}", NUMBER) for r in rules] + [("rule_score", NUMBER), ("rule_reasons", STRING), ("flagged", NUMBER)]
    found = store.keep(fields(*new))  # what the rules say of every row, to stand beside the rows
    full = schema_with(data.schema, new)
    order = fields((ROW, NUMBER), *[(f.name, f.type) for f in full])
    ranked = store.sorter(order, [("rule_score", {"descending": True}), ROW])
    met_rows, n, n_flagged = np.zeros(len(rules)), 0, 0
    async for b in data:
        m = b.num_rows
        cols, score, reasons = {}, np.zeros(m), [[] for _ in range(m)]
        for k, r in enumerate(rules):
            v = _run(r["tree"], r["names"], b.columns, types, m, b.schema.names)
            a = np.asarray(v.a, dtype=float)
            met = ~np.isnan(a) & (a != 0)
            cols[f"rule_{r['name']}"] = met.astype(float)
            met_rows[k] += met.sum()
            score += np.where(met, r["weight"], 0.0)
            for i in np.flatnonzero(met).tolist():
                reasons[i].append(_reason(r["reason"], b, i))
        flagged = score >= min_score
        cols.update(rule_score=score, rule_reasons=np.array(["; ".join(x) if x else None for x in reasons], dtype=object), flagged=flagged.astype(float))
        found.add(Batch(found.schema, cols))
        if flagged.any():
            hit = with_columns(b, [(c, t, cols[c]) for c, t in new]).filter(flagged)
            ranked.add(Batch(order, {ROW: np.flatnonzero(flagged) + float(n), **hit.columns}))
        n, n_flagged = n + m, n_flagged + int(flagged.sum())
    summary = [[r["name"], r["when"], r["weight"], float(h), float(h / n) if n else None] for r, h in zip(rules, met_rows.tolist())]
    summary.append(["(flagged)", f"rule_score >= {label(min_score)}", None, float(n_flagged), float(n_flagged / n) if n else None])
    return {"data": beside(data, found), "flagged": in_order(store, ranked, full),
            "summary": result([("rule", STRING), ("condition", STRING), ("weight", NUMBER), ("rows", NUMBER), ("share", NUMBER)], summary)}
