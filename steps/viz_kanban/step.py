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
"""viz.kanban — the cards of a board, now or moment by moment.

Kind `blocks`. Without `moment` every row is a card. With `moment` the rows
are changes: they are put in order of moment (then of the data) by the store,
and the step goes through them once. It holds the cards that are on the board
at one moment and forgets a card as soon as its status is empty, so memory
follows the size of the board, not the number of rows.

Every column of a lane is a list of its cards in order: `sort` from high to
low, then the card that came in last. A moment writes out only the columns in
which something changed: the first `max_cards` cards, and one row of counts
for all of them. The page finds the board of a moment by taking, per column,
the last rows up to that moment.
"""
import bisect

import numpy as np

from block_common import ROW, fields
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from stats_common import column, is_missing, label, table

TEXTS = ("title", "note", "owner", "due", "badge", "mark")
NUMS = ("done", "amount", "sort")
BOARD = ("lane", "column", "place", "card", "cards", "mean_done", "title", "note", "done", "owner", "due", "amount", "badge", "mark")  # names of its own


class Rows:
    """Rows of a result, a column at a time."""

    def __init__(self, cols):
        self.schema = Schema([Field(n, t) for n, t in cols])
        self.cols = [[] for _ in cols]

    def add(self, *row):
        for c, v in zip(self.cols, row):
            c.append(v)

    def batch(self):
        return Batch(self.schema, {f.name: np.array([np.nan if v is None else v for v in c], dtype=float) if f.type == NUMBER else np.array([*c, None], dtype=object)[:-1]
                                   for f, c in zip(self.schema.fields, self.cols)})


class Pile:
    """The cards of one column of one lane, in order."""

    def __init__(self):
        self.keys, self.done, self.with_done, self.amount = [], 0.0, 0, 0.0

    def put(self, card, sign):
        if sign > 0:
            bisect.insort(self.keys, card["key"])
        else:
            del self.keys[bisect.bisect_left(self.keys, card["key"])]
        if card["done"] is not None:
            self.done += sign * card["done"]
            self.with_done += sign
        self.amount += sign * (card["amount"] or 0.0)


async def run(params, ctx, inputs):
    data = table(inputs, "viz.kanban")
    use = {"card": column(data, params.get("card"), "card"), "column": column(data, params.get("column"), "column")}
    for n in ("lane", "moment", *TEXTS):
        if params.get(n):
            use[n] = column(data, params[n], n)
    for n in NUMS:
        if params.get(n):
            use[n] = column(data, params[n], n, numeric=True)
    top = int(params.get("max_cards", 3))
    if top < 1:
        raise ValueError("max_cards must be 1 or more")
    timed = "moment" in use
    kind = data.schema[use["moment"]].type if timed else NUMBER
    blocks = data.select(list(dict.fromkeys(use.values())))

    if timed:
        rows = ctx.store.sorter(fields(*[(n, data.schema[c].type) for n, c in use.items()], (ROW, NUMBER)), ["moment", ROW])
        at = 0
        async for b in blocks:
            ok = ~np.array([is_missing(v) for v in b[use["moment"]].tolist()], dtype=bool)
            place = np.arange(at, at + b.num_rows, dtype=float)
            at += b.num_rows
            rows.add(Batch(rows.schema, {**{n: b[c][ok] for n, c in use.items()}, ROW: place[ok]}))

    cards, piles, state = {}, {}, {"n": 0}
    touched = set()
    lanes, columns = dict.fromkeys(params.get("lanes") or []), dict.fromkeys(params.get("columns") or [])
    lane0 = (params.get("lanes") or [""])[0]
    # the moment keeps the name of its column, so a time bar over that column finds it
    when = [(use["moment"] if use["moment"] not in BOARD else "moment", kind)] if timed else []
    board = Rows([*when, ("lane", STRING), ("column", STRING), ("place", NUMBER), ("card", STRING), ("title", STRING), ("note", STRING), ("done", NUMBER), ("owner", STRING),
                  ("due", STRING), ("amount", NUMBER), ("badge", STRING), ("mark", STRING)])
    counts = Rows([*when, ("lane", STRING), ("column", STRING), ("cards", NUMBER), ("mean_done", NUMBER), ("amount", NUMBER)])

    def change(b, names):
        """The rows of a block, one after the other."""
        lists = {n: b[c].tolist() for n, c in names.items()}
        get = lambda n, i: None if n not in lists or is_missing(lists[n][i]) else lists[n][i]  # noqa: E731
        for i in range(b.num_rows):
            if timed:
                m = lists["moment"][i]
                if m != state.get("now", m):
                    write(state["now"])
                state["now"] = m
            card = get("card", i)
            if card is None:
                continue
            card = label(card)
            col, lane = get("column", i), get("lane", i)
            lane = lane0 if lane is None else label(lane)
            state["n"] += 1
            old = cards.pop(card, None)
            if old:
                piles[old["at"]].put(old, -1)
                touched.add(old["at"])
            if col is None or col == "":
                continue
            here = (lane, label(col))
            lanes.setdefault(lane)
            columns.setdefault(here[1])
            new = {"at": here, **{n: None if get(n, i) is None else label(get(n, i)) for n in TEXTS}, **{n: None if get(n, i) is None else float(get(n, i)) for n in NUMS}}
            since = old["since"] if old and old["at"] == here else state["n"]
            new["since"] = since
            new["key"] = (new["sort"] is None, -(new["sort"] or 0.0), -since, card)
            cards[card] = new
            if here not in piles:
                piles[here] = Pile()
            piles[here].put(new, 1)
            touched.add(here)

    def write(moment):
        t = [moment] if timed else []
        order_l, order_c = {n: i for i, n in enumerate(lanes)}, {n: i for i, n in enumerate(columns)}
        for here in sorted(touched, key=lambda h: (order_l[h[0]], order_c[h[1]])):
            p = piles[here]
            n = len(p.keys)
            counts.add(*t, *here, float(n), p.done / p.with_done if p.with_done else None, p.amount if "amount" in use else None)
            for j, key in enumerate(p.keys[:top]):
                c = cards[key[-1]]
                board.add(*t, *here, float(j + 1), key[-1], c["title"] or key[-1], c["note"], c["done"], c["owner"], c["due"], c["amount"], c["badge"], c["mark"])
        touched.clear()

    if timed:
        for b in rows.blocks():
            change(b, {n: n for n in use})
        if "now" in state:
            write(state["now"])
    else:
        async for b in blocks:
            change(b, use)
        write(None)
    return {"board": board.batch(), "counts": counts.batch()}
