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
"""data.text — clean or change a text column.

Kind `blocks`. Uses Python's own re (regular expressions) and unicodedata
(accents). A missing value stays missing. A Dutch postcode is four digits
(not starting with 0) and two letters (not SA, SD or SS), written 1234 AB;
anything else becomes empty.
"""
import re
import unicodedata

import numpy as np

from block_common import rowwise
from qstudio.table import NUMBER, STRING
from stats_common import column, is_missing, table, with_columns

OPS = ("trim", "lower", "upper", "title", "remove_accents", "replace", "extract", "split", "postcode", "length")
PC = re.compile(r"^\s*([1-9]\d{3})\s*([A-Za-z]{2})\s*$")


def _pattern(find, regex):
    try:
        return re.compile(find if regex else re.escape(find))
    except re.error as e:
        raise ValueError(f"find: not a valid pattern ({e})") from None


async def run(params, ctx, inputs):
    data = table(inputs, "data.text")
    c = column(data, params.get("column"), "column")
    op = params.get("operation", "trim")
    if op not in OPS:
        raise ValueError(f"operation must be one of {', '.join(OPS)}")

    def texts(b):
        return [None if is_missing(v) else str(v) if not isinstance(v, float) or not v.is_integer() else str(int(v)) for v in b[c].tolist()]

    find = params.get("find") or ""
    rx = bool(params.get("regex"))
    into = params.get("into") or ""
    if op in ("replace", "extract", "split") and not find:
        raise ValueError(f"find: {op} needs {'a separator' if op == 'split' else 'a text or pattern'}")
    if op == "split":
        k = int(params.get("parts", 2))
        pat = _pattern(find, rx)
        base = into or c

        def split(b):
            cut = [pat.split(v, maxsplit=k - 1) if v is not None else [] for v in texts(b)]
            return with_columns(b, [(f"{base}_{i + 1}", STRING, [p[i].strip() if len(p) > i else None for p in cut]) for i in range(k)])

        return {"data": rowwise(data, split)}
    if op == "length":
        return {"data": rowwise(data, lambda b: with_columns(b, [(into or f"{c}_length", NUMBER, [np.nan if v is None else float(len(v)) for v in texts(b)])]))}
    if op == "trim":
        f = lambda s: re.sub(r"\s+", " ", s).strip()
    elif op == "lower":
        f = str.lower
    elif op == "upper":
        f = str.upper
    elif op == "title":
        f = str.title
    elif op == "remove_accents":
        f = lambda s: "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))
    elif op == "replace":
        pat, rep = _pattern(find, rx), params.get("replace_with") or ""
        f = lambda s: pat.sub(rep if rx else rep.replace("\\", "\\\\"), s)
    elif op == "extract":
        pat = _pattern(find, rx)
        def f(s):
            m = pat.search(s)
            return None if not m else (m.group(1) if m.groups() else m.group(0))
    else:
        def f(s):
            m = PC.match(s)
            if not m or m.group(2).upper() in ("SA", "SD", "SS"):
                return None
            return f"{m.group(1)} {m.group(2).upper()}"
    return {"data": rowwise(data, lambda b: with_columns(b, [(into or c, STRING, [None if v is None else f(v) for v in texts(b)])]))}
