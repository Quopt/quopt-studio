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
// The connector treasury: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, need, date, fullDay, pick, fromRecords, pages } from "./common.js";

const treasuryId = (id) => { need(/^v\d\/[a-z0-9_/]+$/.test(id), `'${id}' is no table of Fiscal Data (such as v2/accounting/od/debt_to_penny)`); return id; };
const treasuryTables = async (o, io) => (await io.once(`${o.base}/dtg/metadata/`)).flatMap((d) => (d.apis ?? []).filter((a) => a.endpoint_txt).map((a) => ({ id: String(a.endpoint_txt).replace(/^\/services\/api\/fiscal_service\//, ""), label: a.table_name && a.table_name !== d.title ? `${d.title}: ${a.table_name}` : d.title, about: d.short_description ?? "", firstPeriod: String(a.earliest_date ?? "").slice(0, 4), lastPeriod: String(a.latest_date ?? "").slice(0, 4), updated: a.last_updated, fields: a.fields ?? [], rows: a.row_count })));

export const treasury = {
  search: async (o, words, io) => pick(await treasuryTables(o, io), words).map(({ about, fields, rows, ...x }) => x),
  async table(o, id, io) {
    const t = (await treasuryTables(o, io)).find((x) => x.id === treasuryId(id));
    need(t, `Fiscal Data has no table '${id}'`);
    return { title: t.label, about: t.about, updated: t.updated, rows: t.rows, columns: t.fields.map((f) => ({ id: f.column_name, title: f.pretty_name })), vars: [free("start", "From (date)"), free("end", "Up to (date)")] };
  },
  async rows(o, ref, io) {
    const f = [["gte", fullDay(date(ref, "start"))], ["lte", fullDay(date(ref, "end"), true)]].filter(([, v]) => v).map(([k, v]) => `record_date:${k}:${v}`).join(",");
    let titles;
    const got = await pages(10000, async (at) => { const r = await io.json(`${o.base}/api/fiscal_service/${treasuryId(ref.table)}?sort=record_date&page[size]=10000&page[number]=${at / 10000 + 1}${f ? `&filter=${f}` : ""}`); titles ??= r.meta?.labels; return { items: r.data ?? [], total: r.meta?.["total-count"] }; });
    const t = fromRecords(got);
    return { columns: t.columns, rows: t.rows.map((r) => r.map((v) => (v === "null" ? "" : v))), version: await this.version(o, ref, io).catch(() => null), titles };
  },
  version: async (o, ref, io) => (await io.json(`${o.base}/api/fiscal_service/${treasuryId(ref.table)}?sort=-record_date&page[size]=1`)).data?.[0]?.record_date ?? null,
};
