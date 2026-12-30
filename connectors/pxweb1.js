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
// The connector pxweb1: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { enc, code, need, tooMany } from "./common.js";
import { datasetOf, wholeAnswer, variablesOf } from "../workspace/jsonstat.js";
import { dimensionTitles } from "../workspace/column-names.js";

const pxPath = (id) => String(id).split("/").map(enc).join("/");
// A JSON-stat answer as columns and rows (a missing figure stays empty, its reason goes in status).
function statRows(js) {
  js = datasetOf(js);
  const vars = variablesOf(js), size = vars.map((v) => v.codes.length), total = size.reduce((a, b) => a * b, 1), pos = size.map(() => 0), rows = [];
  wholeAnswer(js, total);
  for (let i = 0; i < total; i++) {
    let rest = i;
    for (let k = size.length - 1; k >= 0; k--) { pos[k] = rest % size[k]; rest = Math.floor(rest / size[k]); }
    rows.push([...vars.flatMap((v, k) => [v.codes[pos[k]].id, v.codes[pos[k]].title]), js.value?.[i] ?? "", js.status?.[i] ?? ""]);
  }
  return { columns: [...vars.flatMap((v) => [v.id, `${v.id}_title`]), "value", "status"], rows };
}
const PX_CELLS = 50000; // per question; a larger choice is asked for in parts

export const pxweb1 = {
  async search(o, words, io) {
    const r = await io.json(`${o.base}?${words ? `query=${enc(words)}&filter=title` : "query=*&filter=*"}`); // * and *: every table
    return (Array.isArray(r) ? r : []).map((x) => ({ id: `${x.path}/${x.id}`.replace(/^\/+/, ""), label: x.title, ...(x.published ? { updated: x.published } : {}) }));
  },
  async table(o, id, io) {
    const t = await io.json(`${o.base}/${pxPath(id)}`);
    need(Array.isArray(t?.variables), `${o.name} has no table '${id}'`);
    return { title: t.title, vars: t.variables.map((v) => ({ id: v.code, title: v.text ?? v.code, codes: v.values.map((c, i) => code(c, v.valueTexts?.[i])) })) };
  },
  async rows(o, ref, io) {
    const t = await this.table(o, ref.table, io);
    for (const k of Object.keys(ref.filter ?? {})) need(t.vars.some((v) => v.id === k), `this table has no variable '${k}'; it has ${t.vars.map((v) => v.id).join(", ")}`);
    const chosen = t.vars.map((v) => { const all = v.codes.map((c) => c.id), want = ref.filter?.[v.id] ?? all, no = want.filter((c) => !all.includes(c)); need(!no.length, `${v.id} has no code ${no.join(", ")}`); return want; });
    const cells = chosen.reduce((a, c) => a * c.length, 1);
    tooMany(cells);
    // The longest variable is cut in parts when the choice is larger than one question may be.
    const cut = chosen.reduce((m, c, i) => (c.length > chosen[m].length ? i : m), 0), size = Math.max(1, Math.floor(PX_CELLS / (cells / chosen[cut].length))), out = [];
    let columns;
    for (let i = 0; i < chosen[cut].length; i += size) {
      const query = t.vars.map((v, k) => ({ code: v.id, selection: { filter: "item", values: k === cut ? chosen[k].slice(i, i + size) : chosen[k] } }));
      const got = statRows(await io.json(`${o.base}/${pxPath(ref.table)}`, { method: "POST", body: JSON.stringify({ query, response: { format: o.format } }) }));
      columns ??= got.columns;
      for (const r of got.rows) out.push(r);
    }
    return { columns, rows: out, version: await this.version(o, ref, io).catch(() => null), titles: dimensionTitles(t.vars) };
  },
  async version(o, ref, io) {
    const at = ref.table.split("/"), file = at.pop();
    const list = await io.json(`${o.base}${at.length ? `/${pxPath(at.join("/"))}` : ""}`);
    return (Array.isArray(list) ? list : []).find((x) => x.id === file)?.updated ?? null;
  },
};
