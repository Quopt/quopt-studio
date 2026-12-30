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
// The connector singapore: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { enc, need, fromRecords, pages, columnVars, datastoreColumns } from "./common.js";

export const singapore = {
  meta: async (id, io) => { need(/^d_[0-9a-f]{32}$/.test(id), `'${id}' is no dataset of data.gov.sg; search first`); return (await io.json(`https://api-production.data.gov.sg/v2/public/api/datasets/${id}/metadata`)).data; },
  async table(o, id, io) {
    const m = await this.meta(id, io), names = m?.columnMetadata?.map ?? {};
    need(m && m.format === "CSV", `'${m?.name ?? id}' is no table`);
    return { title: m.name, about: String(m.description ?? "").slice(0, 400), updated: m.lastUpdatedAt, vars: columnVars((m.columnMetadata?.order ?? Object.keys(names)).map((k) => ({ id: names[k] }))), attribution: `${m.managedBy ? `${m.managedBy}. ` : ""}${o.attribution}` };
  },
  async rows(o, ref, io) {
    let columns;
    const got = await pages(10000, async (offset) => { const r = (await io.json(`${o.base}?resource_id=${enc(ref.table)}&limit=10000&offset=${offset}${ref.filter ? `&filters=${enc(JSON.stringify(ref.filter))}` : ""}`)).result; need(r, "data.gov.sg gave no table"); columns ??= datastoreColumns(r); return { items: r.records ?? [], total: r.total }; });
    return { ...fromRecords(got, columns), version: await this.version(o, ref, io).catch(() => null) };
  },
  async version(o, ref, io) { return (await this.meta(ref.table, io))?.lastUpdatedAt ?? null; },
};
