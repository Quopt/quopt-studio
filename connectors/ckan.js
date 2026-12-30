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
// The connector ckan: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { OPEN_ID, openLicence, needOpen, enc, need, fromRecords, pages, columnVars, datastoreColumns } from "./common.js";
import { allPages } from "../workspace/table-list.js";

const ask = async (o, action, params, io) => { const r = await io.json(`${o.base}/${action}?${Object.entries(params).map(([k, v]) => `${k}=${enc(v)}`).join("&")}`); need(r?.success !== false, `${o.name} refused this question`); return r.result; };
const uuid = (id) => { need(/^[0-9a-f-]{36}$/i.test(id), `'${id}' is no file id of this portal; search first`); return id; };

export const ckan = {
  async search(o, words, io) {
    const all = await allPages(1000, async (at) => { const r = await ask(o, "package_search", { q: words ?? "", rows: 1000, ...(at ? { start: at } : {}), fq: `license_id:(${Object.keys(OPEN_ID).map((x) => `"${x}"`).join(" OR ")})` }, io); return { items: r.results ?? [], total: r.count }; });
    return all.filter((p) => openLicence(p.license_id)).flatMap((p) => (p.resources ?? []).filter((x) => x.datastore_active).map((x) => ({ id: x.id, label: p.resources.length > 1 && x.name && x.name !== p.title ? `${p.title}: ${x.name}` : p.title, updated: x.last_modified ?? p.metadata_modified })));
  },
  // A file and the dataset it belongs to, which states the licence.
  file: async (o, id, io) => { const x = await ask(o, "resource_show", { id: uuid(id) }, io), p = await ask(o, "package_show", { id: x.package_id }, io), title = p.resources?.length > 1 && x.name && x.name !== p.title ? `${p.title}: ${x.name}` : p.title; return { title, licence: needOpen(p.license_id, title), org: p.organization?.title, updated: x.last_modified ?? p.metadata_modified, notes: p.notes }; },
  async table(o, id, io) {
    const [f, d] = await Promise.all([this.file(o, id, io), ask(o, "datastore_search", { resource_id: uuid(id), limit: 0 }, io)]);
    need(d.total !== 0, `the portal holds no rows of “${f.title}”: it could not read the file itself`);
    return { title: f.title, about: String(f.notes ?? "").slice(0, 400), updated: f.updated, licence: f.licence, rows: d.total, vars: columnVars(datastoreColumns(d).map((c) => ({ id: c }))), ...(f.org ? { attribution: `Source: ${f.org}, ${o.attribution.replace("Source: ", "")}` } : {}) };
  },
  async rows(o, ref, io) {
    const f = await this.file(o, ref.table, io);
    let columns;
    const got = await pages(32000, async (offset) => { const r = await ask(o, "datastore_search", { resource_id: ref.table, limit: 32000, offset, ...(ref.filter ? { filters: JSON.stringify(ref.filter) } : {}) }, io); columns ??= datastoreColumns(r); return { items: r.records ?? [], total: r.total }; });
    return { ...fromRecords(got, columns), version: f.updated ?? null };
  },
  async version(o, ref, io) { return (await this.file(o, ref.table, io)).updated ?? null; },
};
