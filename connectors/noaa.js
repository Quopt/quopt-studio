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
// The connector noaa: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, code, year, day, need, date, fullDay, listed } from "./common.js";

const NOAA = { "global-summary-of-the-month": "Climate by month", "global-summary-of-the-year": "Climate by year", "daily-summaries": "Weather by day" };
const NOAA_TYPES = [["TAVG", "Average temperature (°C)"], ["TMAX", "Highest temperature (°C)"], ["TMIN", "Lowest temperature (°C)"], ["PRCP", "Precipitation (mm)"], ["SNOW", "Snowfall (mm)"], ["AWND", "Average wind speed (m/s)"]];
const noaaTable = (id) => { const [set, station] = String(id).split("/"); listed(NOAA, set, "dataset"); need(/^[A-Z0-9]{11}$/.test(station ?? ""), `give a dataset and a station, such as global-summary-of-the-month/NLM00006260; search with a latitude and longitude to find stations`); return { set, station }; };

export const noaa = {
  async search(o, words, io) {
    const m = /(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)/.exec(String(words ?? ""));
    need(m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180, "search weather stations with the latitude and longitude of a place, such as 52.1, 5.2 (for days or years, add the word daily or yearly)");
    const [lat, lon] = [Number(m[1]), Number(m[2])], set = /da(y|il)/i.test(words) ? "daily-summaries" : /year|annual/i.test(words) ? "global-summary-of-the-year" : "global-summary-of-the-month";
    const r = await io.json(`${o.base}/search/v1/data?dataset=${set}&bbox=${Math.min(90, lat + 0.5)},${Math.max(-180, lon - 0.7)},${Math.max(-90, lat - 0.5)},${Math.min(180, lon + 0.7)}&limit=100`);
    const far = (x) => { const c = x.boundingPoints?.[0]?.coordinates ?? x.centroid?.point ?? [999, 999]; return (c[1] - lat) ** 2 + ((c[0] - lon) * Math.cos((lat * Math.PI) / 180)) ** 2; };
    return (r.results ?? []).filter((x) => x.stations?.[0]?.id).sort((a, b) => far(a) - far(b)).slice(0, 25).map((x) => ({ id: `${set}/${x.stations[0].id}`, label: `${x.stations[0].name ?? x.stations[0].id}: ${NOAA[set].toLowerCase()}`, firstPeriod: String(x.startDate ?? "").slice(0, 4), lastPeriod: String(x.endDate ?? "").slice(0, 4) }));
  },
  async table(o, id) { const { set, station } = noaaTable(id); return { title: `${NOAA[set]}, weather station ${station}`, vars: [{ id: "measure", title: "Measure", codes: NOAA_TYPES.map(([a, b]) => code(a, b)) }, free("start", "From (date)", { default: set === "daily-summaries" ? `${year() - 5}-01-01` : "1900-01-01" }), free("end", "Up to (date)")] }; },
  async rows(o, ref, io) {
    const { set, station } = noaaTable(ref.table), want = ref.filter?.measure ?? NOAA_TYPES.map(([a]) => a);
    for (const x of want) need(/^[A-Z0-9]+$/.test(x), `'${x}' is no measure`);
    const r = await io.json(`${o.base}/data/v1?dataset=${set}&stations=${station}&dataTypes=${want.join(",")}&startDate=${fullDay(date(ref, "start")) ?? "1900-01-01"}&endDate=${fullDay(date(ref, "end"), true) ?? day()}&format=json&units=metric&includeStationName=true`);
    need(Array.isArray(r) && r.length, `station ${station} has no figures for this choice`);
    const has = want.filter((c) => r.some((x) => x[c] !== undefined));
    return { columns: ["station", "name", "date", ...has], rows: r.map((x) => [x.STATION, x.NAME ?? "", x.DATE, ...has.map((c) => String(x[c] ?? "").trim())]), version: null };
  },
};
