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
"""Batches: the unit of data that flows between modules.

A Batch is a set of equally long, one-dimensional NumPy arrays, one per
column, in a fixed order. Two column types exist for now:

- "number": float64. Missing values are NaN.
- "string": NumPy array of Python str (dtype object). Missing values are None.

This answers the open question in SPEC-001 for step 2: batches are NumPy
arrays per column, not pyarrow RecordBatches. Step 4 (DuckDB/Parquet) may
switch to Arrow; modules only use the methods below, so that switch stays
inside this file.
"""
from dataclasses import dataclass

import numpy as np

NUMBER = "number"
STRING = "string"
TYPES = (NUMBER, STRING)


@dataclass(frozen=True)
class Field:
    name: str
    type: str

    def to_json(self):
        return {"name": self.name, "type": self.type}


class Schema:
    def __init__(self, fields):
        self.fields = tuple(fields)
        self._by_name = {f.name: f for f in self.fields}
        if len(self._by_name) != len(self.fields):
            raise ValueError("duplicate column names")

    @property
    def names(self):
        return [f.name for f in self.fields]

    def __contains__(self, name):
        return name in self._by_name

    def __getitem__(self, name):
        return self._by_name[name]

    def __iter__(self):
        return iter(self.fields)

    def __len__(self):
        return len(self.fields)

    def numeric(self):
        return [f.name for f in self.fields if f.type == NUMBER]

    def select(self, names):
        return Schema([self._by_name[n] for n in names])

    def to_json(self):
        return [f.to_json() for f in self.fields]


class Batch:
    """Columns of equal length. Treat as immutable: modules never change one."""

    def __init__(self, schema, columns):
        self.schema = schema
        self.columns = dict(columns)
        lengths = {len(self.columns[n]) for n in schema.names}
        if len(lengths) > 1:
            raise ValueError(f"columns of unequal length: {lengths}")
        self.num_rows = lengths.pop() if lengths else 0

    def __getitem__(self, name):
        return self.columns[name]

    def filter(self, mask):
        return Batch(self.schema, {n: a[mask] for n, a in self.columns.items()})

    def select(self, names):
        return Batch(self.schema.select(names), {n: self.columns[n] for n in names})

    def head(self, n):
        return Batch(self.schema, {k: a[:n] for k, a in self.columns.items()})

    @staticmethod
    def from_rows(schema, rows):
        """Small tables (module results). rows: list of lists, schema order."""
        cols = {}
        for i, f in enumerate(schema.fields):
            vals = [r[i] for r in rows]
            if f.type == NUMBER:
                cols[f.name] = np.array([np.nan if v is None else v for v in vals], dtype=float)
            else:
                cols[f.name] = np.array(vals, dtype=object)
        return Batch(schema, cols)

    @staticmethod
    def concat(batches):
        batches = list(batches)
        schema = batches[0].schema
        return Batch(schema, {n: np.concatenate([b.columns[n] for b in batches]) for n in schema.names})

    def to_json(self, max_rows=None):
        """{"schema": [...], "rows": [[...]], "num_rows": n}; NaN becomes null."""
        n = self.num_rows if max_rows is None else min(self.num_rows, max_rows)
        cols = []
        for f in self.schema.fields:
            a = self.columns[f.name][:n]
            if f.type == NUMBER:
                cols.append([None if v != v else (int(v) if v.is_integer() and abs(v) < 2**53 else v) for v in a.tolist()])
            else:
                cols.append(a.tolist())
        return {"schema": self.schema.to_json(), "rows": [list(r) for r in zip(*cols)], "num_rows": self.num_rows}
