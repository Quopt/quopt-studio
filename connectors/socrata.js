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
// The connector socrata: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { openLicence, needOpen, enc, need, fromRecords, pages, columnVars } from "./common.js";
import { allPages } from "../workspace/table-list.js";

const socrataId = (id) => { need(/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(id), `'${id}' is no dataset id (such as 9bhg-hcku)`); return id; };
const q$ = (v) => `'${String(v).replace(/'/g, "''")}'`;

export const socrata = {
  async search(o, words, io) {
    const all = await allPages(1000, async (at) => { const r = await io.json(`https://api.us.socrata.com/api/catalog/v1?domains=${new URL(o.base).hostname}&q=${enc(words ?? "")}&limit=1000${at ? `&offset=${at}` : ""}&only=datasets`); return { items: r.results ?? [], total: r.resultSetSize }; });
    return all.filter((x) => openLicence(x.metadata?.license)).map((x) => ({ id: x.resource.id, label: x.resource.name, updated: x.resource.data_updated_at }));
  },
  view: (o, id, io) => io.json(`${o.base}/api/views/${socrataId(id)}.json`),
  async table(o, id, io) {
    const v = await this.view(o, id, io);
    return { title: v.name, about: String(v.description ?? "").slice(0, 400), updated: v.rowsUpdatedAt ? new Date(v.rowsUpdatedAt * 1000).toISOString() : undefined, licence: needOpen(v.license?.name, v.name), vars: columnVars(this.columns(v).map((c) => ({ id: c.fieldName, title: c.name }))), ...(v.attribution ? { attribution: `Source: ${v.attribution}` } : {}) };
  },
  columns: (v) => (v.columns ?? []).filter((c) => !c.fieldName.startsWith(":") && !/point|location|polygon|line/i.test(c.dataTypeName ?? "")),
  async rows(o, ref, io) {
    const v = await this.view(o, ref.table, io), cols = this.columns(v).map((c) => c.fieldName);
    needOpen(v.license?.name, v.name);
    for (const k of Object.keys(ref.filter ?? {})) need(cols.includes(k), `this dataset has no column '${k}'; it has ${cols.join(", ")}`);
    const where = Object.entries(ref.filter ?? {}).map(([k, x]) => `\`${k}\` in(${x.map(q$).join(",")})`).join(" AND "); // quoted: a column may be named group
    const got = await pages(50000, async (at) => ({ items: await io.json(`${o.base}/resource/${ref.table}.json?$limit=50000&$offset=${at}&$order=:id${where ? `&$where=${enc(where)}` : ""}`) }));
    return { ...fromRecords(got, cols), version: v.rowsUpdatedAt ? String(v.rowsUpdatedAt) : null, titles: Object.fromEntries(this.columns(v).map((c) => [c.fieldName, c.name])) };
  },
  async version(o, ref, io) { const v = await this.view(o, ref.table, io); return v.rowsUpdatedAt ? String(v.rowsUpdatedAt) : null; },
};
