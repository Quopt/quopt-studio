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
// The connector ods: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { openLicence, needOpen, enc, need, tooMany, records, columnVars } from "./common.js";
import { allPages } from "../workspace/table-list.js";

export const ods = {
  async search(o, words, io) {
    const all = await allPages(100, async (at) => { const r = await io.json(`${o.base}?limit=100${at ? `&offset=${at}` : ""}${words ? `&where=${enc(`search("${String(words).replace(/["\\]/g, " ")}")`)}` : ""}`); return { items: r.results ?? [], total: r.total_count }; });
    return all.map((x) => [x, x.metas?.default ?? {}]).filter(([, m]) => openLicence(m.license)).map(([x, m]) => ({ id: x.dataset_id, label: m.title ?? x.dataset_id, updated: m.data_processed ?? m.modified }));
  },
  meta: async (o, id, io) => { need(/^[a-z0-9_-]+$/i.test(id), `'${id}' is no dataset id`); const d = await io.json(`${o.base}/${id}`); return { ...(d.metas?.default ?? {}), fields: (d.fields ?? []).filter((f) => !/^geo/.test(f.type ?? "")) }; },
  async table(o, id, io) { const m = await this.meta(o, id, io); return { title: m.title ?? id, about: String(m.description ?? "").replace(/<[^>]*>/g, " ").slice(0, 400), updated: m.data_processed ?? m.modified, rows: m.records_count, licence: needOpen(m.license, m.title ?? id), vars: columnVars(m.fields.map((f) => ({ id: f.name, title: f.label }))), ...(m.publisher ? { attribution: `Source: ${m.publisher}, Qatar Open Data Portal` } : {}) }; },
  async rows(o, ref, io) {
    const m = await this.meta(o, ref.table, io);
    needOpen(m.license, m.title ?? ref.table);
    for (const k of Object.keys(ref.filter ?? {})) need(m.fields.some((f) => f.name === k), `this dataset has no column '${k}'; it has ${m.fields.map((f) => f.name).join(", ")}`);
    const where = Object.entries(ref.filter ?? {}).map(([k, v]) => `\`${k}\` in (${v.map((x) => JSON.stringify(x)).join(",")})`).join(" and ");
    const t = records(await io.text(`${o.base}/${ref.table}/exports/csv?delimiter=%2C&use_labels=false${where ? `&where=${enc(where)}` : ""}`));
    tooMany(t.rows.length);
    return { ...t, version: m.data_processed ?? m.modified ?? null, titles: Object.fromEntries(m.fields.map((f) => [f.name, f.label])) };
  },
  async version(o, ref, io) { const m = await this.meta(o, ref.table, io); return m.data_processed ?? m.modified ?? null; },
};
