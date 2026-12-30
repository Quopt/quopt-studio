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
// The connector statcan: how the app searches, opens and reads the sources of this kind (sources/*/source.json).
// What a connector has: sources/GUIDE.md.
import { free, code, need, tooMany, date, fullDay } from "./common.js";

const statcanMeta = async (o, id, io) => {
  need(/^\d{8}$/.test(id), `'${id}' is no table number of Statistics Canada (8 digits, such as 17100005)`);
  const r = await io.json(`${o.base}/rest/getCubeMetadata`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify([{ productId: Number(id) }]) });
  const c = r?.[0]?.status === "SUCCESS" ? r[0].object : null;
  need(c, `Statistics Canada has no table ${id}`);
  return { ...c, dims: [...c.dimension].sort((a, b) => a.dimensionPositionId - b.dimensionPositionId) };
};
// A table with one variable (population by quarter, 17100009): the SDMX service answers "Syntax error"
// to every key of one part (2026-12-27), so its series are asked for by coordinate, 50 at a time.
const statcanPeriod = (day, frequency) => ([6, 20].includes(frequency) ? day.slice(0, 7) : [9, 19].includes(frequency) ? `${day.slice(0, 4)}-Q${Math.ceil(+day.slice(5, 7) / 3)}` : (frequency >= 12 && frequency <= 18) && day.endsWith("-01-01") ? day.slice(0, 4) : day);
async function statcanSeries(o, ref, c, io) {
  const [d] = c.dims, name = d.dimensionNameEn, titles = new Map(d.member.map((m) => [String(m.memberId), m.memberNameEn])), ids = ref.filter?.[name] ?? [...titles.keys()];
  const from = fullDay(date(ref, "start")) ?? "", to = fullDay(date(ref, "end"), true) ?? "9999", rows = [];
  for (let i = 0; i < ids.length; i += 50) {
    const got = await io.json(`${o.base}/rest/getDataFromCubePidCoordAndLatestNPeriods`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(ids.slice(i, i + 50).map((x) => ({ productId: Number(ref.table), coordinate: [x, ...Array(9).fill(0)].join("."), latestN: 20000 }))) });
    for (const { object: s } of (Array.isArray(got) ? got : []).filter((x) => x.status === "SUCCESS")) {
      const id = String(s.coordinate).split(".")[0];
      for (const p of s.vectorDataPoint ?? []) if (p.refPer >= from && p.refPer <= to) rows.push([id, titles.get(id) ?? id, statcanPeriod(p.refPer, p.frequencyCode), p.value ?? "", p.scalarFactorCode ?? ""]);
    }
    tooMany(rows.length);
  }
  return { columns: [name, `${name}_title`, "period", "value", "scalar_factor"], rows };
}
const xmlAttr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? "";

export const statcan = {
  async table(o, id, io) {
    const c = await statcanMeta(o, id, io);
    return { title: c.cubeTitleEn, updated: c.releaseTime, rows: c.nbDatapointsCube, vars: [...c.dims.map((d) => ({ id: d.dimensionNameEn, title: d.dimensionNameEn, codes: d.member.map((m) => code(m.memberId, m.memberNameEn)) })), free("start", "From (year)", { hint: String(c.cubeStartDate ?? "").slice(0, 4) }), free("end", "Up to (year)")] };
  },
  async rows(o, ref, io) {
    const c = await statcanMeta(o, ref.table, io), names = c.dims.map((d) => d.dimensionNameEn);
    for (const k of Object.keys(ref.filter ?? {})) need([...names, "start", "end"].includes(k), `this table has no variable '${k}'; it has ${names.join(", ")}, start, end`);
    const titles = c.dims.map((d) => new Map(d.member.map((m) => [String(m.memberId), m.memberNameEn])));
    const key = c.dims.map((d, i) => { const w = ref.filter?.[names[i]] ?? [], no = w.filter((x) => !titles[i].has(x)); need(!no.length, `${names[i]} has no code ${no.join(", ")}`); return w.join("+"); }).join(".");
    const part = c.dims.reduce((a, d, i) => a * ((ref.filter?.[names[i]]?.length ?? d.member.length) / d.member.length), 1);
    if (!date(ref, "start")) tooMany(Math.round((c.nbDatapointsCube ?? 0) * part));
    if (c.dims.length === 1) return { ...(await statcanSeries(o, ref, c, io)), version: c.releaseTime };
    const q = [["startPeriod", date(ref, "start")], ["endPeriod", date(ref, "end")]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
    const xml = await io.text(`${o.base}/sdmx/statcan/rest/data/DF_${ref.table}/${key}${q ? `?${q}` : ""}`, { headers: { Accept: "*/*" } });
    const rows = [];
    for (const [, s] of xml.matchAll(/<generic:Series>([\s\S]*?)<\/generic:Series>/g)) {
      const codes = [...(/<generic:SeriesKey>([\s\S]*?)<\/generic:SeriesKey>/.exec(s)?.[1] ?? "").matchAll(/<generic:Value\b[^>]*>/g)].map((m) => xmlAttr(m[0], "value"));
      const scale = xmlAttr(/<generic:Value id="SCALAR_FACTOR"[^>]*>/.exec(s)?.[0] ?? "", "value");
      const head = codes.flatMap((x, i) => [x, titles[i]?.get(x) ?? x]);
      for (const [, b] of s.matchAll(/<generic:Obs>([\s\S]*?)<\/generic:Obs>/g)) rows.push([...head, xmlAttr(/<generic:ObsDimension[^>]*>/.exec(b)?.[0] ?? "", "value"), xmlAttr(/<generic:ObsValue[^>]*>/.exec(b)?.[0] ?? "", "value").replace(/^NaN$/, ""), scale]);
      tooMany(rows.length);
    }
    return { columns: [...names.flatMap((n) => [n, `${n}_title`]), "period", "value", "scalar_factor"], rows, version: c.releaseTime };
  },
  version: async (o, ref, io) => (await statcanMeta(o, ref.table, io)).releaseTime ?? null,
};
