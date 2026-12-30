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
// The connector bls: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, year, need, date } from "./common.js";

const BLS = {
  LNS14000000: "Unemployment rate, United States, seasonally adjusted (%)", LNS11300000: "Labour force participation rate, United States, seasonally adjusted (%)", LNS12300000: "Employment-population ratio, United States, seasonally adjusted (%)",
  CES0000000001: "Employment outside farming (nonfarm payrolls), United States, thousands, seasonally adjusted", CES0500000003: "Average hourly earnings of private employees, United States, dollars, seasonally adjusted", CES0500000002: "Average weekly hours of private employees, United States, seasonally adjusted",
  CUUR0000SA0: "Consumer price index (CPI), all items, US city average, 1982-84 = 100", CUSR0000SA0: "Consumer price index (CPI), all items, seasonally adjusted", CUUR0000SA0L1E: "Consumer price index without food and energy (core inflation)", CUUR0000SAF1: "Consumer price index, food", CUUR0000SETB01: "Consumer price index, petrol (gasoline)", CUUR0000SEHA: "Consumer price index, rent of the home",
  WPUFD4: "Producer price index, final demand", JTS000000000000000JOL: "Job openings, total, thousands, seasonally adjusted", PRS85006092: "Labour productivity, nonfarm business, change on the quarter before (%)", CIU1010000000000A: "Employment cost index, all civilian workers, change over 12 months (%)",
};

// Version 2 of its interface, without a key: version 1 leaves out the years that are asked and gives the last three.
export const bls = {
  list: BLS,
  table: async (o, id) => { need(/^[A-Z0-9_#-]{8,30}$/.test(id), `'${id}' is no series of the BLS (such as LNS14000000)`); return { title: BLS[id] ?? `BLS series ${id}`, vars: [free("start", "From (year)", { default: String(year() - 9) }), free("end", "Up to (year)", { default: String(year()) })] }; },
  async rows(o, ref, io) {
    await this.table(o, ref.table);
    const a = Number((date(ref, "start") ?? String(year() - 9)).slice(0, 4)), b = Number((date(ref, "end") ?? String(year())).slice(0, 4)), rows = [];
    need(a <= b, `start ${a} is after end ${b}`);
    for (let y = a; y <= b; y += 10) {
      const r = await io.json(`${o.base}/${ref.table}?startyear=${y}&endyear=${Math.min(b, y + 9)}`);
      need(r.status === "REQUEST_SUCCEEDED", `the BLS answered: ${[].concat(r.message ?? "nothing").join(" ")}`);
      const got = r.Results?.series?.[0]?.data ?? [];
      need(got.length || !/invalid series|does not exist/i.test(String(r.message)), `the BLS has no series ${ref.table}`);
      for (const x of [...got].reverse()) rows.push([ref.table, BLS[ref.table] ?? "", x.year, x.period, /^M(0\d|1[0-2])$/.test(x.period) ? `${x.year}-${x.period.slice(1)}-01` : /^Q0[1-4]$/.test(x.period) ? `${x.year}-${String(Number(x.period.slice(2)) * 3 - 2).padStart(2, "0")}-01` : "", x.value === "-" ? "" : x.value]);
    }
    return { columns: ["series", "series_title", "year", "period", "date", "value"], rows, version: null };
  },
};
