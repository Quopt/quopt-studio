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
"""The rows of one dataset for the Data page: a window, a filter, a sort, a search.

The page scrolls through a dataset of any size and asks only for the rows it
shows (ROADMAP A42). One request names a source step and what to do:

    {"from": 2300, "count": 200,                    a window of rows ...
     "filter": "north", "sort": {"col": "x", "dir": "desc"},   ... of these rows, in this order
     "find": "amsterdam",                           where a text occurs (positions in that order)
     "row": 499,                                    at which position the file's row 499 is
     "version": "..."}                              the version of the file: another one is read afresh

A dataset of at most KEEP_CELLS cells stays in this Worker's memory after the
first request, so scrolling, sorting and searching do not read the file again.
A larger one is read in batches each time and only its row numbers are kept; a
source that can jump to a row (`window` in io.parquet_source) reads no more
than the rows asked for.

A text matches without regard to capitals, in any column. A number matches as
it is written without thousands separators; a search text with separators
("1,234") matches it too. app/workspace/rows.js has the same rules for tables
in the model file: python/tests/test_rowview.py and app/workspace/tests/rows.test.mjs
share their cases.
"""
import json
import re

import numpy as np

from .table import NUMBER, Batch

KEEP_CELLS = 3_000_000
MAX_HITS = 100_000
MAX_WINDOW = 1000

_kept = {}  # one dataset at a time: key, schema, batch (or None), total, orders, finds

_GROUPED = re.compile(r"^-?\d{1,3}(,\d{3})+(\.\d*)?$")
_NUMERIC = re.compile(r"^[-+.\de]+$")
_DIGITS = re.compile(r"(\d+)")


def number_text(v):
    """A number as JavaScript writes it: 3 and not 3.0."""
    return str(int(v)) if v.is_integer() and abs(v) < 1e21 else repr(v)


def match(batch, text):
    """Which rows hold the text in any column (a boolean array)."""
    q = text.strip().lower()
    plain = q.replace(",", "") if _GROUPED.match(q) else q
    hit = np.zeros(batch.num_rows, dtype=bool)
    for f in batch.schema.fields:
        a = batch.columns[f.name]
        if f.type == NUMBER:
            if _NUMERIC.match(plain):  # no number is written with other characters
                hit |= np.fromiter((v == v and plain in number_text(v) for v in a.tolist()), dtype=bool, count=len(a))
        else:
            hit |= np.fromiter((v is not None and q in v.lower() for v in a.tolist()), dtype=bool, count=len(a))
    return hit


def _natural(v):
    """Text in the order a person expects: "row 9" before "row 10"."""
    return [(0, int(p), "") if p.isdigit() else (1, 0, p) for p in _DIGITS.split(v.lower()) if p]


def sort_order(values, is_number, descending):
    """Positions in sorted order; equal values keep their order, missing values come last."""
    if is_number:
        missing = np.isnan(values)
        there = np.flatnonzero(~missing)
        keys = values[there]
        by = there[np.argsort(-keys if descending else keys, kind="stable")]
    else:
        lst = values.tolist()
        missing = np.fromiter((v is None or v == "" for v in lst), dtype=bool, count=len(lst))
        by = np.array(sorted(np.flatnonzero(~missing).tolist(), key=lambda i: _natural(lst[i]), reverse=False), dtype=np.int64)
        if descending:  # equal values still in file order
            keys = {i: _natural(lst[i]) for i in by.tolist()}
            by = np.array(sorted(np.sort(by).tolist(), key=keys.get, reverse=True), dtype=np.int64)
    return np.concatenate([by, np.flatnonzero(missing)]).astype(np.int64)


class _Rows:
    """One dataset: its rows in memory, or read again from the source."""

    def __init__(self, module, params, ctx):
        self.impl, self.params = module.impl, params
        self.scan = getattr(module.impl, "scan_rows", module.impl.scan)  # a source may show more than it gives a pipeline
        self.batch, self.total, self.schema = None, None, None
        self.orders, self.finds = {}, {}
        if callable(getattr(self.impl, "window", None)):
            head, self.total = self.impl.window(params, ctx, 0, 0)
            self.schema = head.schema
            if self.total * len(self.schema) <= KEEP_CELLS:
                self.batch = Batch.concat([head, *self.batches(ctx)])
            return
        parts, n = [], 0
        self.schema, it = self.scan(params, ctx)
        for b in it:
            n += b.num_rows
            if parts is not None:
                parts.append(b)
                if n * len(self.schema) > KEEP_CELLS:
                    parts = None  # too large to keep: from here on only counted
        self.total = n
        if parts is not None:
            self.batch = Batch.concat(parts) if parts else Batch.from_rows(self.schema, [])

    def batches(self, ctx):
        if self.batch is not None:
            return iter([self.batch])
        return self.scan(self.params, ctx)[1]

    def order(self, ctx, text, sort):
        """The file's row numbers to show, in order; None = every row in file order."""
        text = (text or "").strip()
        if not text and not sort:
            return None
        key = json.dumps([text.lower(), sort])
        if key not in self.orders:
            col = sort["col"] if sort else None
            if col is not None and col not in self.schema:
                raise ValueError(f"column '{col}' does not exist. Columns: {self.schema.names}")
            keep, vals, at = [], [], 0
            for b in self.batches(ctx):
                ix = np.flatnonzero(match(b, text)) if text else np.arange(b.num_rows)
                keep.append(ix + at)
                if col is not None:
                    vals.append(b.columns[col][ix])
                at += b.num_rows
            rows = np.concatenate(keep) if keep else np.array([], dtype=np.int64)
            if col is not None and len(rows):
                rows = rows[sort_order(np.concatenate(vals), self.schema[col].type == NUMBER, sort.get("dir") == "desc")]
            self.orders = {key: rows}  # the last one only
        return self.orders[key]

    def window(self, ctx, order, start, count):
        """(file row numbers, rows) at positions start … start + count."""
        want = np.arange(start, min(start + count, self.total)) if order is None else order[start:start + count]
        if not len(want):
            return want, []
        if self.batch is not None:
            return want, _rows_of(self.batch, want)
        if order is None and callable(getattr(self.impl, "window", None)):
            return want, self.impl.window(self.params, ctx, int(want[0]), len(want))[0].to_json()["rows"]
        got, at, last = {}, 0, int(want.max())
        asked = np.sort(want)
        for b in self.batches(ctx):
            here = asked[np.searchsorted(asked, at):np.searchsorted(asked, at + b.num_rows)]
            if len(here):
                got.update(zip(here.tolist(), _rows_of(b, here - at)))
            at += b.num_rows
            if at > last:
                break  # the rest of the file is not needed
        return want, [got[i] for i in want.tolist()]

    def find(self, ctx, order, order_key, text):
        """Positions (in the order shown) of the rows that hold the text."""
        key = json.dumps([order_key, text.strip().lower()])
        if key not in self.finds:
            hit = [match(b, text) for b in self.batches(ctx)]
            hit = np.concatenate(hit) if hit else np.array([], dtype=bool)
            self.finds = {key: np.flatnonzero(hit if order is None else hit[order])}
        return self.finds[key]


def _rows_of(batch, ix):
    return Batch(batch.schema, {n: a[ix] for n, a in batch.columns.items()}).to_json()["rows"]


def read(workflow, view, registry, ctx):
    """Answer one request. workflow: a workflow with one source step."""
    global _kept
    step = workflow["steps"][0]
    mod = registry.get(step["module"], step["version"])
    params = mod.params_with_defaults(step.get("params"))
    key = json.dumps([step["module"], step["version"], params, view.get("version")], sort_keys=True)
    ctx.step_id = step["id"]
    if _kept.get("key") != key:
        _kept = {}  # let go of the previous dataset before reading the next
        _kept = {"key": key, "rows": _Rows(mod, params, ctx)}
    data = _kept["rows"]
    text, sort = view.get("filter") or "", view.get("sort")
    order = data.order(ctx, text, sort)
    out = {"schema": data.schema.to_json(), "total": data.total, "shown": data.total if order is None else len(order)}
    if view.get("count"):
        start = max(0, int(view.get("from", 0)))
        index, rows = data.window(ctx, order, start, min(int(view["count"]), MAX_WINDOW))
        out.update({"from": start, "index": np.asarray(index).tolist(), "rows": rows})
    if (view.get("find") or "").strip():
        hits = data.find(ctx, order, [text.strip().lower(), sort], view["find"])
        out["find"] = {"count": len(hits), "at": hits[:MAX_HITS].tolist()}
    if view.get("row") is not None:
        r = int(view["row"])
        at = [r] if order is None and 0 <= r < data.total else [] if order is None else np.flatnonzero(order == r).tolist()
        out["row_at"] = at[0] if at else None
    return out
