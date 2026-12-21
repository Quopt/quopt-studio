// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
//
// A table typed or pasted on the page (owner, 2026-12-21): rows copied from a
// spreadsheet (tabs), CSV (commas) or semicolons, the first row the column
// names. Numbers become numbers (a decimal comma too, when the columns are not
// split by commas), an empty cell is missing. The result is stored in the model
// file (embedded), so it travels with the model and can get variants.
// This module is pure (no DOM): ws.js shows and wires it, the tests run it in Node.

export const MAX_TABLE_ROWS = 5000;

function splitLine(line, sep) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"' && cur === "") q = true;
    else if (ch === sep) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

// Splits quoted fields over line breaks into whole records.
function records(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n"), out = [];
  let buf = null;
  for (const l of lines) {
    buf = buf === null ? l : `${buf}\n${l}`;
    if (((buf.match(/"/g) ?? []).length % 2) === 0) { out.push(buf); buf = null; }
  }
  if (buf !== null) out.push(buf);
  return out.filter((l) => l.trim() !== "");
}

export function guessSeparator(first) {
  const [best, n] = ["\t", ";", ","].map((c) => [c, splitLine(first, c).length]).sort((a, b) => b[1] - a[1])[0];
  return n > 1 ? best : ",";
}

export function cellValue(s, sep) {
  if (s === "") return null;
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return Number(s);
  if (sep !== "," && /^[+-]?\d+,\d+$/.test(s)) return Number(s.replace(",", "."));
  return s;
}

export function parseTableText(text) {
  const recs = records(text);
  if (recs.length < 2) throw new Error("give a row of column names and at least one row of values");
  const sep = guessSeparator(recs[0]);
  const columns = splitLine(recs[0], sep).map((c, i) => c || `column_${i + 1}`);
  if (new Set(columns).size !== columns.length) throw new Error(`column names must differ: ${columns.join(", ")}`);
  const rows = recs.slice(1).map((l, k) => {
    const r = splitLine(l, sep);
    if (r.length > columns.length) throw new Error(`row ${k + 2} has ${r.length} cells, the header ${columns.length}`);
    while (r.length < columns.length) r.push("");
    return r.map((x) => cellValue(x, sep));
  });
  if (rows.length > MAX_TABLE_ROWS) throw new Error(`at most ${MAX_TABLE_ROWS} rows can be stored in a model file; add a larger table as a file`);
  return { columns, rows, separator: sep === "\t" ? "tab" : sep };
}
