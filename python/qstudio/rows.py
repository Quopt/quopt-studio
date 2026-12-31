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
"""Steps that read their rows block by block, as often as they need (kind `blocks`).

Such a step is one coroutine:

    async def run(params, ctx, inputs):
        data = inputs["data"]
        total = 0.0
        async for b in data:          # one pass over the rows, block by block
            total += b["x"].sum()
        async for b in data:          # and another one, if the method needs it
            ...
        return {"data": Batch, ...}

`async for` is where the step waits for the next block. The pipeline hands the
same block to every step that waits for the same rows, so steps share a pass
(ADR-0004) without knowing about each other. A step never sees more than one
block at a time; what it keeps itself is small, or goes through ctx.store
(store.py, keytable.py), which moves to temporary storage when memory runs out.

What a step may return per output:
- a Batch: a small table;
- data.map(schema, start): the rows of an input, each block changed by a
  function. start() is called at the beginning of every pass and returns that
  function, so it can count along (row numbers) and start again;
- a Kept: rows the step kept or made, in memory or on disk (ctx.store.keep(schema));
- a Chain: several of these after each other.
"""
from .store import Kept, Store, empty
from .table import Batch

BLOCK_ROWS = 1 << 18  # a table that is in memory anyway is handed over in blocks of at most this many rows

END = object()


class _Next:
    def __init__(self, reader):
        self.reader = reader

    def __await__(self):
        got = yield self.reader
        return got


class Reader:
    """One pass over the rows of an input."""

    def __init__(self, rows):
        self.rows = rows
        self.done = False

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self.done:
            raise StopAsyncIteration
        got = await _Next(self)
        if got is END:
            self.done = True
            raise StopAsyncIteration
        return got if self.rows.names is None else got.select(self.rows.names)


class Mapped:
    def __init__(self, rows, schema, start):
        self.rows, self.schema, self.start = rows, schema, start


class Chain:
    """Rows of several results after each other: Mapped, Kept or Batch, all with the same schema."""

    def __init__(self, schema, parts):
        self.schema, self.parts = schema, list(parts)


def apply_each(fn, blocks):
    """What a Mapped function gives for each block: a Batch, or several (a generator) when a block grows."""
    for b in blocks:
        got = fn(b)
        if isinstance(got, Batch):
            yield got
        elif got is not None:
            yield from got


class Rows:
    """An input of a step: its columns (schema), and its rows in blocks (async for)."""

    def __init__(self, value, schema, store, names=None):
        self.value, self.store, self.names = value, store, names
        self.schema = schema if names is None else schema.select(names)

    def __aiter__(self):
        return Reader(self)

    def select(self, names):
        return Rows(self.value, self.schema, self.store, list(names))

    def map(self, schema, start):
        return Mapped(self, schema, start)

    async def keep(self, names=None):
        """The rows (or some columns) kept for steps that go over them many times."""
        rows = self if names is None else self.select(names)
        out = Kept(self.store, rows.schema)
        async for b in rows:
            out.add(b)
        return out

    async def table(self, names=None):
        """All rows as one Batch. For inputs that are small by nature (a table of codes, a model)."""
        rows = self if names is None else self.select(names)
        parts = [b async for b in rows]
        return parts[0] if len(parts) == 1 else Batch.concat(parts) if parts else empty(rows.schema)


def blocks_of(batch, size=None):
    n = batch.num_rows
    size = size or BLOCK_ROWS
    if n <= size:
        yield batch
        return
    for i in range(0, n, size):
        yield Batch(batch.schema, {k: a[i:i + size] for k, a in batch.columns.items()})


class _Alone:
    """The part of the pipeline's Context a step uses, for run_alone without a pipeline."""

    step_id, dataset_fp, refs, follow, trace = None, None, {}, None, None

    def report(self, **info):
        pass

    def note(self, **info):
        pass

    def explain(self, fn):
        pass


def run_alone(run, params, ctx, tables, block=None):
    """Run one step on tables in memory, outside a pipeline: {output: Batch}. block: rows per block."""
    ctx = _Alone() if ctx is None else ctx
    own = getattr(ctx, "store", None) is None
    if own:
        ctx.store = Store()
    try:
        co = run(params, ctx, {k: Rows(t, t.schema, ctx.store) for k, t in (tables or {}).items()})
        out = _drive(co, block)
        return {k: _whole(v, block) for k, v in out.items()}
    finally:
        if own:
            ctx.store.close()
            ctx.store = None


def _drive(co, block):
    try:
        reader = co.send(None)
        while True:
            for b in blocks_of(reader.rows.value, block):
                want = co.send(b)
                if want is not reader:
                    break
            else:
                want = co.send(END)
            reader = want
    except StopIteration as e:
        return e.value


def _whole(v, block):
    if isinstance(v, Kept):
        return v.table()
    if isinstance(v, Rows):
        return v.value if v.names is None else v.value.select(v.names)
    if isinstance(v, Mapped):
        fn = v.start()
        src = v.rows if isinstance(v.rows, Kept) else blocks_of(_whole(v.rows, block), block)
        parts = list(apply_each(fn, src))
        return Batch.concat(parts) if parts else empty(v.schema)
    if isinstance(v, Chain):
        parts = [_whole(p, block) for p in v.parts]
        return Batch.concat(parts) if parts else empty(v.schema)
    return v
