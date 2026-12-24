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
// What a typed question is, when the model has data and no pipeline yet (owner, 2026-12-24).
// The app looks before it asks the language model, so that a plain question never starts a build recipe:
//   plain      asks what stands in the data: it is answered, and nothing can be built
//   calculate  one statistic of a column: calculated once, the model does not change
//   build      anything else, also when in doubt: the language model may choose a build recipe
// The words per language stand in locales/; no language model is used here.
import { rx } from "../locales/index.js";

const start = (key) => rx(`^(?:{ask_lead}[ ,]*)*{${key}}(?![\\p{L}\\d])`, "iu");
const has = (key) => rx(`(?<![\\p{L}\\d]){${key}}(?![\\p{L}\\d])`, "iu");
const literal = (w) => String(w).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/_/g, "[_ ]");
const inText = (q, w) => new RegExp(`(?<![\\p{L}\\d])${literal(w)}(?:e?s|en)?(?![\\p{L}\\d])`, "iu").test(q);

// tables: {name: {columns: [names], rows: [[…]]}} -> {kind, why}: why in words, for the log and the tool.
export function questionKind(text, tables = {}) {
  const q = String(text ?? "").trim(), asks = start("ask_word").test(q), tells = start("tell_word").test(q), calculates = start("calc_word").test(q);
  const size = q.split(/\s+/).length, all = Object.values(tables).map((t) => ({ columns: t.columns ?? [], rows: (t.rows ?? []).slice(0, 5000) }));
  const is = (kind, why) => ({ kind, why });
  if (/[?!]\s+\S|[\p{L}\p{N})]{3,}\.\s+\S/u.test(q)) return is("build", "more than one sentence describes a situation");
  if ((asks || tells) && rx("(?<![\\p{L}\\d]){first_last}(?![\\p{L}\\d]).{0,12}(?<![\\p{L}\\d]){row_word}(?![\\p{L}\\d])", "iu").test(q)) return is("plain", "asks to see rows");
  if (start("make_word").test(q)) return is("build", "asks for something to be made");
  const column = all.some((t) => t.columns.some((c) => inText(q, c)));
  if (!asks && !tells && !calculates) return is("build", "is no question about the data");
  if (has("statistic").test(q) && column && !has("drawn").test(q)) return is("calculate", "asks for a statistic of a column");
  if (calculates) return is("build", "asks for a calculation that is no statistic of one column");
  if ((has("column_word").test(q) || has("row_word").test(q)) && !has("turn_table").test(q)) return is("plain", "asks for the rows or columns");
  if (has("more_than_lookup").test(q)) return is("build", "asks for more than a look-up");
  if (has("the_data").test(q) && has("about_data").test(q) && !has("data_fault").test(q)) return is("plain", "asks what the data are");
  const numbers = q.match(/\d+/g) ?? [];
  if (numbers.length) { // a number that names one row: a visit, member or order number
    const one = (v) => v.length > 1 && v.every(Number.isInteger) && new Set(v).size === v.length;
    if (all.some((t) => t.columns.some((_, j) => { const v = t.rows.map((r) => r[j]); return one(v) && numbers.some((n) => v.includes(Number(n))); }))) return is("plain", "names a row by its number");
  }
  const cells = new Set(all.flatMap((t) => t.rows.flatMap((r) => r.filter((v) => typeof v === "string" && v.length > 1 && v.length < 60))));
  if ([...cells].some((v) => inText(q, v))) return is("plain", "names something that stands in the data");
  if (tells && column && size <= 5) return is("plain", "asks to list a column");
  if (size <= 8 && has("are_there").test(q) && (rx("^{how_many}\\b").test(q) || (column && rx("^{which_many}\\b").test(q)))) return is("plain", "asks what there is");
  return is("build", "may ask for an analysis");
}
