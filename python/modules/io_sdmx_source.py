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

An SDMX answer for one filtered series is small, so it is read whole.
"""
import csv
import io

from qstudio.table import NUMBER, STRING, Batch, Field, Schema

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
    text = text.lstrip("\ufeff")
    reader = csv.reader(io.StringIO(text))
    try:
        header = next(reader)
    except StopIteration:
        raise ValueError("the SDMX answer is empty") from None
    up = [h.split(":", 1)[0].strip().upper() for h in header]  # "geo: Geopolitical entity" (labels) -> GEO
    if "OBS_VALUE" not in up or "TIME_PERIOD" not in up:
        if text.lstrip().startswith("<"):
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
    raw = list(reader)
    if all_series:
        kept = {i for _, i in keep_idx}
        keep_idx += [(up[i].lower(), i) for i, _ in _varying(header, up, raw, area, t, keep_idx) or [] if i not in kept]
    rows = []
    for r in raw:
        if not r or len(r) < len(header):
            continue
        code = lambda x: x.split(":", 1)[0].strip()  # "NL: Netherlands" (with labels) -> NL
        rows.append([area_code(code(r[area])) if area is not None else "", code(r[t]), year_of(code(r[t])), _number(r[v]), (r[flag].strip() or None) if flag is not None else None,
                     *[r[i].split(":", 1)[0].strip() for _, i in keep_idx]])
    if not all_series:
        _one_series_per_period(header, up, raw, area, t, keep_idx)
    rows.sort(key=lambda x: (x[0], x[1], *[str(y) for y in x[5:]]))
    fields = [Field("ref_area", STRING), Field("period", STRING), Field("year", NUMBER), Field(value, NUMBER), Field(f"{value}_flag", STRING),
              *[Field(n, STRING) for n, _ in keep_idx]]
    return Schema(fields), rows


def _varying(header, up, raw, area, t, keep_idx):
    """The dimensions in which several series for one area and period differ, as
    (column number, codes); None when there is one series per area and period."""
    seen, dup = {}, False
    kept = {i for _, i in keep_idx}
    for r in raw:
        if len(r) < len(header):
            continue
        k = (r[area] if area is not None else "", r[t], *[r[i] for i in kept])
        if k in seen:
            dup = True
            break
        seen[k] = r
    if not dup:
        return None
    dims = [i for i, h in enumerate(up) if h not in META_COLUMNS and i != area and i not in kept]
    varying = []
    for i in dims:
        vals = sorted({r[i] for r in raw if len(r) >= len(header)})
        if len(vals) > 1:
            varying.append((i, vals))
    return varying


def _one_series_per_period(header, up, raw, area, t, keep_idx):
    """Several series for one area and period (a key with a wildcard) would
    multiply rows in a join: say which dimensions vary, so the key can be narrowed."""
    found = _varying(header, up, raw, area, t, keep_idx)
    if found is None:
        return
    varying = [f"{header[i]} ({', '.join(vals[:5])}{'…' if len(vals) > 5 else ''})" for i, vals in found]
    raise ValueError("the answer holds more than one series per area and period; they differ in "
                     + (", ".join(varying) or "attributes only")
                     + ". Narrow the key of this source to one code per dimension, or keep those dimensions (parameter keep).")


def scan_rows(params, ctx):
    """The same for looking at the rows (the Data page, qstudio/rowview.py): every series, told apart by its dimensions."""
    return scan(params, ctx, all_series=True)


def scan(params, ctx, all_series=False):
    f = ctx.open_file(params["path"])
    data = b""
    while True:  # read in blocks: some file objects return at most one block per read
        more = f.read(1 << 20)
        if not more:
            break
        data += more
    close = getattr(f, "close", None)
    if close:
        close()
    schema, rows = read_sdmx_csv(data.decode("utf-8", errors="replace"), params.get("value", "value"), params.get("keep", []), all_series)
    ctx.report(rows=len(rows))

    def batches():
        if rows:
            yield Batch.from_rows(schema, rows)

    return schema, batches()
