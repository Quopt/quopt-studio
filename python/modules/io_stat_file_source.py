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

SYSMIS = -1.7976931348623157e308
DATE_FORMATS = {20, 23, 24, 28, 29, 30, 38, 39}  # DATE ADATE JDATE MOYR QYR WKYR EDATE SDATE
DATETIME_FORMATS = {22, 41}  # DATETIME YMDHMS
EPOCH = dt.datetime(1582, 10, 14)
CODEPAGES = {65001: "utf-8", 1252: "cp1252", 28591: "latin-1", 2: "cp1252", 3: "cp1252"}


class SavError(ValueError):
    pass


class _R:
    def __init__(self, b):
        self.b, self.p, self.e = b, 0, "<"

    def take(self, n):
        if self.p + n > len(self.b):
            raise SavError("the file ends too early: it is not a complete SPSS file")
        s = self.b[self.p:self.p + n]
        self.p += n
        return s

    def i32(self):
        return struct.unpack(self.e + "i", self.take(4))[0]

    def f64(self):
        return struct.unpack(self.e + "d", self.take(8))[0]


def read_sav(data):
    """{'vars': [...], 'rows': [[...]], 'label': str} from the bytes of a .sav or .zsav file."""
    r = _R(data)
    magic = r.take(4)
    if magic not in (b"$FL2", b"$FL3"):
        raise SavError("this is not an SPSS system file (.sav): it does not start with $FL2")
    r.take(60)
    if struct.unpack("<i", data[64:68])[0] not in (2, 3):
        r.e = ">"
    r.i32()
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
        zr = _R(data)
        zr.e, zr.p = r.e, r.p
        zr.take(8)
        ztrailer_ofs = struct.unpack(r.e + "q", zr.take(8))[0]
        zr.take(8)
        tr = _R(data)
        tr.e, tr.p = r.e, ztrailer_ofs
        tr.take(16)
        tr.i32()
        nblocks = tr.i32()
        parts = []
        for _ in range(nblocks):
            _u, c_ofs = struct.unpack(r.e + "qq", tr.take(16))
            _us, c_size = tr.i32(), tr.i32()
            parts.append(zlib.decompress(data[c_ofs:c_ofs + c_size]))
        body = b"".join(parts)
        stream = _bytecode(body, bias, r.e)
    elif compression == 1:
        stream = _bytecode(data[r.p:], bias, r.e)
    else:
        body = data[r.p:]
        stream = (body[i:i + 8] for i in range(0, len(body) - len(body) % 8, 8))
    per_case = sum(v["elements"] for v in variables)
    if nominal not in (-1, per_case):
        pass  # some writers fill this in wrongly; the variable records are what counts
    rows = []
    it = iter(stream)
    while ncases < 0 or len(rows) < ncases:
        row = []
        try:
            for var in variables:
                if var["width"] == 0:
                    el = next(it)
                    row.append(None if el is None else struct.unpack(r.e + "d", el)[0])
                else:
                    els = [next(it) for _ in range(var["elements"])]
                    row.append(b"".join(b" " * 8 if e is None else e for e in els))
        except StopIteration:
            break
        rows.append(row)
    for j, var in enumerate(variables):
        if var["width"]:
            for row in rows:
                row[j] = row[j][:var["width"]]
    variables, rows = _very_long(variables, rows, ext.get(14), enc)
    for j, var in enumerate(variables):
        if var["width"] == 0:
            for row in rows:
                if row[j] is not None and (row[j] == SYS or row[j] <= SYSMIS):
                    row[j] = None
        else:
            for row in rows:
                row[j] = dec(row[j])
    return {"vars": variables, "rows": rows, "label": dec(file_label), "encoding": enc}


def _bytecode(body, bias, e):
    """Elements of a bytecode-compressed case stream: 8 bytes, or None for system-missing."""
    p, n = 0, len(body)
    while p + 8 <= n:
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
                yield struct.pack(e + "d", c - bias)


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


def _sav_columns(data, params):
    f = read_sav(data)
    lab = params.get("labels", "labels")
    drop_missing = params.get("user_missing", "missing") == "missing"
    cols = []
    for j, var in enumerate(f["vars"]):
        vals = [row[j] for row in f["rows"]]
        if drop_missing:
            vals = [None if _is_user_missing(var, v) else v for v in vals]
        if var["width"] == 0 and (var["fmt"] in DATE_FORMATS or var["fmt"] in DATETIME_FORMATS):
            cols.append((var, [_date(v, var["fmt"]) for v in vals], None))
            continue
        labelled = None
        if var["values"] and lab != "codes":
            labelled = [None if v is None else _label_of(var["values"], v) or (_num_text(v) if var["width"] == 0 else v) for v in vals]
        cols.append((var, vals, labelled))
    return f, cols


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


def _stata(data, params):
    import pandas as pd

    lab = params.get("labels", "labels")
    keep_missing = params.get("user_missing", "missing") == "keep"
    with pd.io.stata.StataReader(io.BytesIO(data), convert_categoricals=False, convert_missing=keep_missing) as rd:
        df = rd.read()
        vlabels = rd.variable_labels()
        value_labels = rd.value_labels()
        lbl_of = rd._lbllist if hasattr(rd, "_lbllist") else [""] * len(df.columns)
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
    path = params["path"]
    f = ctx.open_file(path)
    data = f.read()
    close = getattr(f, "close", None)
    if close:
        close()
    low = path.lower()
    if low.endswith((".sav", ".zsav")) or data[:4] in (b"$FL2", b"$FL3"):
        kind = "SPSS"
        _, cols = _sav_columns(data, params)
        variables = [c[0] for c in cols]
    elif low.endswith(".dta"):
        kind = "Stata"
        variables, cols = _stata(data, params)
    else:
        raise ValueError(f"'{path}' is not an SPSS (.sav, .zsav) or Stata (.dta) file")
    if params.get("read", "data") == "dictionary":
        rows = _dictionary_rows(variables, lambda v: "date" if v.get("fmt") in DATE_FORMATS else "date and time" if v.get("fmt") in DATETIME_FORMATS else "number" if v["width"] == 0 else f"text ({v['width']})" if kind == "SPSS" else "text")
        schema = Schema([Field(n, STRING) for n in ("variable", "label", "type", "value_labels", "missing_values")])
        arr = {n: np.array([r[i] for r in rows], dtype=object) for i, n in enumerate(schema.names)}
        ctx.report(bytes_done=len(data), bytes_total=len(data), rows=len(rows))
        return schema, iter([Batch(schema, arr)])
    wanted = params.get("columns") or [v["name"] for v in variables]
    names = [v["name"] for v in variables]
    unknown = [c for c in wanted if c not in names]
    if unknown:
        raise ValueError(f"columns not in the file: {unknown}. Variables: {names}")
    lab = params.get("labels", "labels")
    fields, arrays = [], {}
    for name in wanted:
        var, vals, labelled = cols[names.index(name)]
        is_num = var["width"] == 0 and (not vals or all(v is None or isinstance(v, float) for v in vals))
        if labelled is not None and lab == "labels":
            fields.append(Field(name, STRING))
            arrays[name] = np.array(labelled, dtype=object)
            continue
        if is_num:
            fields.append(Field(name, NUMBER))
            arrays[name] = np.array([np.nan if v is None else v for v in vals], dtype=float)
        else:
            fields.append(Field(name, STRING))
            arrays[name] = np.array(vals, dtype=object)
        if labelled is not None and lab == "both":
            fields.append(Field(f"{name}_label", STRING))
            arrays[f"{name}_label"] = np.array(labelled, dtype=object)
    schema = Schema(fields)
    total = len(next(iter(arrays.values()))) if arrays else 0
    size = max(1, int(params.get("batch_rows", 50000)))

    def batches():
        for start in range(0, max(total, 1), size):
            end = min(total, start + size)
            ctx.report(bytes_done=int(len(data) * end / max(total, 1)), bytes_total=len(data), rows=end)
            yield Batch(schema, {n: a[start:end] for n, a in arrays.items()})

    return schema, batches()
