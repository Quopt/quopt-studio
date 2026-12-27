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
// External statistical sources over SDMX (ROADMAP 7p, ADR-0032). Pure functions:
// the profile of each institute, the address of a data query or a catalogue,
// the dimension order from a data structure (SDMX-ML 2.1), and the comparison
// of the definitions of several sources, which the assistant reports.
// Tests: app/workspace/tests/sdmx.test.mjs.

// The address ends in #sdmx-csv: serve.py asks for SDMX-CSV, reads the answer
// once and serves it with Range support (the fragment never leaves serve.py).
export const SDMX_HINT = "#sdmx-csv";

// A dataflow with its structure, code lists and the codes that hold data, for choosing
// codes (sdmx_table). references=all brings the constraint that lists the codes in use.
const withCodes = (p, flow, refs = "all") => { const [agency, id, version] = flowParts(p, flow); return `dataflow/${agency}/${id}/${version}?references=${refs}&detail=referencepartial`; };

// One profile per institute. Licences checked 2026-12-17 (exploration, ADR-0032);
// a source with a restriction on use is not given a profile (owner, 2026-12-17).
export const PROFILES = {
  ESTAT: {
    name: "Eurostat", base: "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1", agency: "ESTAT",
    query: { format: "SDMX-CSV" }, catalogue: "dataflow/ESTAT/all/latest",
    flowRef: (flow) => flow, area: "two-letter codes (EL = Greece); io.sdmx_source makes them ISO alpha-3",
    // Eurostat answers 400 to dataflow?references=datastructure (seen 2026-12-18); its structure has the flow's id.
    structure: (flow) => `datastructure/ESTAT/${flow.toUpperCase()}`,
    // Not datastructure?references=children: that answer is 4 MB (seen 2026-12-22).
    codes(flow) { return withCodes(this, flow, "descendants"); }, example: "unemployment, or a dataflow id such as une_rt_m",
    licence: "CC BY 4.0", attribution: "Source: Eurostat", terms: "https://ec.europa.eu/eurostat/about-us/policies/copyright",
    notes: ["Large answers can be delivered later (asynchronously); always ask with a filter."],
  },
  OECD: {
    name: "OECD", base: "https://sdmx.oecd.org/public/rest", agency: null,
    query: {}, catalogue: "dataflow/all",
    flowRef: (flow) => flow, area: "ISO alpha-3",
    codes(flow) { return withCodes(this, flow); }, example: "unemployment, house prices, tax",
    licence: "CC BY 4.0", attribution: "Source: OECD", terms: "https://www.oecd.org/en/about/terms-conditions.html",
    limit: { per_hour: 60 },
    notes: ["At most 60 data downloads per hour; requests over a VPN are refused.", "The key must have exactly as many parts as the dataflow has dimensions."],
  },
  ECB: {
    name: "European Central Bank", base: "https://data-api.ecb.europa.eu/service", agency: "ECB",
    query: { format: "csvdata" }, catalogue: "dataflow/ECB",
    flowRef: (flow) => flow, area: "varies per dataflow (currency, country)",
    licence: "ECB reuse with attribution", attribution: "Source: ECB", terms: "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
    notes: ["Quote the ECB as the source; say so when you changed the figures.", "Data of third parties needs the permission of its originator (usage policy, checked 2026-12-22)."],
    example: "exchange rate, mortgage, or a dataflow id such as EXR",
    // The whole structure with its code lists, for choosing codes (sdmx_table). An
    // unknown key is answered with 404 without a CORS header, so the page sees "blocked".
    codes: (flow) => `dataflow/ECB/${flow}/latest?references=descendants`,
    // Free reuse leaves out third-party data. In FM (financial market data) only the key
    // interest rates (instrument KR) are the ECB's own; the rest comes from Bloomberg,
    // Refinitiv and others. DCM is Dealogic.
    thirdParty: (flow, key) => flow === "DCM" || (flow === "FM" && String(key ?? "").split(".")[4] !== "KR"),
    // Series to start with, per dataflow: [key, what it is].
    main: {
      EXR: [["D.USD.EUR.SP00.A", "US dollars per euro, daily"], ["M.USD.EUR.SP00.A", "US dollars per euro, monthly average"], ["D.GBP.EUR.SP00.A", "Pounds sterling per euro, daily"]],
      FM: [["D.U2.EUR.4F.KR.DFR.LEV", "ECB deposit facility rate, daily"], ["D.U2.EUR.4F.KR.MRR_FR.LEV", "ECB main refinancing rate (fixed), daily"]],
      EST: [["B.EU000A2X2A25.WT", "Euro short-term rate (€STR), business days"]],
      YC: [["B.U2.EUR.4F.G_N_A.SV_C_YM.SR_10Y", "Euro area AAA government bonds, 10-year spot rate, business days"]],
      HICP: [["M.U2.N.000000.4D0.ANR", "Inflation (HICP) of the euro area, annual rate, monthly"]],
      ICP: [["M.U2.N.000000.4.ANR", "Inflation (HICP) of the euro area, annual rate, monthly, up to December 2025 (dataflow HICP continues)"]],
      BSI: [["M.U2.Y.V.M30.X.I.U2.2300.Z01.A", "Money supply M3 of the euro area, annual growth, monthly"]],
      MIR: [["M.U2.B.A2C.A.R.A.2250.EUR.N", "Mortgage rate for households in the euro area, new loans, monthly"]],
      IRS: [["M.NL.L.L40.CI.0000.EUR.N.Z", "10-year government bond yield, Netherlands, monthly"]],
    },
  },
  ABS: {
    name: "Australian Bureau of Statistics", base: "https://data.api.abs.gov.au/rest", agency: "ABS",
    query: {}, catalogue: "dataflow/ABS",
    flowRef: (flow) => (flow.includes(",") ? flow : `ABS,${flow}`), area: "Australian regions (ASGS codes)",
    codes(flow) { return withCodes(this, flow); }, example: "labour force, or a dataflow id such as CPI",
    licence: "CC BY 4.0", attribution: "Source: ABS", terms: "https://www.abs.gov.au/website-privacy-copyright-and-disclaimer",
    notes: ["Changed figures are credited as \"Based on ABS data\"."],
  },
  ILO: {
    name: "ILO (ILOSTAT)", base: "https://sdmx.ilo.org/rest", agency: "ILO",
    query: {}, catalogue: "dataflow/ILO/all/latest",
    flowRef: (flow) => (flow.includes(",") ? flow : `ILO,${flow},1.0`), area: "ISO alpha-3",
    codes(flow) { return withCodes(this, flow); }, example: "unemployment rate, wages, working hours",
    licence: "CC BY 4.0", attribution: "Source: ILOSTAT", terms: "https://ilostat.ilo.org/about/terms-of-use/",
    notes: [],
  },
  UNICEF: {
    name: "UNICEF", base: "https://sdmx.data.unicef.org/ws/public/sdmxapi/rest", agency: "UNICEF",
    query: { format: "csv" }, catalogue: "dataflow/UNICEF/all/latest", // no version in a data query: it answers 400 to "latest"
    flowRef: (flow) => (flow.includes(",") ? flow : `UNICEF,${flow}`), area: "ISO alpha-3",
    codes(flow) { return withCodes(this, flow); }, example: "child mortality, immunization, or a dataflow id such as CME",
    licence: "CC BY 3.0 IGO", attribution: "Source: UNICEF", terms: "https://data.unicef.org/legal/",
    notes: [],
  },
  UAE: {
    name: "United Arab Emirates (FCSC)", base: "https://releaseeuaestat.fcsc.gov.ae/rest", agency: "FCSA",
    query: {}, catalogue: "dataflow/FCSA/all/latest",
    flowRef: (flow) => (flow.includes(",") ? flow : `FCSA,${flow}`), area: "AE and the codes of the emirates",
    codes(flow) { return withCodes(this, flow); }, example: "population, tourism, or a dataflow id such as DF_POP",
    licence: "CC BY 4.0", attribution: "Source: Federal Competitiveness and Statistics Centre, UAE", terms: "https://opendata.fcsc.gov.ae/p/terms-of-use",
    notes: [],
  },
};

export function profileOf(provider) {
  const p = PROFILES[String(provider ?? "").toUpperCase()];
  if (!p) throw new Error(`unknown SDMX provider '${provider}'; known: ${Object.keys(PROFILES).join(", ")}`);
  return p;
}

// The address of a data query: {provider, flow, key, start?, end?}.
export function dataUrl(ref) {
  const p = profileOf(ref.provider);
  if (!ref.flow || !/^[A-Za-z0-9_.,@-]+$/.test(ref.flow)) throw new Error("an SDMX reference needs a dataflow id (letters, digits, _ . , @ -)");
  const key = String(ref.key ?? "all").trim() || "all";
  if (!/^[A-Za-z0-9_.+*-]+$/.test(key)) throw new Error(`key '${key}' may only hold codes, . and +`);
  const q = new URLSearchParams({ ...p.query, ...(ref.start ? { startPeriod: String(ref.start) } : {}), ...(ref.end ? { endPeriod: String(ref.end) } : {}) }).toString();
  return `${p.base}/data/${p.flowRef(ref.flow)}/${key}${q ? `?${q}` : ""}${SDMX_HINT}`;
}

// The address of the institute's list of dataflows (its catalogue).
export function catalogueUrl(provider) {
  const p = profileOf(provider);
  return `${p.base}/${p.catalogue}`;
}

// [agency, id, version] of a dataflow id as the institute writes it.
function flowParts(p, flow) {
  const f = p.flowRef(flow).split(",");
  return f.length === 3 ? f : f.length === 2 ? [...f, "latest"] : [p.agency ?? "all", f[0], "latest"];
}

// The address of a dataflow with its data structure (to learn the dimension order).
export function structureUrl(ref) {
  const p = profileOf(ref.provider);
  if (p.structure) return `${p.base}/${p.structure(ref.flow)}`;
  const [agency, id, version] = flowParts(p, ref.flow);
  return `${p.base}/dataflow/${agency}/${id}/${version}?references=datastructure`;
}

// Dimension ids in key order, from an SDMX-ML 2.1 structure message.
export function dimensionsOf(xml) {
  // The namespace prefix differs per office (str: at Eurostat and OECD, structure: at the ECB and ABS).
  const list = /<(\w+:)?DimensionList[\s\S]*?<\/(\w+:)?DimensionList>/.exec(xml)?.[0] ?? xml;
  const dims = [...list.matchAll(/<(?:\w+:)?Dimension\b[^>]*>/g)].map((m) => ({ id: /\bid="([^"]+)"/.exec(m[0])?.[1], pos: Number(/\bposition="(\d+)"/.exec(m[0])?.[1] ?? NaN) }));
  if (!dims.length) throw new Error("no dimensions in this structure message");
  if (dims.every((d) => Number.isFinite(d.pos))) dims.sort((a, b) => a.pos - b.pos);
  return dims.map((d) => d.id);
}

// A key from a filter per dimension: {REF_AREA: ["NLD", "DEU"], FREQ: "A"} -> "NLD+DEU.A".
export function buildKey(dims, filter = {}) {
  const unknown = Object.keys(filter).filter((k) => !dims.includes(k));
  if (unknown.length) throw new Error(`not dimensions of this dataflow: ${unknown.join(", ")}; dimensions: ${dims.join(", ")}`);
  return dims.map((d) => [].concat(filter[d] ?? []).join("+")).join(".");
}

// Can the codes of this institute's dataflows be read and chosen (sdmx_table)?
export const hasCodes = (provider) => !!profileOf(provider).codes;
export function codesUrl(ref) {
  const p = profileOf(ref.provider);
  if (!/^[A-Za-z0-9_@.,-]+$/.test(String(ref.flow ?? ""))) throw new Error(`'${ref.flow}' is no dataflow id`);
  return `${p.base}/${p.codes(ref.flow)}`;
}
const unxml = (s) => s.replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
const elements = (xml, name) => [...xml.matchAll(new RegExp(`<((?:\\w+:)?)${name}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</\\1${name}>)`, "g"))].map((m) => ({ tag: m[2], body: m[3] ?? "" }));
// The English name; without one the first (Eurostat and the ILO give several languages).
const nameIn = (body) => { const all = elements(body, "Name"), n = all.find((x) => attr(x.tag, "xml:lang") === "en") ?? all[0]; return n ? unxml(n.body) : ""; };
const refTo = (body, cls) => elements(body, "Ref").map((x) => x.tag).find((t) => attr(t, "class") === cls);
// {title, dims: [{id, name?, codes: [{id, title}]}], units} in key order, from a structure with
// its code lists. name is the institute's word for the dimension ("Age class"). Codes without
// data are left out where the institute says which hold data (OECD, ILO, ABS). units: the
// names of the unit codes, also where the unit is no dimension.
export function tableOf(xml) {
  const lists = {}, concepts = {};
  for (const l of elements(xml, "Codelist")) {
    const codes = elements(l.body, "Code").map((c) => { const id = attr(c.tag, "id"); return { id, title: nameIn(c.body) || id }; });
    lists[`${attr(l.tag, "agencyID")}:${attr(l.tag, "id")}(${attr(l.tag, "version")})`] = codes;
    lists[attr(l.tag, "id")] ??= codes;
  }
  const codesAt = (ref) => (ref ? lists[`${attr(ref, "agencyID")}:${attr(ref, "id")}(${attr(ref, "version")})`] ?? lists[attr(ref, "id")] : null);
  for (const s of elements(xml, "ConceptScheme")) for (const c of elements(s.body, "Concept")) concepts[`${attr(s.tag, "id")}:${attr(c.tag, "id")}`] ??= { name: nameIn(c.body), codes: codesAt(refTo(c.body, "Codelist")) };
  const part = (x) => { const c = refTo(x.body, "Concept"), k = c && concepts[`${attr(c, "maintainableParentID")}:${attr(c, "id")}`]; return { id: attr(x.tag, "id"), name: k?.name, codes: codesAt(refTo(x.body, "Codelist")) ?? k?.codes ?? [] }; };
  const of = Object.fromEntries(elements(xml, "Dimension").map((x) => [attr(x.tag, "id"), part(x)]));
  const flow = elements(xml, "Dataflow").find((x) => attr(x.tag, "id"));
  // The OECD keeps some dataflows at an address of their own, which gives no figures to a page (2026-12-27).
  if (flow && attr(flow.tag, "isExternalReference") === "true" && !elements(xml, "DimensionList").length) throw new Error(`the institute lists '${nameIn(flow.body)}' but keeps its figures elsewhere, where Quopt Studio cannot read them; choose another table`);
  const used = usedCodes(xml, flow && attr(flow.tag, "id"));
  const dims = dimensionsOf(xml).map((id) => {
    const codes = of[id]?.codes ?? [], some = used[id] ? codes.filter((c) => used[id].has(c.id)) : [];
    return { id, ...(of[id]?.name ? { name: of[id].name } : {}), codes: some.length ? some : codes };
  });
  const unit = Object.values(of).find((d) => isUnit(d.id)) ?? elements(xml, "Attribute").map(part).find((d) => isUnit(d.id));
  return { title: flow ? nameIn(flow.body) : "", dims, ...(unit?.codes.length ? { units: Object.fromEntries(unit.codes.map((c) => [c.id, c.title])) } : {}) };
}
const isUnit = (id) => /^(UNIT|UNIT_MEASURE)$/i.test(id ?? "");
// {dimension: Set of codes} that hold data, from the constraints of type Actual on this dataflow.
function usedCodes(xml, flow) {
  const out = {};
  for (const c of elements(xml, "ContentConstraint")) {
    if (attr(c.tag, "type") !== "Actual") continue;
    const on = elements(c.body, "Dataflow").map((d) => refTo(d.body, "Dataflow")).filter(Boolean).map((t) => attr(t, "id"));
    if (on.length && !on.includes(flow)) continue;
    for (const r of elements(c.body, "CubeRegion")) {
      if (attr(r.tag, "include") === "false") continue;
      for (const k of elements(r.body, "KeyValue")) { const set = (out[attr(k.tag, "id")] ??= new Set()); for (const v of elements(k.body, "Value")) set.add(unxml(v.body)); }
    }
  }
  return out;
}

// The last observations of every series of a key: what the choice holds, before it is added.
export function previewUrl(ref, n = 1) {
  const u = dataUrl({ ...ref, start: undefined, end: undefined }).slice(0, -SDMX_HINT.length);
  return `${u}${u.includes("?") ? "&" : "?"}lastNObservations=${n}${SDMX_HINT}`;
}
// Cells of a CSV text, quotes included ("a, b").
function csvRows(text) {
  const out = [[]];
  let cell = "", quoted = false;
  const s = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { out.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { out.at(-1).push(cell.replace(/\r$/, "")); cell = ""; out.push([]); }
    else cell += c;
  }
  if (cell || out.at(-1).length) out.at(-1).push(cell);
  return out.filter((r) => r.length > 1);
}
// The series of an SDMX-CSV answer: [{key, title, unit, period, value}], the last observation of each.
export function seriesOf(csv, dims) {
  const [head = [], ...rows] = csvRows(csv);
  const at = Object.fromEntries(head.map((h, i) => [h.toUpperCase(), i]));
  if (at.TIME_PERIOD == null || at.OBS_VALUE == null) throw new Error("this answer is no SDMX-CSV with figures");
  const by = new Map();
  for (const r of rows) {
    const key = dims.map((d) => r[at[d.toUpperCase()]]).join("."), v = r[at.OBS_VALUE], period = r[at.TIME_PERIOD] ?? "";
    if (by.has(key) && by.get(key).period >= period) continue;
    by.set(key, { key, title: r[at.TITLE_COMPL] || r[at.TITLE] || "", unit: r[at.UNIT] ?? r[at.UNIT_MEASURE] ?? "", period, value: v === "" || v == null || v === "NaN" ? null : Number(v), ...(Number(r[at.UNIT_MULT]) ? { mult: Number(r[at.UNIT_MULT]) } : {}) });
  }
  return [...by.values()];
}
// The same series in words, from the code names of its table: a title where the institute
// gives none (what differs between the series; of a single one everything), and the unit
// with its multiplier ("thousands, persons").
const MULT = { 3: "thousands", 6: "millions", 9: "billions" };
export function describeSeries(list, table) {
  const parts = list.map((x) => x.key.split("."));
  const vary = table.dims.map((d, i) => i).filter((i) => new Set(parts.map((p) => p[i])).size > 1);
  const show = vary.length ? vary : table.dims.map((d, i) => i);
  const nameOf = (i, c) => (c === "_Z" ? "" : table.dims[i].codes.find((x) => x.id === c)?.title ?? c);
  return list.map(({ mult, ...x }, n) => ({ ...x, title: x.title || show.map((i) => nameOf(i, parts[n][i])).filter(Boolean).join(" · "),
    unit: [mult && (MULT[mult] ?? `× 10^${mult}`), table.units?.[x.unit] ?? x.unit].filter(Boolean).join(", ") }));
}
// The dimensions that take several codes in a key, besides the area: io.sdmx_source
// must keep them as columns, or the answer holds several series per area and period.
export function keepOf(dims, key) {
  const area = AREA_DIMS.map((a) => dims.find((d) => d.toUpperCase() === a)).find(Boolean), parts = String(key).split(".");
  const open = (d, i) => parts.length !== dims.length || parts[i] === "" || parts[i] === "*" || parts[i].includes("+");
  return dims.filter((d, i) => d !== area && open(d, i));
}
const AREA_DIMS = ["REF_AREA", "GEO", "COUNTRY", "REGION"]; // as io_sdmx_source.py AREA_COLUMNS
// What a source says about its dimensions, by the name the column has after io.sdmx_source: the area
// (Eurostat's geo) is called ref_area there, every other dimension keeps its name in lower case.
export function dimTitles(dims) {
  const area = AREA_DIMS.find((a) => dims.some((d) => d.id.toUpperCase() === a));
  return Object.fromEntries(dims.filter((d) => d.name).map((d) => [d.id.toUpperCase() === area ? "ref_area" : d.id.toLowerCase(), d.name]));
}

// A data entry for the model file (SPEC-004 §2e).
export function sdmxEntry(ref, extra = {}) {
  const p = profileOf(ref.provider);
  return { title: extra.title ?? `${p.name}: ${ref.flow}`, sdmx: { ...ref, provider: ref.provider.toUpperCase() }, source: dataUrl(ref), read_only: true,
    licence: p.thirdParty?.(String(ref.flow).toUpperCase(), ref.key) ? THIRD_PARTY : p.licence, attribution: p.attribution, ...extra };
}

export const THIRD_PARTY = "third-party data: needs the permission of its originator";

// The fields a definition may carry, in the order they are compared.
export const DEFINITION_FIELDS = ["measure", "unit", "age", "sex", "population", "method", "adjustment", "frequency", "coverage", "notes"];

// Where definitions differ: one row per field that is not the same in every source.
// defs: [{name, provider, definition}]. Returns {fields: [...], rows: [[field, v1, v2, ...]], text}.
export function definitionDiffs(defs) {
  const withDef = defs.filter((d) => d.definition && typeof d.definition === "object");
  const rows = [];
  for (const f of DEFINITION_FIELDS) {
    const vals = withDef.map((d) => (d.definition[f] ?? "").toString().trim());
    if (vals.every((v) => !v)) continue;
    if (new Set(vals.map((v) => v.toLowerCase())).size > 1) rows.push([f, ...vals.map((v) => v || "not stated")]);
  }
  const names = withDef.map((d) => d.name);
  const missing = defs.filter((d) => !withDef.includes(d)).map((d) => d.name);
  const text = !withDef.length ? "None of these sources states its definition."
    : rows.length ? `The definitions differ in ${rows.length} point(s): ${rows.map((r) => `${r[0]} (${names.map((n, i) => `${n}: ${r[i + 1]}`).join("; ")})`).join(". ")}. Compare the values with that in mind.`
    : "The stated definitions are the same.";
  return { columns: ["field", ...names], rows, text: missing.length ? `${text} No definition stated for: ${missing.join(", ")}.` : text };
}
