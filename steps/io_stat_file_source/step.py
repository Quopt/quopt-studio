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
"""io.stat_file_source — read SPSS (.sav, .zsav) and Stata (.dta) files.

SPSS system files are read by our own reader (below), written from the
file layout as PSPP documents it; only the standard library is used (struct
and zlib). Supported: uncompressed, bytecode-compressed and zlib-compressed
(.zsav) files, either byte order, long variable names, very long strings,
variable and value labels, user-missing values (discrete and ranges), the
file's character encoding, and date formats (seconds since 14 October 1582,
written as ISO text). Stata files go through pandas.read_stata (pandas is
loaded on demand).
"""
import datetime as dt
import io
import math
import struct
import zlib

import numpy as np

from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from source_common import Parts, blocks, in_parts, once, opened

SYSMIS = -1.7976931348623157e308
DATE_FORMATS = {20, 23, 24, 28, 29, 30, 38, 39}  # DATE ADATE JDATE MOYR QYR WKYR EDATE SDATE
DATETIME_FORMATS = {22, 41}  # DATETIME YMDHMS
EPOCH = dt.datetime(1582, 10, 14)
CODEPAGES = {65001: "utf-8", 1252: "cp1252", 28591: "latin-1", 2: "cp1252", 3: "cp1252"}


class SavError(ValueError):
    pass


class _R:
    def __init__(self, f):
        self.f, self.e = f, "<"

    def take(self, n):
        s = self.f.read(n)
        if len(s) < n:
            raise SavError("the file ends too early: it is not a complete SPSS file")
        return s

    def i32(self):
        return struct.unpack(self.e + "i", self.take(4))[0]

    def f64(self):
        return struct.unpack(self.e + "d", self.take(8))[0]


def read_sav(data):
    """{'vars': [...], 'rows': [[...]], 'label': str} from the bytes of a .sav or .zsav file."""
    f = open_sav(io.BytesIO(data))
    return {**f, "rows": [r for part in f["rows"] for r in part]}


def open_sav(f):
    """The same from a file object, with the rows in parts: a generator of lists of rows."""
    r = _R(f)
    magic = r.take(4)
    if magic not in (b"$FL2", b"$FL3"):
        raise SavError("this is not an SPSS system file (.sav): it does not start with $FL2")
    r.take(60)
    if struct.unpack("<i", r.take(4))[0] not in (2, 3):
        r.e = ">"
    nominal = r.i32()
    compression = r.i32()
    r.i32()  # weight index
    ncases = r.i32()
    bias = r.f64()
    r.take(17)
    file_label = r.take(64)
    r.take(3)
    raw_vars, value_labels, ext = [], [], {}
    while True:
        rt = r.i32()
        if rt == 2:
            typ, has_label, nmiss, prt, _wrt = r.i32(), r.i32(), r.i32(), r.i32(), r.i32()
            name = r.take(8)
            label = b""
            if has_label:
                n = r.i32()
                label = r.take(n)
                r.take((4 - n % 4) % 4)
            miss = [r.take(8) for _ in range(abs(nmiss))]
            raw_vars.append({"type": typ, "name": name, "label": label, "nmiss": nmiss, "miss": miss, "fmt": (prt >> 16) & 0xFF})
        elif rt == 3:
            n = r.i32()
            labs = []
            for _ in range(n):
                val = r.take(8)
                ln = r.take(1)[0]
                lab = r.take(ln)
                r.take((8 - (ln + 1) % 8) % 8)
                labs.append((val, lab))
            if r.i32() != 4:
                raise SavError("a value-label record is not followed by its variable list")
            idx = [r.i32() for _ in range(r.i32())]
            value_labels.append((labs, idx))
        elif rt == 6:
            r.take(80 * r.i32())
        elif rt == 7:
            sub, size, count = r.i32(), r.i32(), r.i32()
            ext[sub] = r.take(size * count)
        elif rt == 999:
            r.i32()
            break
        else:
            raise SavError(f"unknown record type {rt} in the dictionary: the file may be damaged")
    enc = "cp1252"
    if 20 in ext:
        enc = ext[20].decode("ascii", "replace").strip().lower() or enc
    elif 3 in ext and len(ext[3]) >= 32:
        enc = CODEPAGES.get(struct.unpack(r.e + "8i", ext[3][:32])[7], enc)
    try:
        "".encode(enc)
    except LookupError:
        enc = "cp1252"
    dec = lambda b: b.decode(enc, "replace").rstrip(" \x00")
    if 4 in ext:
        SYS = struct.unpack(r.e + "d", ext[4][:8])[0]
    else:
        SYS = SYSMIS
    # dictionary index (1-based, counting continuation records) -> variable
    variables, by_index = [], {}
    for k, v in enumerate(raw_vars, 1):
        if v["type"] == -1:
            continue
        width = v["type"]
        var = {"short": dec(v["name"]), "name": dec(v["name"]), "label": dec(v["label"]), "width": width,
               "elements": 1 if width == 0 else math.ceil(width / 8), "fmt": v["fmt"], "values": {}, "missing": [], "range": None}
        if width == 0:
            vals = [struct.unpack(r.e + "d", m)[0] for m in v["miss"]]
            if v["nmiss"] < 0:
                var["range"] = (vals[0], vals[1])
                vals = vals[2:]
            var["missing"] = vals
        else:
            var["missing"] = [dec(m) for m in v["miss"]]
        by_index[k] = var
        variables.append(var)
    if 13 in ext:
        for pair in ext[13].decode(enc, "replace").split("\t"):
            if "=" in pair:
                s, l = pair.split("=", 1)
                for var in variables:
                    if var["short"] == s.strip():
                        var["name"] = l.strip()
    for labs, idx in value_labels:
        for i in idx:
            var = by_index.get(i)
            if var is None:
                continue
            for val, lab in labs:
                key = struct.unpack(r.e + "d", val)[0] if var["width"] == 0 else dec(val)
                var["values"][key] = dec(lab)
    # the case data
    if compression == 2:
        r.take(8)
        ztrailer_ofs = struct.unpack(r.e + "q", r.take(8))[0]
        f.seek(ztrailer_ofs)
        r.take(16)
        r.i32()
        places = []
        for _ in range(r.i32()):
            _u, c_ofs = struct.unpack(r.e + "qq", r.take(16))
            places.append((c_ofs, (r.i32(), r.i32())[1]))

        def body():
            for at, size in places:
                f.seek(at)
                yield zlib.decompress(r.take(size))
    else:
        def body():
            while True:
                data = f.read(1 << 20)
                if not data:
                    return
                yield data
    stream = _bytecode(body(), bias, r.e) if compression else _elements(body())
    per_case = sum(v["elements"] for v in variables)
    if nominal not in (-1, per_case):
        pass  # some writers fill this in wrongly; the variable records are what counts
    def cases():
        n, number = 0, struct.Struct(r.e + "d").unpack
        layout = [(var["width"], var["elements"]) for var in variables]
        while ncases < 0 or n < ncases:
            row = []
            try:
                for width, elements in layout:
                    if width == 0:
                        el = next(stream)
                        row.append(None if el is None else number(el)[0])
                    else:
                        row.append(b"".join(b" " * 8 if e is None else e for e in [next(stream) for _ in range(elements)])[:width])
            except StopIteration:
                return
            except RuntimeError as e:  # a StopIteration inside the list
                raise SavError("the file ends too early: it is not a complete SPSS file") from e
            n += 1
            yield row

    joined, _ = _very_long(variables, [], ext.get(14), enc)

    def parts():
        for rows in in_parts(cases()):
            _, rows = _very_long(variables, rows, ext.get(14), enc)
            for j, var in enumerate(joined):
                if var["width"] == 0:
                    for row in rows:
                        if row[j] is not None and (row[j] == SYS or row[j] <= SYSMIS):
                            row[j] = None
                else:
                    for row in rows:
                        row[j] = dec(row[j])
            yield rows

    return {"vars": joined, "rows": parts(), "label": dec(file_label), "encoding": enc}


def _elements(body):
    """The 8-byte elements of an uncompressed case stream."""
    rest = b""
    for data in body:
        data = rest + data
        n = len(data) - len(data) % 8
        for i in range(0, n, 8):
            yield data[i:i + 8]
        rest = data[n:]


def _bytecode(more, bias, e):
    """Elements of a bytecode-compressed case stream: 8 bytes, or None for system-missing. more: the stream in pieces."""
    body, p, n = b"", 0, 0
    number = [struct.pack(e + "d", c - bias) for c in range(256)]
    while True:
        while n - p < 72:  # eight codes and at most eight elements after them
            data = next(more, None)
            if data is None:
                break
            body, p = body[p:] + data, 0
            n = len(body)
        if p + 8 > n:
            return
        codes = body[p:p + 8]
        p += 8
        for c in codes:
            if c == 0:
                continue
            if c == 252:
                return
            if c == 253:
                if p + 8 > n:
                    return
                yield body[p:p + 8]
                p += 8
            elif c == 254:
                yield b" " * 8
            elif c == 255:
                yield None
            else:
                yield number[c]


def _very_long(variables, rows, rec, enc):
    """Join the 255-byte segments of strings longer than 255 (extension record 14)."""
    if not rec:
        return variables, rows
    widths = {}
    for item in rec.decode(enc, "replace").split("\x00"):
        item = item.strip("\t ")
        if "=" in item:
            s, w = item.split("=", 1)
            try:
                widths[s.strip()] = int(w.strip("\x00 \t"))
            except ValueError:
                pass
    keep, j, out_rows = [], 0, [[] for _ in rows]
    while j < len(variables):
        var = variables[j]
        w = widths.get(var["short"])
        if w:
            nseg = (w + 251) // 252
            for k, row in enumerate(rows):
                out_rows[k].append(b"".join(row[j + s][:255] for s in range(nseg))[:w])
            var = dict(var, width=w)
            keep.append(var)
            j += nseg
        else:
            for k, row in enumerate(rows):
                out_rows[k].append(row[j])
            keep.append(var)
            j += 1
    return keep, out_rows


def _date(x, fmt):
    if x is None:
        return None
    try:
        t = EPOCH + dt.timedelta(seconds=x)
    except OverflowError:
        return None
    return t.date().isoformat() if fmt in DATE_FORMATS else t.isoformat(sep=" ")


def _is_user_missing(var, v):
    if v is None:
        return False
    if v in var["missing"]:
        return True
    rg = var["range"]
    return bool(rg) and rg[0] <= v <= rg[1]


def _label_of(values, v):
    if v is None:
        return None
    return values.get(v, values.get(float(v)) if isinstance(v, (int, float)) else None)


def _sav_columns(f, params):
    """[(variable, values, their labels)] of the rows, part by part."""
    lab = params.get("labels", "labels")
    drop_missing = params.get("user_missing", "missing") == "missing"
    for rows in f["rows"]:
        cols = []
        for j, var in enumerate(f["vars"]):
            vals = [row[j] for row in rows]
            if drop_missing and (var["missing"] or var["range"]):
                vals = [None if _is_user_missing(var, v) else v for v in vals]
            if var["width"] == 0 and (var["fmt"] in DATE_FORMATS or var["fmt"] in DATETIME_FORMATS):
                cols.append((var, [_date(v, var["fmt"]) for v in vals], None))
                continue
            labelled = None
            if var["values"] and lab != "codes":
                labelled = [None if v is None else _label_of(var["values"], v) or (_num_text(v) if var["width"] == 0 else v) for v in vals]
            cols.append((var, vals, labelled))
        yield cols


def _num_text(v):
    return str(int(v)) if float(v).is_integer() else repr(v)


def _dictionary_rows(variables, kind):
    out = []
    for v in variables:
        vl = "; ".join(f"{_num_text(k) if isinstance(k, float) else k} = {t}" for k, t in v["values"].items())
        miss = ", ".join(_num_text(m) if isinstance(m, float) else str(m) for m in v["missing"])
        if v.get("range"):
            miss = (f"{_num_text(v['range'][0])} thru {_num_text(v['range'][1])}" + (f", {miss}" if miss else ""))
        out.append([v["name"], v["label"], kind(v), vl, miss])
    return out


def _stata(f, params):
    """(variables, their columns part by part)"""
    import pandas as pd

    keep_missing = params.get("user_missing", "missing") == "keep"
    rd = pd.io.stata.StataReader(f, convert_categoricals=False, convert_missing=keep_missing, chunksize=1 << 14)
    rd.__enter__()
    first = next(rd, None)
    if first is None:
        first = rd.read()
    about = rd.variable_labels(), rd.value_labels(), rd._lbllist if hasattr(rd, "_lbllist") else [""] * len(first.columns)
    variables, cols = _stata_columns(first, about, params)

    def parts():
        yield cols
        for df in rd:
            yield _stata_columns(df, about, params)[1]

    return variables, parts()


def _stata_columns(df, about, params):
    import pandas as pd

    vlabels, value_labels, lbl_of = about
    lab = params.get("labels", "labels")
    keep_missing = params.get("user_missing", "missing") == "keep"
    variables, cols = [], []
    for j, name in enumerate(df.columns):
        s = df[name]
        vmap = value_labels.get(lbl_of[j], {}) if lbl_of[j] else {}
        var = {"name": str(name), "label": vlabels.get(name, ""), "values": {float(k): v for k, v in vmap.items()}, "missing": [], "range": None,
               "width": 0 if pd.api.types.is_numeric_dtype(s) and not keep_missing else (0 if pd.api.types.is_numeric_dtype(s) else 1)}
        if pd.api.types.is_datetime64_any_dtype(s):
            var["width"] = 1
            vals = [None if pd.isna(x) else (x.date().isoformat() if x == x.normalize() else x.isoformat(sep=" ")) for x in s]
            cols.append((var, vals, None))
        elif pd.api.types.is_numeric_dtype(s):
            vals = [None if pd.isna(x) else float(x) for x in s]
            cols.append((var, vals, [None if v is None else _label_of(var["values"], v) or _num_text(v) for v in vals] if var["values"] and lab != "codes" else None))
        else:
            vals = [None if (x is None or (isinstance(x, float) and math.isnan(x))) else (str(x) if not hasattr(x, "string") else None) for x in s]
            if keep_missing and all(v is None or _isnum(v) for v in vals):
                var["width"] = 0
                vals = [None if v is None else float(v) for v in vals]
            else:
                var["width"] = 1
            cols.append((var, vals, None))
        variables.append(var)
    return variables, cols


def _isnum(v):
    try:
        float(v)
        return True
    except ValueError:
        return False


def scan(params, ctx):
    path, lab = params["path"], params.get("labels", "labels")
    variables, size, parts, spss = once(ctx, "statistics", [path, *[params.get(k) for k in ("labels", "user_missing", "read")]], lambda store: _read(params, ctx, store))
    if params.get("read", "data") == "dictionary":
        rows = _dictionary_rows(variables, lambda v: "date" if v.get("fmt") in DATE_FORMATS else "date and time" if v.get("fmt") in DATETIME_FORMATS else "number" if v["width"] == 0 else f"text ({v['width']})" if spss else "text")
        schema = Schema([Field(n, STRING) for n in ("variable", "label", "type", "value_labels", "missing_values")])
        arr = {n: np.array([r[i] for r in rows], dtype=object) for i, n in enumerate(schema.names)}
        ctx.report(bytes_done=size, bytes_total=size, rows=len(rows))
        return schema, iter([Batch(schema, arr)])
    names = [v["name"] for v in variables]
    wanted = params.get("columns") or names
    unknown = [c for c in wanted if c not in names]
    if unknown:
        raise ValueError(f"columns not in the file: {unknown}. Variables: {names}")
    given = {}  # column of the result -> column of the parts
    fields = []
    for name in wanted:
        j = names.index(name)
        labelled = f"{j} label" in parts.kinds
        if not (labelled and lab == "labels"):
            number = variables[j]["width"] == 0 and parts.kinds.get(str(j)) is not False
            fields.append(Field(name, NUMBER if number else STRING))
            given[name] = str(j)
        if labelled:
            into = name if lab == "labels" else f"{name}_label"
            fields.append(Field(into, STRING))
            given[into] = f"{j} label"
    schema = Schema(fields)
    return schema, blocks(ctx, parts, schema, max(1, int(params.get("batch_rows", 50000))), size, given)


def _read(params, ctx, store):
    """(variables, size of the file, Parts with the columns numbered, whether it is an SPSS file)"""
    path = params["path"]
    f, size = opened(ctx, path)
    low, start = path.lower(), f.read(4)
    f.seek(0)
    spss = low.endswith((".sav", ".zsav")) or start in (b"$FL2", b"$FL3")
    if spss:
        sav = open_sav(f)
        variables, cols = sav["vars"], _sav_columns(sav, params)
    elif low.endswith(".dta"):
        variables, cols = _stata(f, params)
    else:
        raise ValueError(f"'{path}' is not an SPSS (.sav, .zsav) or Stata (.dta) file")
    parts = Parts(store, lambda v: _num_text(v) if isinstance(v, float) else v)
    if params.get("read", "data") != "dictionary":
        for some in cols:
            n = len(some[0][1]) if some else 0
            parts.add({k: v for j, (_, vals, labelled) in enumerate(some) for k, v in ((str(j), vals), (f"{j} label", labelled)) if v is not None}, n)
            ctx.report(rows=parts.num_rows)
    for j, v in enumerate(variables):
        parts.kinds.setdefault(str(j), None)
        if spss and v["values"] and params.get("labels", "labels") != "codes" and not (v["width"] == 0 and (v["fmt"] in DATE_FORMATS or v["fmt"] in DATETIME_FORMATS)):
            parts.kinds.setdefault(f"{j} label", None)
    f.close()
    return variables, size, parts, spss
