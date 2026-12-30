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
// The connector unhcr: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, year, need, tooMany, date, fromRecords, listed } from "./common.js";

const UNHCR = {
  population: "Refugees, asylum seekers, internally displaced and stateless people",
  demographics: "Displaced people by age and sex",
  "asylum-applications": "Asylum applications",
  "asylum-decisions": "Decisions on asylum applications",
  solutions: "Returns, resettlement and naturalisation of refugees",
  idmc: "Internally displaced people (figures of IDMC)",
  unrwa: "Palestine refugees under UNRWA",
};

export const unhcr = {
  list: UNHCR,
  table: async (o, id) => ({ title: listed(UNHCR, id, "table"), vars: [free("start", "From (year)", { default: "2000" }), free("end", "Up to (year)", { default: String(year()) }), free("origin", "Country of origin", { hint: "ISO codes such as SYR, all for each country; empty adds them up" }), free("asylum", "Country of asylum", { hint: "ISO codes such as DEU, all for each country; empty adds them up" })] }),
  async rows(o, ref, io) {
    listed(UNHCR, ref.table, "table");
    const side = (k, p) => { const v = ref.filter?.[k] ?? []; for (const c of v) need(/^([A-Z]{3}|all)$/i.test(c), `${k} '${c}' is no ISO code of three letters, nor all`); return !v.length ? "" : /^all$/i.test(v[0]) ? `&${p}_all=true` : `&${p}=${v.map((c) => c.toUpperCase()).join(",")}`; };
    const q = `yearFrom=${date(ref, "start") ?? 2000}&yearTo=${date(ref, "end") ?? year()}${side("origin", "coo")}${side("asylum", "coa")}&cf_type=ISO&limit=10000`, out = [];
    for (let p = 1, last = 1; p <= last; p++) { const r = await io.json(`${o.base}/${ref.table}/?${q}&page=${p}`); for (const x of r.items ?? []) out.push(x); last = r.maxPages ?? 1; tooMany(out.length); }
    const t = fromRecords(out);
    return { columns: t.columns, rows: t.rows.map((r) => r.map((v) => (v === "-" ? "" : v))), version: null };
  },
};
