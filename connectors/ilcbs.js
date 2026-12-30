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
// The connector ilcbs: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, code, one, need, date, fullDay } from "./common.js";

const ilDate = (v, end) => { const d = fullDay(v, end); return `${d.slice(5, 7)}-${d.slice(0, 4)}`; };
const ilName = (s) => { const p = s.path ?? {}; return [p.level3?.name, p.level4?.name, p.level5?.name, p.name_id?.name].filter(Boolean).join(" · ") + (s.time?.name ? ` (${s.time.name}${s.data?.name && s.data.name !== "Original Data" ? `, ${s.data.name}` : ""})` : ""); };
const ilPath = (id) => { need(/^\d+(,\d+)*$/.test(id), `'${id}' is no subject of the Israel CBS (such as 2,1)`); return id; };

export const ilcbs = {
  ask: async (o, what, io) => { const out = []; for (let p = 1, last = 1; p <= last; p++) { const d = (await io.json(`${o.base}/data/${what}&format=json&download=false&lang=en&pagesize=1000&page=${p}`)).DataSet; for (const s of d?.Series ?? []) out.push(s); last = d?.paging?.last_page ?? 1; } return out; },
  async table(o, id, io) {
    const s = await this.ask(o, `path?id=${ilPath(id)}&last=1`, io);
    need(s.length, `the Israel CBS has no series under '${id}'`);
    const p = s[0].path;
    return { title: [p?.level1?.name, id.includes(",") ? p?.level2?.name : ""].filter(Boolean).join(": "), updated: s.map((x) => x.update ?? "").sort().at(-1), vars: [{ id: "series", title: "Series", codes: s.map((x) => code(x.id, ilName(x))) }, free("start", "From (year or month)"), free("end", "Up to (year or month)")] };
  },
  async rows(o, ref, io) {
    const ids = ref.filter?.series, when = `${date(ref, "start") ? `&startPeriod=${ilDate(one(ref, "start"))}` : ""}${date(ref, "end") ? `&endPeriod=${ilDate(one(ref, "end"), true)}` : ""}`;
    if (ids) need(ids.every((x) => /^\d+$/.test(x)), "a series is a number");
    const s = await this.ask(o, `${ids ? `list?id=${ids.join(",")}` : `path?id=${ilPath(ref.table)}`}${when}`, io), by = new Map(), rows = [];
    for (const x of s) for (const b of x.obs ?? []) by.set(`${x.id} ${b.TimePeriod}`, [x.id, ilName(x), x.time?.name ?? "", x.unit?.name ?? "", b.TimePeriod, b.Value]);
    rows.push(...by.values());
    return { columns: ["series", "series_title", "frequency", "unit", "period", "value"], rows, version: await this.version(o, ref, io).catch(() => null) };
  },
  async version(o, ref, io) { return (await this.ask(o, `${ref.filter?.series ? `list?id=${ref.filter.series.join(",")}` : `path?id=${ilPath(ref.table)}`}&last=1`, io)).map((x) => x.update ?? "").sort().at(-1) ?? null; },
};
