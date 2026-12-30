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
// The connector boc: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, code, need, date, fullDay, pick } from "./common.js";

const show = ({ about, ...x }) => x;
const bocName = (id) => { need(/^[A-Za-z0-9_.-]+$/.test(id), `'${id}' is no group of the Bank of Canada`); return id; };

export const boc = {
  search: async (o, words, io) => pick(Object.entries((await io.once(`${o.base}/lists/groups/json`)).groups ?? {}).map(([id, g]) => ({ id, label: g.label || id, about: String(g.description ?? "").slice(0, 300) })), words).map(show),
  async table(o, id, io) {
    const g = await io.json(`${o.base}/groups/${bocName(id)}/json`).then((r) => r.groupDetails ?? r.groupDetail ?? {});
    return { title: g.label ?? id, about: g.description, vars: [{ id: "series", title: "Series", codes: Object.entries(g.groupSeries ?? {}).map(([k, s]) => code(k, s.label || k)) }, free("start", "From (date)"), free("end", "Up to (date)")] };
  },
  async rows(o, ref, io) {
    const q = [["start_date", fullDay(date(ref, "start"))], ["end_date", fullDay(date(ref, "end"), true)]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
    const r = await io.json(`${o.base}/observations/${this.what(ref)}/json${q ? `?${q}` : ""}`), series = r.seriesDetail ?? {}, rows = [];
    for (const x of r.observations ?? []) for (const [k, s] of Object.entries(series)) if (x[k]?.v !== undefined && x[k].v !== "") rows.push([x.d ?? Object.values(x).find((v) => typeof v === "string") ?? "", k, s.label ?? k, x[k].v]);
    return { columns: ["date", "series", "series_title", "value"], rows, version: await this.version(o, ref, io).catch(() => null) };
  },
  what: (ref) => (ref.filter?.series ? ref.filter.series.map(bocName).join(",") : `group/${bocName(ref.table)}`),
  async version(o, ref, io) { return (await io.json(`${o.base}/observations/${this.what(ref)}/json?recent=1`)).observations?.map((x) => x.d ?? "").sort().at(-1) ?? null; },
};
