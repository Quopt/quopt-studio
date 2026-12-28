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
"""data.dates — take dates and period codes apart.

Kind `blocks`. Every value is read to a period: a day (ISO 2024-03-15,
day-month-year, month-day-year, Excel serial numbers), or a CBS or SDMX
period code: 2024JJ00 or 2024 (year), 2024KW01 or 2024-Q1 (quarter),
2024MM03 or 2024-03 (month), 2024-W05 (ISO week). The parts asked for become
new columns; a part a period does not have (the month of a year) is empty.
Weekday is 1 = Monday, as ISO 8601. Uses only the standard library.
"""
import datetime as dt
import math
import re

import numpy as np

from block_common import rowwise
from qstudio.table import NUMBER, STRING
from stats_common import coded, column, is_missing, table, with_columns

PARTS = ("year", "quarter", "month", "week", "iso_year", "day", "weekday", "date", "period_type")
FORMATS = ("auto", "iso", "dmy", "mdy", "excel", "cbs", "sdmx")
EXCEL0 = dt.date(1899, 12, 30)


def parse(v, fmt="auto"):
    """(kind, first day, last day) or None. kind: year, quarter, month, week or day."""
    if is_missing(v):
        return None
    if isinstance(v, (int, float, np.floating)) and not isinstance(v, bool):
        f = float(v)
        if math.isnan(f):
            return None
        if fmt == "excel" or (fmt == "auto" and 20000 <= f <= 80000):
            d = EXCEL0 + dt.timedelta(days=int(f))
            return ("day", d, d)
        if f.is_integer() and 1000 <= f <= 9999:
            return ("year", dt.date(int(f), 1, 1), dt.date(int(f), 12, 31))
        return None
    s = str(v).strip()
    if fmt in ("auto", "cbs"):
        m = re.fullmatch(r"(\d{4})(JJ|KW|MM|X)(\d{2,3})", s)
        if m:
            y, k, n = int(m.group(1)), m.group(2), int(m.group(3))
            if k in ("JJ", "X"):
                return ("year", dt.date(y, 1, 1), dt.date(y, 12, 31))
            if k == "KW" and 1 <= n <= 4:
                return ("quarter", dt.date(y, 3 * n - 2, 1), _month_end(y, 3 * n))
            if k == "MM" and 1 <= n <= 12:
                return ("month", dt.date(y, n, 1), _month_end(y, n))
    if fmt in ("auto", "sdmx", "iso"):
        m = re.fullmatch(r"(\d{4})", s)
        if m:
            y = int(s)
            return ("year", dt.date(y, 1, 1), dt.date(y, 12, 31))
        m = re.fullmatch(r"(\d{4})-?Q([1-4])", s)
        if m:
            y, q = int(m.group(1)), int(m.group(2))
            return ("quarter", dt.date(y, 3 * q - 2, 1), _month_end(y, 3 * q))
        m = re.fullmatch(r"(\d{4})-?W(\d{2})", s)
        if m:
            d = dt.date.fromisocalendar(int(m.group(1)), int(m.group(2)), 1)
            return ("week", d, d + dt.timedelta(days=6))
        m = re.fullmatch(r"(\d{4})-(\d{2})", s)
        if m and 1 <= int(m.group(2)) <= 12:
            y, mo = int(m.group(1)), int(m.group(2))
            return ("month", dt.date(y, mo, 1), _month_end(y, mo))
        m = re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ][\d:.]+Z?)?", s)
        if m:
            d = _date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            return ("day", d, d) if d else None
    if fmt in ("auto", "dmy", "mdy"):
        m = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", s)
        if m:
            a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
            d = _date(y, a, b) if fmt == "mdy" else _date(y, b, a)
            return ("day", d, d) if d else None
    return None


def _date(y, m, d):
    try:
        return dt.date(y, m, d)
    except ValueError:
        return None


def _month_end(y, m):
    return (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1))


def part(p, name):
    if p is None:
        return None
    kind, d, _ = p
    if name == "year":
        return d.year
    if name == "period_type":
        return kind
    if name == "date":
        return d.isoformat()
    if name == "quarter":
        return (d.month - 1) // 3 + 1 if kind != "year" else None
    if name == "month":
        return d.month if kind in ("month", "day") else None
    if name in ("week", "iso_year", "weekday"):
        if kind not in ("day", "week"):
            return None
        iy, iw, wd = d.isocalendar()
        return {"week": iw, "iso_year": iy, "weekday": wd}[name]
    if name == "day":
        return d.day if kind == "day" else None
    return None


async def run(params, ctx, inputs):
    data = table(inputs, "data.dates")
    c = column(data, params.get("column"), "column")
    fmt = params.get("format", "auto")
    if fmt not in FORMATS:
        raise ValueError(f"format must be one of {', '.join(FORMATS)}")
    parts = list(params.get("parts") or ["year", "month"])
    for p in parts:
        if p not in PARTS:
            raise ValueError(f"parts: '{p}' is not one of {', '.join(PARTS)}")
    pre = params.get("prefix") or f"{c}_"
    other = params.get("difference_to") or ""
    first, readable = None, False
    async for b in data:  # until a value reads as a date: usually the first block will do
        if first is None and b.num_rows:
            first = b[c][:1]
        if any(parse(v, fmt) for v in dict.fromkeys(b[c].tolist())):
            readable = True
            break
    if first is not None and not readable:
        raise ValueError(f"column: no value of '{c}' reads as a date or period (first: {first[0]!r}); choose the format")
    if other:
        column(data, other, "difference to")

    def take_apart(b):
        different, code = coded(b[c])  # every different value is read once
        vals = [parse(v, fmt) for v in different]
        new = []
        for p in parts:
            xs = [part(v, p) for v in vals]
            if p in ("date", "period_type"):
                new.append((pre + p, STRING, np.array(xs, dtype=object)[code]))
            else:
                new.append((pre + p, NUMBER, np.array(xs, dtype=float)[code]))
        if other:
            different, ocode = coded(b[other])
            x, y = (np.array([None if v is None else v[1].toordinal() for v in vs], dtype=float) for vs in (vals, [parse(v, fmt) for v in different]))
            new.append((f"days_{c}_to_{other}", NUMBER, y[ocode] - x[code]))
        return with_columns(b, new)

    return {"data": rowwise(data, take_apart)}
