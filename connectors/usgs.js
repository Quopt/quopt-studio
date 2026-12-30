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
// The connector usgs: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, one, year, need, date, fullDay, number, records, listed } from "./common.js";

export const usgs = {
  list: { earthquakes: "Earthquakes: time, place, depth and magnitude" },
  table: async (o, id) => ({ title: listed(usgs.list, id, "table"), vars: [free("start", "From (date)", { default: `${year() - 1}-01-01` }), free("end", "Up to (date)"), free("min_magnitude", "Smallest magnitude", { default: "5" }), free("min_latitude", "South edge (latitude)"), free("max_latitude", "North edge (latitude)"), free("min_longitude", "West edge (longitude)"), free("max_longitude", "East edge (longitude)")] }),
  async rows(o, ref, io) {
    const q = Object.entries({ starttime: fullDay(date(ref, "start")) ?? `${year() - 1}-01-01`, endtime: one(ref, "end") ? `${fullDay(date(ref, "end"), true)}T23:59:59` : undefined, minmagnitude: number(ref, "min_magnitude", -2, 10) ?? 5, minlatitude: number(ref, "min_latitude", -90, 90), maxlatitude: number(ref, "max_latitude", -90, 90), minlongitude: number(ref, "min_longitude", -360, 360), maxlongitude: number(ref, "max_longitude", -360, 360) }).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join("&");
    const n = Number(await io.text(`${o.base}/count?${q}`));
    need(!(n > 20000), `this choice has ${n.toLocaleString("en")} earthquakes; the USGS gives at most 20,000. Choose a shorter period, a smaller area or a higher magnitude`);
    return { ...records(await io.text(`${o.base}/query?format=csv&orderby=time-asc&${q}`)), version: null };
  },
};
