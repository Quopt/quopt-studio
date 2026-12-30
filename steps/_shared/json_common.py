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
"""Shared helpers of the JSON sources (io.json_source, io.odata_source, A19):
read a file piece by piece, find the list of records, flatten nested objects into
columns, and type each column."""
import codecs
import json
import re

from source_common import Parts, in_parts, opened

LIST_KEYS = ("value", "data", "results", "items", "records", "rows", "features", "objects", "hits")


def read_text(ctx, path):
    f = ctx.open_file(path)
    data = b""
    while True:  # read in blocks: some file objects return at most one block per read
        more = f.read(1 << 20)
        if not more:
            break
        data += more
    close = getattr(f, "close", None)
    if close:
        close()
    return data.decode("utf-8-sig", errors="replace")


DECODE = json.JSONDecoder().raw_decode
SPACE = re.compile(r"[ \t\n\r]*")


class Odd(Exception):
    """The file is not laid out as the reader of large files expects."""


class List(list):
    """A list of records that is not in memory: its records went to parts."""

    parts = None


class Text:
    """The text of a file, of which only the part around the place we are is held."""

    def __init__(self, f):
        self.f, self.decode = f, codecs.getincrementaldecoder("utf-8-sig")(errors="replace").decode
        self.s, self.at, self.done = "", 0, False

    def more(self):
        """Read on: at least as much again as is held. False at the end of the file."""
        if self.done:
            return False
        got, want = [], max(1 << 20, len(self.s) - self.at)
        while want > 0:
            raw = self.f.read(min(want, 1 << 24))
            want -= len(raw)
            got.append(self.decode(raw, final=not raw))
            if not raw:
                self.done = True
                break
        self.s, self.at = self.s[self.at:] + "".join(got), 0
        return True

    def next(self):
        """The next character that is no white space, "" at the end."""
        while True:
            self.at = SPACE.match(self.s, self.at).end()
            if self.at < len(self.s):
                return self.s[self.at]
            if not self.more():
                return ""

    def take(self, wanted):
        if self.next() != wanted:
            raise Odd
        self.at += 1

    def value(self):
        """One JSON value, whole in memory."""
        self.next()
        while True:
            try:
                v, end = DECODE(self.s, self.at)
                if end < len(self.s) or self.done:  # a number may go on
                    self.at = end
                    return v
            except json.JSONDecodeError:
                pass
            if not self.more():
                raise Odd


def read_records(ctx, path, find, store, flat=True):
    """(Parts of the flattened records, the size of the file). find(document) gives the list of records;
    the lists of the document are not in memory but went to storage while the file was read."""
    f, size = opened(ctx, path)
    try:
        text, found = Text(f), None
        try:
            if text.next() == "":
                raise ValueError("the file is empty")
            line = text.s.find("\n", text.at)
            if line >= 0 and _is_json(text.s[text.at:line]):  # one object per line
                found = _records(_lines(text), store, flat, ctx)
            else:
                doc = _walk(text, 0, store, flat, ctx)
                if text.next() != "":
                    raise Odd
                try:
                    doc = find(doc)
                except ValueError:  # such as a path into a list
                    raise Odd from None
                found = doc.parts if isinstance(doc, List) else None
        except Odd:
            pass
        if found is None:  # one record, or a list deep in the document: the document as one value, which also says what is wrong with it
            f.seek(0)
            found = _records(iter(find(parse(f.read().decode("utf-8-sig", errors="replace")))), store, flat, ctx)
        return found, size
    finally:
        f.close()


def _is_json(s):
    try:
        json.loads(s)
        return True
    except json.JSONDecodeError:
        return False


def _lines(text):
    while text.next():
        end = text.s.find("\n", text.at)
        while end < 0 and text.more():
            end = text.s.find("\n", text.at)
        end = len(text.s) if end < 0 else end
        try:
            yield json.loads(text.s[text.at:end])
        except json.JSONDecodeError:
            raise Odd from None
        text.at = end


def _records(records, store, flat, ctx):
    parts = Parts(store)
    for some in in_parts(records):
        parts.add_records([flatten(r, flat) for r in some])
        ctx.report(rows=parts.num_rows)
    return parts


def _walk(text, depth, store, flat, ctx):
    """The document, with a List for every list that is not inside another one. What is deeper than five objects is read whole."""
    c = text.next()
    if c == "[":
        def items():
            text.take("[")
            if text.next() == "]":
                text.take("]")
                return
            while True:
                yield text.value()
                if text.next() != ",":
                    text.take("]")
                    return
                text.take(",")

        out = List()
        out.parts = _records(items(), store, flat, ctx)
        return out
    if c != "{" or depth > 5:
        return text.value()
    out = {}
    text.take("{")
    if text.next() == "}":
        text.take("}")
        return out
    while True:
        if text.next() != '"':
            raise Odd
        k = text.value()
        text.take(":")
        out[k] = _walk(text, depth + 1, store, flat, ctx)
        if text.next() != ",":
            text.take("}")
            return out
        text.take(",")


def parse(text):
    """A JSON document, or JSON lines (one object per line)."""
    s = text.strip()
    if not s:
        raise ValueError("the file is empty")
    try:
        return json.loads(s)
    except json.JSONDecodeError as e:
        lines = [ln for ln in s.splitlines() if ln.strip()]
        if len(lines) > 1:
            try:
                return [json.loads(ln) for ln in lines]
            except json.JSONDecodeError:
                pass
        raise ValueError(f"this is no valid JSON (line {e.lineno}, column {e.colno}: {e.msg})") from None


def records_at(doc, path):
    """The list of records: at the dotted path, or found (a top-level list, or the one list under a usual key)."""
    if path:
        cur = doc
        for part in path.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            elif isinstance(cur, list) and part.isdigit() and int(part) < len(cur):
                cur = cur[int(part)]
            else:
                keys = ", ".join(list(cur)[:12]) if isinstance(cur, dict) else type(cur).__name__
                raise ValueError(f"record path: '{part}' is not in the JSON there (it holds: {keys})")
        doc = cur
    else:
        for _ in range(3):  # {"d": {"results": [...]}} (OData v2) needs two steps
            if isinstance(doc, list):
                break
            if isinstance(doc, dict):
                hit = next((doc[k] for k in LIST_KEYS if isinstance(doc.get(k), list)), None)
                if hit is None:
                    lists = [v for v in doc.values() if isinstance(v, list)]
                    dicts = [v for v in doc.values() if isinstance(v, dict)]
                    hit = lists[0] if len(lists) == 1 else (dicts[0] if len(dicts) == 1 and not lists else None)
                if hit is None:
                    break
                doc = hit
    if isinstance(doc, dict):
        doc = [doc]
    if not isinstance(doc, list):
        raise ValueError("record path: the JSON there is no list of records; give the path to the list, for example data.items")
    return doc


def flatten(rec, flat=True, prefix="", depth=0, out=None):
    out = {} if out is None else out
    if not isinstance(rec, dict):
        out[prefix or "value"] = rec
        return out
    for k, v in rec.items():
        name = f"{prefix}.{k}" if prefix else str(k)
        if isinstance(v, dict) and flat and depth < 5:
            flatten(v, flat, name, depth + 1, out)
        elif isinstance(v, list) and all(not isinstance(x, (dict, list)) for x in v):
            out[name] = "; ".join("" if x is None else str(x) for x in v)
        elif isinstance(v, (dict, list)):
            out[name] = json.dumps(v, ensure_ascii=False)
        else:
            out[name] = v
    return out
