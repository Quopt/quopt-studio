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
"""Shared helpers of the Phase 1 statistics steps (ROADMAP A17).

Not a step itself (it has no JSON). Reading columns with a clear message when
one is missing, the case weight that `data.weight` sets, and building small
result tables. SciPy and statsmodels are imported inside the steps, never at
the top, because the Worker imports every module at start and loads those
packages only for a pipeline that needs them (implementation.packages).
"""
import math

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

CASE_WEIGHT = "case_weight"  # set by data.weight; every weighted step uses it when its own weight is empty


def table(inputs, step, name="data"):
    T = (inputs or {}).get(name)
    if T is None:
        raise ValueError(f"{step} needs an input table ({name})")
    return T


def column(T, name, what="column", numeric=False):
    if not name:
        raise ValueError(f"{what}: choose a column")
    if name not in T.schema:
        raise ValueError(f"{what}: column '{name}' does not exist. Columns: {', '.join(T.schema.names)}")
    if numeric and T.schema[name].type != NUMBER:
        raise ValueError(f"{what}: '{name}' must be a number column; change its type with data.cast first")
    return name


def columns(T, names, what="columns", numeric=False, min_n=1):
    names = list(names or [])
    if len(names) < min_n:
        raise ValueError(f"{what}: choose at least {min_n} column{'s' if min_n > 1 else ''}")
    for n in names:
        column(T, n, what, numeric)
    return names


def numbers(T, name):
    return np.asarray(T[name], dtype=float)


def is_missing(v):
    return v is None or (isinstance(v, float) and math.isnan(v)) or (isinstance(v, str) and v == "")


def weights(T, weight):
    """The weight per row: the named column, else the case weight of data.weight, else 1."""
    name = weight or (CASE_WEIGHT if CASE_WEIGHT in T.schema else None)
    if not name:
        return np.ones(T.num_rows)
    column(T, name, "weight", numeric=True)
    w = np.asarray(T[name], dtype=float)
    return np.where(np.isnan(w) | (w < 0), 0.0, w)


def label(v):
    if isinstance(v, (float, np.floating)):
        v = float(v)
        return str(int(v)) if v.is_integer() and abs(v) < 2**53 else repr(v)
    return str(v)


def per_value(fn, values):
    """[fn(v) for v in values], with fn called once per different value when values
    repeat: a column of 100,000 rows often holds only a few. -0.0 counts as 0.0."""
    vals = values.tolist() if isinstance(values, np.ndarray) else list(values)
    if len(set(map(type, vals)) - {type(None)}) <= 1:  # mixed types may be equal and yet differ, such as 1 and True
        seen = dict.fromkeys(vals)
        if 2 * len(seen) <= len(vals):
            return list(map({v: fn(v) for v in seen}.__getitem__, vals))
    return [fn(v) for v in vals]


def labels(T, name):
    """The label of every row of a column, None for a missing value."""
    return per_value(lambda v: None if is_missing(v) else label(v), T[name])


def categories(T, name):
    """(levels, codes): the labels of a column in sorted order, and per row the place of its label (-1: missing)."""
    lab = labels(T, name)
    levels = sorted(set(lab) - {None})
    place = {v: i for i, v in enumerate(levels)}
    place[None] = -1
    return levels, np.fromiter(map(place.__getitem__, lab), dtype=np.intp, count=len(lab))


def coded(values):
    """(different, codes): the different values in order of first appearance (NaN as
    None), and per row the place of its value among them."""
    if isinstance(values, np.ndarray) and values.dtype != object:
        _, first, inv = np.unique(values, return_index=True, return_inverse=True)
        order = np.argsort(first)
        place = np.empty(len(order), dtype=np.intp)
        place[order] = np.arange(len(order))
        return [None if v != v else v for v in values[first[order]].tolist()], place[inv]
    vals = values.tolist() if isinstance(values, np.ndarray) else values
    seen = dict.fromkeys(vals)
    if any(v != v for v in seen):
        vals = [None if v != v else v for v in vals]
        seen = dict.fromkeys(vals)
    place = {v: i for i, v in enumerate(seen)}
    return list(seen), np.fromiter(map(place.__getitem__, vals), dtype=np.intp, count=len(vals))


def row_codes(cols):
    """The rows numbered by the combination of the values of cols (at least one column), in order of first appearance."""
    _, code = coded(cols[0])
    for c in cols[1:]:
        different, k = coded(c)
        code = coded(code.astype(np.int64) * len(different) + k)[1]
    return code


def row_groups(cols):
    """[(key tuple, row indices)] for the combinations of the values of cols, in
    order of first appearance; the rows of a group keep their order."""
    code = row_codes(cols)
    if not len(code):
        return []
    order = np.argsort(code, kind="stable")
    ends = np.cumsum(np.bincount(code))
    starts = np.r_[0, ends[:-1]]
    first = order[starts].tolist()
    keys = zip(*[[None if v != v else v for v in map(c.tolist().__getitem__ if isinstance(c, np.ndarray) else c.__getitem__, first)] for c in cols])
    return [(key, order[a:b]) for key, a, b in zip(keys, starts.tolist(), ends.tolist())]


def result(cols, rows):
    """A result table. cols: [(name, "number"|"string")]; rows: lists in that order."""
    clean = [[None if (isinstance(x, float) and not math.isfinite(x)) else (float(x) if isinstance(x, (np.floating, np.integer)) else x) for x in r] for r in rows]
    return Batch.from_rows(Schema([Field(n, t) for n, t in cols]), clean)


def stat_table(pairs):
    """Two columns, statistic and value: the summary of a test or a model."""
    return result([("statistic", STRING), ("value", NUMBER)], [[k, v] for k, v in pairs])


def with_columns(T, new):
    """T plus new columns: new is [(name, type, values)]; a name already there is replaced."""
    fields = [f for f in T.schema.fields if f.name not in {n for n, _, _ in new}]
    cols = {f.name: T[f.name] for f in fields}
    for n, t, vals in new:
        fields.append(Field(n, t))
        cols[n] = np.asarray(vals, dtype=float) if t == NUMBER else np.asarray(vals, dtype=object)
    return Batch(Schema(fields), cols)


def rows_of(T):
    """The table as a list of row lists, in schema order (small tables)."""
    return [list(r) for r in zip(*[T[n].tolist() for n in T.schema.names])] if T.num_rows else []


def design(T, predictors, categorical=(), reference=None, constant=True):
    """A numeric design matrix: number predictors as they are, categorical ones
    as 0/1 columns against a reference level (the first value in sorted order,
    or the one named in reference {column: value}). Returns (X, names, keep):
    keep marks rows without a missing value in any predictor."""
    reference = reference or {}
    cats = set(categorical or [])
    n = T.num_rows
    keep = np.ones(n, dtype=bool)
    parts, names = [], []
    for p in predictors:
        column(T, p, "predictors")
        if p in cats or T.schema[p].type == STRING:
            levels, codes = categories(T, p)
            keep &= codes >= 0
            if len(levels) < 2:
                raise ValueError(f"predictors: '{p}' has fewer than two values, so it cannot explain anything")
            ref = label(reference[p]) if p in reference else levels[0]
            if ref not in levels:
                raise ValueError(f"reference: '{ref}' is not a value of '{p}'. Values: {', '.join(levels[:12])}")
            for i, lv in enumerate(levels):
                if lv == ref:
                    continue
                parts.append((codes == i).astype(float))
                names.append(f"{p}={lv}")
        else:
            x = numbers(T, p)
            keep &= ~np.isnan(x)
            parts.append(x)
            names.append(p)
    if constant:
        parts.insert(0, np.ones(n))
        names.insert(0, "(constant)")
    X = np.column_stack(parts) if parts else np.empty((n, 0))
    return X, names, keep


def group_index(T, group_by):
    """{key tuple: row indices} for the combinations of group_by, in order of first appearance."""
    group_by = list(group_by or [])
    for g in group_by:
        column(T, g, "group by")
    if not group_by:
        return {(): np.arange(T.num_rows)}
    return dict(row_groups([labels(T, g) for g in group_by]))


def keep_rows(T, idx):
    """T with only the rows idx, in that order."""
    return Batch(T.schema, {n: T[n][idx] for n in T.schema.names})
