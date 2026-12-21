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

// One profile per institute. Licences checked 2026-12-17 (exploration, ADR-0032);
// a source with a restriction on use is not given a profile (owner, 2026-12-17).
export const PROFILES = {
  ESTAT: {
    name: "Eurostat", base: "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1", agency: "ESTAT",
    query: { format: "SDMX-CSV" }, catalogue: "dataflow/ESTAT/all/latest",
    flowRef: (flow) => flow, area: "two-letter codes (EL = Greece); io.sdmx_source makes them ISO alpha-3",
    // Eurostat answers 400 to dataflow?references=datastructure (seen 2026-12-18); its structure has the flow's id.
    structure: (flow) => `datastructure/ESTAT/${flow.toUpperCase()}`,
    licence: "CC BY 4.0", attribution: "Source: Eurostat", terms: "https://ec.europa.eu/eurostat/about-us/policies/copyright",
    notes: ["Large answers can be delivered later (asynchronously); always ask with a filter."],
  },
  OECD: {
    name: "OECD", base: "https://sdmx.oecd.org/public/rest", agency: null,
    query: {}, catalogue: "dataflow/all",
    flowRef: (flow) => flow, area: "ISO alpha-3",
    licence: "CC BY 4.0", attribution: "Source: OECD", terms: "https://www.oecd.org/en/about/terms-conditions.html",
    limit: { per_hour: 60 },
    notes: ["At most 60 data downloads per hour; requests over a VPN are refused.", "The key must have exactly as many parts as the dataflow has dimensions."],
  },
  ECB: {
    name: "European Central Bank", base: "https://data-api.ecb.europa.eu/service", agency: "ECB",
    query: { format: "csvdata" }, catalogue: "dataflow/ECB",
    flowRef: (flow) => flow, area: "varies per dataflow (currency, country)",
    licence: "ECB reuse with attribution", attribution: "Source: ECB", terms: "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
    notes: ["Quote the ECB as the source; say so when you changed the figures."],
  },
  ABS: {
    name: "Australian Bureau of Statistics", base: "https://data.api.abs.gov.au/rest", agency: "ABS",
    query: {}, catalogue: "dataflow/ABS",
    flowRef: (flow) => (flow.includes(",") ? flow : `ABS,${flow}`), area: "Australian regions (ASGS codes)",
    licence: "CC BY 4.0", attribution: "Source: ABS", terms: "https://www.abs.gov.au/website-privacy-copyright-and-disclaimer",
    notes: ["Changed figures are credited as \"Based on ABS data\"."],
  },
  ILO: {
    name: "ILO (ILOSTAT)", base: "https://sdmx.ilo.org/rest", agency: "ILO",
    query: {}, catalogue: "dataflow/ILO/all/latest",
    flowRef: (flow) => (flow.includes(",") ? flow : `ILO,${flow},1.0`), area: "ISO alpha-3",
    licence: "CC BY 4.0", attribution: "Source: ILOSTAT", terms: "https://ilostat.ilo.org/about/terms-of-use/",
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

// The address of a dataflow with its data structure (to learn the dimension order).
export function structureUrl(ref) {
  const p = profileOf(ref.provider);
  if (p.structure) return `${p.base}/${p.structure(ref.flow)}`;
  const f = p.flowRef(ref.flow).split(",");
  const [agency, id, version] = f.length === 3 ? f : f.length === 2 ? [...f, "latest"] : [p.agency ?? "all", f[0], "latest"];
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

// A data entry for the model file (SPEC-004 §2e).
export function sdmxEntry(ref, extra = {}) {
  const p = profileOf(ref.provider);
  return { title: extra.title ?? `${p.name}: ${ref.flow}`, sdmx: { ...ref, provider: ref.provider.toUpperCase() }, source: dataUrl(ref), read_only: true,
    licence: p.licence, attribution: p.attribution, ...extra };
}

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
