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
"""io.sdmx_source: read an SDMX-CSV answer of a statistical institute (kind `source`).

ROADMAP 7p, ADR-0032. Eurostat, the OECD and the ILO all deliver SDMX-CSV,
but name their columns differently (Eurostat `geo`, the others `REF_AREA`),
use different country codes (Eurostat two letters, with EL for Greece; the
others three letters) and different header styles (SDMX-CSV 1.0 starts with
DATAFLOW, 2.0 with STRUCTURE, STRUCTURE_ID, ACTION). This step reads the file
and gives one shape for every institute, so tables of different sources can
be joined:

    ref_area   ISO 3166 alpha-3 code (aggregates such as EU27_2020 stay as they are)
    period     the period as the source writes it (2023, 2023-Q1, 2023-05)
    year       the year of the period, as a number
    <value>    OBS_VALUE, as a number (the name is the `value` parameter)
    <value>_flag   the observation flag or status, when the source gives one
    plus the dimension columns named in `keep`, lower case.

The rows are read one by one and go into the storage of the run, which also puts
them in order of area and period.
"""
import csv
import io

import numpy as np

from qstudio.store import Store
from qstudio.table import NUMBER, STRING, Batch, Field, Schema
from source_common import in_parts, once, opened

# Two-letter codes as Eurostat writes them (ISO 3166 alpha-2, except EL and UK).
ISO2_TO_ISO3 = {
    "AT": "AUT", "BE": "BEL", "BG": "BGR", "CY": "CYP", "CZ": "CZE", "DE": "DEU", "DK": "DNK", "EE": "EST",
    "EL": "GRC", "GR": "GRC", "ES": "ESP", "FI": "FIN", "FR": "FRA", "HR": "HRV", "HU": "HUN", "IE": "IRL",
    "IT": "ITA", "LT": "LTU", "LU": "LUX", "LV": "LVA", "MT": "MLT", "NL": "NLD", "PL": "POL", "PT": "PRT",
    "RO": "ROU", "SE": "SWE", "SI": "SVN", "SK": "SVK", "IS": "ISL", "LI": "LIE", "NO": "NOR", "CH": "CHE",
    "UK": "GBR", "GB": "GBR", "ME": "MNE", "MK": "MKD", "AL": "ALB", "RS": "SRB", "TR": "TUR", "BA": "BIH",
    "XK": "XKX", "UA": "UKR", "MD": "MDA", "GE": "GEO", "US": "USA", "JP": "JPN", "CA": "CAN", "AU": "AUS",
    "NZ": "NZL", "KR": "KOR", "MX": "MEX", "CL": "CHL", "CO": "COL", "CR": "CRI", "IL": "ISR", "IN": "IND",
    "CN": "CHN", "BR": "BRA", "ZA": "ZAF",
}
AREA_COLUMNS = ("REF_AREA", "GEO", "COUNTRY", "REGION")  # REGION: ABS
FLAG_COLUMNS = ("OBS_FLAG", "OBS_STATUS")
META_COLUMNS = {"DATAFLOW", "STRUCTURE", "STRUCTURE_ID", "STRUCTURE_NAME", "ACTION", "LAST UPDATE", "LAST_UPDATE",
                "TIME_PERIOD", "OBS_VALUE", *FLAG_COLUMNS}


def area_code(code):
    c = (code or "").strip()
    return ISO2_TO_ISO3.get(c.upper(), c) if len(c) == 2 else c


def year_of(period):
    p = (period or "").strip()
    return float(p[:4]) if len(p) >= 4 and p[:4].isdigit() else None


def _number(v):
    v = (v or "").strip()
    if v in ("", "NaN", "nan", ":"):
        return None
    try:
        return float(v)
    except ValueError:
        return None


def read_sdmx_csv(text, value="value", keep=(), all_series=False):
    """(schema, rows) in the common shape, from the text of an SDMX-CSV answer.
    all_series: several series per area and period are no error; the dimensions they differ in are kept."""
    out = read_lines(io.StringIO(text.lstrip("\ufeff")), Store(), value, keep, all_series).table()
    return out.schema, [[None if v != v else v for v in r] for r in zip(*[out[n].tolist() for n in out.schema.names])]


def _code(x):
    return x.split(":", 1)[0].strip()  # "NL: Netherlands" (with labels) -> NL


def read_lines(lines, store, value="value", keep=(), all_series=False):
    """The same from the lines of the file, as rows in the storage of the run."""
    first = next(lines, None)
    if first is None:
        raise ValueError("the SDMX answer is empty")

    def again():
        yield first
        yield from lines

    reader = csv.reader(again())
    header = next(reader)
    up = [h.split(":", 1)[0].strip().upper() for h in header]  # "geo: Geopolitical entity" (labels) -> GEO
    if "OBS_VALUE" not in up or "TIME_PERIOD" not in up:
        while not first.strip():
            first = next(lines, "<")
        if first.lstrip().startswith("<"):
            raise ValueError("the source answered with XML, not SDMX-CSV; check the format in the source profile")
        raise ValueError(f"not an SDMX-CSV answer: no TIME_PERIOD and OBS_VALUE columns (columns: {header[:12]})")
    area = next((up.index(c) for c in AREA_COLUMNS if c in up), None)
    # A series without an area (the ECB's exchange rates) gets an empty ref_area (A10).
    t, v = up.index("TIME_PERIOD"), up.index("OBS_VALUE")
    flag = next((up.index(c) for c in FLAG_COLUMNS if c in up), None)
    keep_idx = []
    for k in keep:
        if k.upper() not in up:
            raise ValueError(f"column {k!r} is not in the SDMX answer; dimensions: {[h for h in up if h not in META_COLUMNS]}")
        keep_idx.append((k.lower(), up.index(k.upper())))
    kept = list(dict.fromkeys(i for _, i in keep_idx))
    dims = [i for i, h in enumerate(up) if h not in META_COLUMNS and i != area and i not in kept]  # the dimensions series may differ in
    codes, series = {i: set() for i in dims}, store.key_table([STRING] * (2 + len(kept)), ["sum"])
    own = kept + (dims if all_series else [])
    raw = store.keep(Schema([Field("ref_area", STRING), Field("period", STRING), Field("year", NUMBER), Field("value", NUMBER), Field("flag", STRING), *[Field(str(i), STRING) for i in own]]))

    def text(a, fn):
        """fn once per different value of a column of texts."""
        of = {x: fn(x) for x in set(a)}
        return np.array([of[x] for x in a], dtype=object)

    for part in in_parts(r for r in reader if len(r) >= len(header)):
        cols, n = list(zip(*[r[:len(header)] for r in part])), len(part)
        areas, blank = cols[area] if area is not None else [""] * n, [""] * n
        series.add([np.array(a, dtype=object) for a in (areas, cols[t], *[cols[i] for i in kept])], [np.ones(n)])
        for i in dims:
            codes[i].update(cols[i])
        period = text(cols[t], _code)
        year, number = text(period.tolist(), year_of), np.array([_number(x) for x in cols[v]], dtype=float)
        raw.add(Batch(raw.schema, {"ref_area": text(areas, lambda x: area_code(_code(x))) if area is not None else np.array(blank, dtype=object), "period": period, "year": year.astype(float), "value": number,
                                   "flag": text(cols[flag], lambda x: x.strip() or None) if flag is not None else np.full(n, None, dtype=object), **{str(i): text(cols[i], _code) for i in own}}))
    varying = [(i, sorted(codes[i])) for i in dims if len(codes[i]) > 1] if any((n > 1).any() for (n,) in series.unordered()) else None
    if varying is not None and not all_series:
        # Several series for one area and period (a key with a wildcard) would
        # multiply rows in a join: say which dimensions vary, so the key can be narrowed.
        said = [f"{header[i]} ({', '.join(vals[:5])}{'…' if len(vals) > 5 else ''})" for i, vals in varying]
        raise ValueError("the answer holds more than one series per area and period; they differ in "
                         + (", ".join(said) or "attributes only")
                         + ". Narrow the key of this source to one code per dimension, or keep those dimensions (parameter keep).")
    keep_idx += [(up[i].lower(), i) for i, _ in varying or []] if all_series else []
    names = {"ref_area": "ref_area", "period": "period", "year": "year", value: "value", f"{value}_flag": "flag", **{n: str(i) for n, i in keep_idx}}
    order = store.sorter(raw.schema, ["ref_area", "period", *dict.fromkeys(str(i) for _, i in keep_idx)])
    for b in raw:
        order.add(b)
    raw.drop()
    out = store.keep(Schema([Field(n, raw.schema[c].type) for n, c in names.items()]))
    for b in order.blocks():
        out.add(Batch(out.schema, {n: b[c] for n, c in names.items()}))
    return out


def scan_rows(params, ctx):
    """The same for looking at the rows (the Data page, qstudio/rowview.py): every series, told apart by its dimensions."""
    return scan(params, ctx, all_series=True)


def scan(params, ctx, all_series=False):
    def read(store):
        f, _ = opened(ctx, params["path"])
        with io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace", newline="\n") as lines:
            return read_lines(lines, store, params.get("value", "value"), params.get("keep", []), all_series)

    rows = once(ctx, "sdmx", [params["path"], params.get("value"), params.get("keep"), all_series], read)
    ctx.report(rows=rows.num_rows)
    return rows.schema, iter(rows)
