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
"""Read and write Excel workbooks (.xlsx, Office Open XML) with the standard
library only (A6, ADR-0025: no third-party package, so nothing to check
against dual licensing).

An .xlsx file is a zip of XML parts. Reading takes the cell values of one
sheet: numbers, text (shared or inline), booleans (as 1 and 0), formulas by
their last computed value (Excel stores it next to the formula), and dates
as ISO text ("2024-03-31", or "2024-03-31 14:05:00" with a time) when the
cell's number format is a date format. Errors (#N/A, #DIV/0!) become
missing. Formatting, merged cells and charts are ignored.

Writing makes one or more sheets from tables: a bold header row that stays
in view, numbers as numbers, text as inline strings, missing values as empty
cells. The zip entries carry a fixed date, so the same tables always give the
same bytes (a stable fingerprint, ADR-0007).
"""
import io
import math
import re
import zipfile
from datetime import datetime, timedelta
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "rel": "http://schemas.openxmlformats.org/package/2006/relationships"}
CELL, VALUE, SHEET_DATA = (f"{{{NS['m']}}}{t}" for t in ("c", "v", "sheetData"))
MAX_ROWS = 1_048_576  # rows in one Excel sheet, header included
MAX_COLS = 16_384
BUILTIN_DATE_FORMATS = set(range(14, 23)) | {45, 46, 47}
_EPOCH = datetime(1899, 12, 30)  # Excel's day 0 (with the 1900 leap-year bug folded in)


class XlsxError(ValueError):
    pass


# ---------------------------------------------------------------- reading
def _col_index(ref):
    """'C7' -> 2 (0-based column)."""
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + (ord(ch.upper()) - 64)
        else:
            break
    return n - 1


def _text(el):
    """All text of a string item, rich text runs included, phonetic runs left out."""
    if el is None:
        return ""
    t = el.find("m:t", NS)
    if t is not None and not el.findall("m:r", NS):
        return t.text or ""
    return "".join(r.findtext("m:t", default="", namespaces=NS) for r in el.findall("m:r", NS))


def _is_date_format(code):
    code = re.sub(r'"[^"]*"|\[[^\]]*\]|\\.', "", code or "").lower()
    return bool(re.search(r"[dmyhs]", code)) and "general" not in code


def _date_text(serial, with_time):
    try:
        d = _EPOCH + timedelta(days=float(serial))
    except (OverflowError, ValueError):
        return None
    if with_time and (d.hour or d.minute or d.second):
        return d.strftime("%Y-%m-%d %H:%M:%S")
    return d.strftime("%Y-%m-%d")


def sheet_names(data):
    """The sheet names of a workbook, in workbook order."""
    with _open(data) as z:
        return [s["name"] for s in _sheets(z)]


def _open(data):
    try:
        return zipfile.ZipFile(io.BytesIO(data) if isinstance(data, (bytes, bytearray)) else data)
    except zipfile.BadZipFile:
        raise XlsxError("this is not an .xlsx workbook (an old .xls file? Save it as .xlsx in Excel first)") from None


def _sheets(z):
    try:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    except KeyError:
        raise XlsxError("the workbook has no xl/workbook.xml: not an Excel .xlsx file") from None
    target = {r.get("Id"): r.get("Target") for r in rels.findall("rel:Relationship", NS)}
    out = []
    for s in wb.findall("m:sheets/m:sheet", NS):
        t = target.get(s.get(f"{{{NS['r']}}}id"), "")
        path = t.lstrip("/") if t.startswith("/") else "xl/" + t
        out.append({"name": s.get("name"), "path": path})
    return out


def _date_styles(z):
    """Indices of cell styles (the s attribute) whose number format is a date."""
    try:
        st = ET.fromstring(z.read("xl/styles.xml"))
    except KeyError:
        return set(), set()
    custom = {int(f.get("numFmtId")): f.get("formatCode") for f in st.findall("m:numFmts/m:numFmt", NS)}
    dates, times = set(), set()
    for i, xf in enumerate(st.findall("m:cellXfs/m:xf", NS)):
        fid = int(xf.get("numFmtId", "0"))
        code = custom.get(fid)
        if fid in BUILTIN_DATE_FORMATS or (code is not None and _is_date_format(code)):
            dates.add(i)
            if fid in (22, 45, 46, 47) or (code and re.search(r"h|s", re.sub(r'"[^"]*"|\[[^\]]*\]', "", code.lower()))):
                times.add(i)
    return dates, times


def read_sheet(data, sheet=""):
    """The cells of one sheet as a list of rows (lists), short rows padded with
    None. `sheet` is a name or "" for the first sheet. Values are float, str or
    None."""
    rows = list(iter_sheet(data, sheet))
    width = max(map(len, rows), default=0)
    return [row + [None] * (width - len(row)) for row in rows]


def iter_sheet(data, sheet=""):
    """The rows of one sheet one by one, front to back, as lists as long as their last cell."""
    with _open(data) as z:
        sheets = _sheets(z)
        if not sheets:
            raise XlsxError("the workbook has no sheets")
        if sheet:
            found = [s for s in sheets if s["name"] == sheet] or [s for s in sheets if s["name"].casefold() == str(sheet).casefold()]
            if not found:
                raise XlsxError(f"no sheet {sheet!r} in the workbook. Sheets: {[s['name'] for s in sheets]}")
            info = found[0]
        else:
            info = sheets[0]
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            with z.open("xl/sharedStrings.xml") as f:
                shared = [_text(si) for si in _elements(f, "si")]
        dates, times = _date_styles(z)
        n = 0
        with z.open(info["path"]) as f:
            for el in _elements(f, "row"):
                r = int(el.get("r", n + 1)) - 1
                while n < r:
                    n += 1
                    yield []
                cells = []
                for c in el:
                    if c.tag != CELL:
                        continue
                    ref = c.get("r")
                    j = _col_index(ref) if ref else len(cells)
                    while len(cells) < j:
                        cells.append(None)
                    t = c.get("t", "n")
                    v = next((x.text or "" for x in c if x.tag == VALUE), None)
                    if t == "s":
                        val = shared[int(v)] if v is not None and int(v) < len(shared) else None
                    elif t == "inlineStr":
                        val = _text(c.find("m:is", NS))
                    elif t == "str":
                        val = v if v is not None else None
                    elif t == "b":
                        val = None if v is None else float(v == "1")
                    elif t == "e" or v is None:
                        val = None
                    else:
                        val = float(v)
                        s = int(c.get("s", "0"))
                        if s in dates:
                            val = _date_text(val, s in times)
                    cells.append(val)
                n += 1
                yield cells


def _elements(f, name):
    """The elements with this name one by one; what was read is let go."""
    root, tag = None, f"{{{NS['m']}}}{name}"
    for event, el in ET.iterparse(f, events=("start", "end")):
        if root is None:
            root = el
        elif event == "end" and el.tag == tag:
            yield el
            el.clear()
            for part in root:  # sheetData keeps an empty element per row otherwise
                part.clear() if part.tag == SHEET_DATA else None
            if name == "si":
                root.clear()


# ---------------------------------------------------------------- writing
def _ref(j):
    s = ""
    j += 1
    while j:
        j, r = divmod(j - 1, 26)
        s = chr(65 + r) + s
    return s


_BAD_XML = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _cell(ref, v, style=""):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return ""
    if isinstance(v, bool):
        return f'<c r="{ref}"{style} t="b"><v>{int(v)}</v></c>'
    if isinstance(v, (int, float)):
        if math.isinf(v):
            return ""
        f = float(v)
        return f'<c r="{ref}"{style}><v>{int(f) if f.is_integer() and abs(f) < 1e15 else repr(f)}</v></c>'
    text = _BAD_XML.sub("", str(v))
    sp = ' xml:space="preserve"' if text != text.strip() else ""
    return f'<c r="{ref}"{style} t="inlineStr"><is><t{sp}>{escape(text)}</t></is></c>'


def clean_sheet_name(name, taken=()):
    n = re.sub(r"[\[\]:*?/\\]", " ", str(name or "Sheet")).strip().strip("'")[:31] or "Sheet"
    base, k = n, 2
    while n.casefold() in {t.casefold() for t in taken}:
        suffix = f" ({k})"
        n, k = base[:31 - len(suffix)] + suffix, k + 1
    return n


class Workbook:
    """An .xlsx file made row by row: the sheets in order, each with add(rows) as often as needed."""

    def __init__(self, names):
        if not names:
            raise XlsxError("a workbook needs at least one sheet")
        self.given, self.names, self.at = list(names), [], -1
        for name in names:
            self.names.append(clean_sheet_name(name, self.names))
        self.buf = io.BytesIO()
        self.zip = zipfile.ZipFile(self.buf, "w", zipfile.ZIP_DEFLATED)
        self.part = None
        names = self.names

        def put(path, text):
            self.zip.writestr(self._info(path), text.encode("utf-8"))

        sheet_types = "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(len(names)))
        put("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
            f'{sheet_types}</Types>')
        put("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>')
        put("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<workbook xmlns="{NS["m"]}" xmlns:r="{NS["r"]}"><sheets>'
            + "".join(f'<sheet name="{escape(n, {chr(34): "&quot;"})}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(names))
            + "</sheets></workbook>")
        put("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(names)))
            + f'<Relationship Id="rId{len(names) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
            "</Relationships>")
        put("xl/styles.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<styleSheet xmlns="{NS["m"]}">'
            '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
            '</styleSheet>')

    @staticmethod
    def _info(path):
        info = zipfile.ZipInfo(path, date_time=(1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        return info

    def sheet(self, cols):
        """Start the next sheet, with its header."""
        self._end()
        self.at += 1
        if len(cols) > MAX_COLS:
            raise XlsxError(f"sheet {self.given[self.at]!r} has {len(cols):,} columns; Excel allows {MAX_COLS:,}")
        self.rows, self.refs = 0, [_ref(j) for j in range(len(cols))]
        self.part = self.zip.open(self._info(f"xl/worksheets/sheet{self.at + 1}.xml"), "w", force_zip64=False)
        self.part.write((f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="{NS["m"]}">'
                         '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                         '<sheetData><row r="1">' + "".join(_cell(f"{r}1", None if c is None else str(c), ' s="1"') for r, c in zip(self.refs, cols)) + "</row>").encode("utf-8"))

    def add(self, rows):
        k = self.rows + 2
        self.rows += len(rows)
        if self.rows + 1 > MAX_ROWS:
            return  # finish() tells how many there were
        refs = self.refs
        self.part.write("".join([f'<row r="{i}">' + "".join([_cell(f"{r}{i}", v) for r, v in zip(refs, row)]) + "</row>" for i, row in enumerate(rows, k)]).encode("utf-8"))

    def _end(self):
        if self.part is None:
            return
        self.part.write(b"</sheetData></worksheet>")
        self.part.close()
        self.part = None
        if self.rows + 1 > MAX_ROWS:
            raise XlsxError(f"sheet {self.given[self.at]!r} has {self.rows:,} rows; one Excel sheet holds at most {MAX_ROWS - 1:,} rows below the header")

    def finish(self):
        """The bytes of the file."""
        self._end()
        self.zip.close()
        return self.buf.getvalue()


def write_workbook(sheets):
    """Bytes of an .xlsx file. `sheets` is a list of (name, columns, rows):
    columns a list of header names, rows a list of row lists."""
    book = Workbook([name for name, _, _ in sheets])
    for _, cols, rows in sheets:
        book.sheet(cols)
        book.add(rows)
    return book.finish()
