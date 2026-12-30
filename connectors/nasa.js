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
// The connector nasa: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, code, year, need, date, fullDay, number, listed } from "./common.js";
import { withUnit } from "../workspace/column-names.js";

const NASA = { monthly: "Weather and sunshine at a place, by month", yearly: "Weather and sunshine at a place, by year", daily: "Weather and sunshine at a place, by day" };
const NASA_PARAMS = [["T2M", "Temperature at 2 m (°C)"], ["T2M_MAX", "Highest temperature at 2 m (°C)"], ["T2M_MIN", "Lowest temperature at 2 m (°C)"], ["PRECTOTCORR", "Precipitation (mm per day)"], ["RH2M", "Relative humidity at 2 m (%)"], ["WS2M", "Wind speed at 2 m (m/s)"], ["WS10M", "Wind speed at 10 m (m/s)"], ["PS", "Surface pressure (kPa)"], ["ALLSKY_SFC_SW_DWN", "Solar radiation on a flat surface"], ["CLRSKY_SFC_SW_DWN", "Solar radiation under a clear sky"]];
const nasaPlace = (ref) => { const lat = number(ref, "latitude", -90, 90), lon = number(ref, "longitude", -180, 180); need(lat !== undefined && lon !== undefined, "give the latitude and the longitude of the place"); return [lat, lon]; };

export const nasa = {
  list: NASA,
  table: async (o, id) => ({ title: listed(NASA, id, "table"), vars: [free("latitude", "Latitude", { required: true, hint: "52.1" }), free("longitude", "Longitude", { required: true, hint: "5.2" }), { id: "parameter", title: "Measure", codes: NASA_PARAMS.map(([a, b]) => code(a, b)) }, free("start", id === "daily" ? "From (date)" : "From (year)", { default: id === "daily" ? `${year() - 1}-01-01` : "1981" }), free("end", id === "daily" ? "Up to (date)" : "Up to (year)", { default: id === "daily" ? `${year() - 1}-12-31` : String(year() - 1) })] }),
  async rows(o, ref, io) {
    listed(NASA, ref.table, "table");
    const [lat, lon] = nasaPlace(ref), daily = ref.table === "daily", want = ref.filter?.parameter ?? NASA_PARAMS.slice(0, 5).map(([a]) => a);
    for (const p of want) need(/^[A-Z0-9_]+$/.test(p), `'${p}' is no measure`);
    const from = date(ref, "start") ?? (daily ? `${year() - 1}` : "1981"), to = date(ref, "end") ?? String(year() - 1), at = (v, end) => (daily ? fullDay(v, end).replace(/-/g, "") : v.slice(0, 4));
    const r = await io.json(`${o.base}/${daily ? "daily" : "monthly"}/point?parameters=${want.join(",")}&community=RE&longitude=${lon}&latitude=${lat}&start=${at(from)}&end=${at(to, true)}&format=JSON`);
    const p = r.properties?.parameter ?? {}, fill = r.header?.fill_value ?? -999, names = Object.keys(p);
    need(names.length, "NASA POWER gave no figures for this place and period");
    // By month, NASA adds the year as month 13.
    const keys = Object.keys(p[names[0]]).filter((k) => daily || (k.slice(4) === "13") === (ref.table === "yearly"));
    const when = (k) => (daily ? `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}` : ref.table === "yearly" ? k.slice(0, 4) : `${k.slice(0, 4)}-${k.slice(4)}`);
    return { columns: ["latitude", "longitude", daily ? "date" : ref.table === "yearly" ? "year" : "month", ...names], rows: keys.map((k) => [lat, lon, when(k), ...names.map((n) => (p[n][k] === fill ? "" : p[n][k]))]), version: null,
      titles: Object.fromEntries(names.map((n) => [n, withUnit(r.parameters?.[n]?.longname, r.parameters?.[n]?.units)])) };
  },
};
