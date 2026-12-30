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
"""io.csv_source — read a CSV file in batches (kind `source`).

The file is never read whole: it is read in blocks of `batch_bytes`, each
block is cut at its last line break and parsed into one Batch. Memory use is
about two blocks, whatever the file size (ADR-0003).

Column types are inferred from the whole first block: a column is "number" if
it has at least one non-empty value there and every non-empty value parses as
a number, otherwise "string". A column that is empty throughout the first
block becomes "string" (1.0.1): treating it as a number broke the read later,
at the first text value (CBS 86161NED: `provincie` is empty for the first
3,500 rows). A numeric column that is empty at the start is then reported as
"not numeric" by the step that needs numbers, before any data is read. Values listed
in `missing_values` (for example the CBS codes -99995 and -99997) and empty
fields become missing (NaN / None).
"""
import csv
import io

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema



def _number(v):
    # Python also reads "1050010_2" as a number, 10500102: in a file it is a code.
    if "_" in v:
        raise ValueError(f"could not convert string to float: {v!r}")
    return float(v)


def _split_header(f, params):
    first = f.read(params["batch_bytes"])
    nl = first.find(b"\n")
    if nl < 0:
        raise ValueError("the file has no complete header line")
    header = next(csv.reader([first[:nl].decode("utf-8-sig").rstrip("\r")], delimiter=params["delimiter"]))
    return header, first[nl + 1:], len(first)


def _infer(header, sample_lines, delimiter):
    numeric = [True] * len(header)
    seen = [False] * len(header)
    for row in csv.reader(sample_lines, delimiter=delimiter):
        if len(row) != len(header):
            continue
        for i, v in enumerate(row):
            if v != "":
                seen[i] = True
            if numeric[i] and v != "":
                try:
                    _number(v)
                except ValueError:
                    numeric[i] = False
    return [Field(h, NUMBER if num and any_ else STRING) for h, num, any_ in zip(header, numeric, seen)]


def scan(params, ctx):
    f = ctx.open_file(params["path"])
    total = getattr(f, "size", None)
    d = params["delimiter"]
    header, rest, first_len = _split_header(f, params)
    if len(set(header)) != len(header):
        raise ValueError("the header has duplicate column names")
    cut = rest.rfind(b"\n")
    sample = rest[:cut].decode("utf-8", errors="replace").splitlines() if cut >= 0 else []
    full = Schema(_infer(header, sample, d))
    wanted = params["columns"] or header
    unknown = [c for c in wanted if c not in full]
    if unknown:
        raise ValueError(f"columns not in the file: {unknown}. Columns: {header}")
    schema = full.select(wanted)
    idx = {n: header.index(n) for n in wanted}
    num_cols = [n for n in wanted if full[n].type == NUMBER]
    str_cols = [n for n in wanted if full[n].type == STRING]
    missing = np.array(params["missing_values"], dtype=float)

    def parse(block):
        text = block.decode("utf-8")
        cols = {}
        try:
            if num_cols:
                a = np.loadtxt(io.StringIO(text), delimiter=d, dtype=float, usecols=[idx[n] for n in num_cols],
                               ndmin=2, comments=None, quotechar='"')
                for j, n in enumerate(num_cols):
                    cols[n] = a[:, j]
            if str_cols:
                # dtype object, not str: str makes every cell as wide as the longest text of the block (A57)
                s = np.loadtxt(io.StringIO(text), delimiter=d, dtype=object, usecols=[idx[n] for n in str_cols],
                               ndmin=2, comments=None, quotechar='"')
                for j, n in enumerate(str_cols):
                    cols[n] = s[:, j].copy()
        except ValueError:
            cols = _parse_slow(text)
        for n in num_cols:
            a = cols[n]
            if missing.size:
                a = np.where(np.isin(a, missing), np.nan, a)
            cols[n] = a
        for n in str_cols:
            a = cols[n]
            a[a == ""] = None
        return Batch(schema, cols)

    def _parse_slow(text):
        rows = list(csv.reader(io.StringIO(text), delimiter=d))
        rows = [r for r in rows if r]
        for k, r in enumerate(rows):
            if len(r) != len(header):
                raise ValueError(f"a line in this block has {len(r)} fields, the header has {len(header)}: {d.join(r)[:120]!r}")
        cols = {}
        for n in num_cols:
            i = idx[n]
            try:
                cols[n] = np.array([_number(r[i]) if r[i] != "" else np.nan for r in rows], dtype=float)
            except ValueError as e:
                raise ValueError(f"column '{n}' was inferred as number but has a non-numeric value ({e})") from None
        for n in str_cols:
            i = idx[n]
            cols[n] = np.array([r[i] for r in rows], dtype=object)
        return cols

    def batches():
        done = first_len
        buf = rest
        rows = 0
        while True:
            chunk = f.read(params["batch_bytes"])
            if chunk:
                done += len(chunk)
                buf += chunk
                cut = buf.rfind(b"\n")
                if cut < 0:
                    continue
                block, buf = buf[:cut + 1], buf[cut + 1:]
            else:
                block, buf = buf, b""
            if block.strip():
                b = parse(block)
                rows += b.num_rows
                ctx.report(bytes_done=done, bytes_total=total, rows=rows)
                yield b
            if not chunk:
                break
        close = getattr(f, "close", None)
        if close:
            close()

    return schema, batches()
