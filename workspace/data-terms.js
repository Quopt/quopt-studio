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
//
//
// What a person may do with a dataset, in plain words (owner, 2026-12-22): may I use it,
// also commercially; what must I name; what is not allowed; where are the full terms. The
// answer follows from the licence and the source in the data entry of the model file, so it
// also works for a model that someone else made. Shown where data is added, on the Data
// page, under charts and in exports; the assistant reads it with read_data_terms.
// It is a summary: the text of the publisher decides, and every answer links to it.
// The terms were read on 2026-12-22. Tests: tests/data-terms.test.mjs.

import { PROFILES, sdmxEntry } from "./sdmx.js";
import { JSONSTAT_OFFICES } from "./jsonstat.js";
import { OPEN_SOURCES } from "./open-data.js";
import { licenceName } from "./help.js";

const OPEN = "You may use, change and share these data, also commercially";
const NAME = "Name the source", CHANGED = "Say so when you changed or recalculated the figures";
const NO_ENDORSE = "Do not suggest that the publisher supports you or your work";
// Publishers with terms of their own. By adapter, as in data/sources.json.
const OWN = {
  "sdmx:ECB": { summary: "You may use and share these data, also commercially, under the ECB's own terms", must: ["Name the ECB as the source", "Leave the original figures and their descriptions as they are, and say so when you calculate something from them, such as a growth rate", "If you sell something with these figures in it, tell buyers that the figures are free at the ECB"], not: ["Data that the ECB has from third parties needs the permission of its maker"] },
  "opendata:STATCAN": { url: "https://statcan.gc.ca/reference/licence", must: ["Name the source: “Statistics Canada”, the name of the table and its date, and that it is reproduced “as is” with permission", "For your own calculations write “Adapted from Statistics Canada”, the name of the table and its date, and that this is no endorsement"], not: [NO_ENDORSE, "Do not combine the data with other data to identify people or companies"] },
  "opendata:BOC": { url: "https://www.bankofcanada.ca/terms/", must: ["Name the Bank of Canada as the source", CHANGED, "If you sell something with these figures in it, tell buyers that the figures are free at the Bank of Canada"], not: [NO_ENDORSE, "Exchange rates are indicative: they are not meant as a benchmark for trades"] },
  "opendata:GEOSTAT": { url: "https://geostat.ge/en/page/monacemta-gamoyenebis-pirobebi", must: ["Name Geostat as the source"], not: [] },
  "opendata:SINGAPORE": { url: "https://data.gov.sg/open-data-licence", must: ["Name the dataset, the date you read it and data.gov.sg, with a link to the licence, where people can see it"], not: ["Do not suggest that your work is official or supported by the agency"] },
  "opendata:ILCBS": { url: "https://www.cbs.gov.il/en/Pages/Enduser-license.aspx", must: ["Name the Israel Central Bureau of Statistics, the series, the date you read it and the licence, with a link"], not: ["Do not present the figures in a misleading way", NO_ENDORSE, "Do not combine the data with other data to identify people or companies"] },
  "opendata:NYFED": { url: "https://www.newyorkfed.org/privacy/termsofuse", must: ["Show the notice of the New York Fed with the figures (it is in the source line)", CHANGED], not: [NO_ENDORSE, "A product named after a rate, such as SOFR, needs a disclaimer that it is not affiliated with the New York Fed"] },
};
// Sources where a part of the data has other terms; the app shows them when you choose it.
const SOME = { worldbank: "Some indicators have a stricter licence; it shows when you choose one", owid: "Some charts hold figures of others with a stricter licence; it shows when you preview or add one" };
// Where a publisher under a standard licence explains it.
const PAGES = { "opendata:UNHCR": "https://www.unhcr.org/terms-use-datasets", "opendata:PSA": "https://openstat.psa.gov.ph/Terms" };

// The source of a data entry, as its adapter name; "" for a file of your own.
// Data copied into the model file lose their address but keep licence and attribution.
export function adapterOf(e) {
  const same = (o) => o.licence === e?.licence && !!e?.attribution && o.attribution === e.attribution;
  const kept = () => [...Object.entries(PROFILES).map(([k, o]) => [`sdmx:${k}`, o]), ...Object.entries(OPEN_SOURCES).map(([k, o]) => [`opendata:${k}`, o])].find(([, o]) => same(o))?.[0] ?? "";
  return e?.sdmx ? `sdmx:${e.sdmx.provider}` : e?.cbs ? "cbs" : e?.worldbank ? "worldbank" : e?.owid ? "owid" : e?.jsonstat ? `jsonstat:${e.jsonstat.office}` : e?.opendata ? `opendata:${e.opendata.source}` : kept();
}
// An older model file may name the source and not its licence: then the source's own licence
// counts. The World Bank, Our World in Data and portals have one per table, so there it stays unknown.
function sourceLicence(e) {
  if (e?.sdmx) return PROFILES[e.sdmx.provider] ? sdmxEntry(e.sdmx).licence : "";
  if (e?.cbs) return "CC BY 4.0";
  const o = e?.jsonstat ? JSONSTAT_OFFICES[e.jsonstat.office] : e?.opendata ? OPEN_SOURCES[e.opendata.source] : null;
  return o && !o.portal ? o.licence : "";
}
const CC = (kind, v, igo) => `https://creativecommons.org/${kind === "zero" ? "publicdomain" : "licenses"}/${kind}/${v}/${igo ? "igo/" : ""}`;

// {state, licence, summary, must: [], not: [], url, page}. url: the licence or the terms; page:
// what the publisher says, when that is another page. state: open (use it, at most with
// conditions), limits (a use is forbidden or needs permission), check (the app cannot tell),
// none (no licence stated).
export function termsOf(entry, adapter = adapterOf(entry)) {
  const raw = String(entry?.licence ?? entry?.license ?? sourceLicence(entry)).trim(), licence = licenceName(raw).replace(/^CC0-1\.0$/, "CC0 1.0"), l = licence.toLowerCase();
  const page = PAGES[adapter] ?? (adapter.startsWith("sdmx:") ? PROFILES[adapter.slice(5)]?.terms : null) ?? null;
  const out = (state, summary, must = [], not = [], url = page) => ({ state, licence: licence || "not stated", summary, must, not, url, page: page === url ? null : page });
  if (!l) return out("none", "No licence is stated with these data. If you did not make them yourself, ask the maker before you share or sell anything made with them");
  if (/third-party data/.test(l)) return out("limits", "These figures belong to a third party: you need the permission of their maker before you publish or sell anything made with them");
  if (/not to be passed on/.test(l)) return out("limits", "The maker does not allow these figures to be passed on");
  if (/^not checked/.test(l)) return out("check", "The licence of these data is not known. Read it at the source before you share or sell anything made with them");
  const nc = /non-?commercial|\bnc\b/.test(l), nd = /no-?deriv|\bnd\b/.test(l), sa = /share-?alike|\bsa\b|\bodbl\b/.test(l);
  if (nc || nd || sa) {
    return out("limits", nc ? "You may use these data, but not commercially" : nd ? "You may share these data only unchanged" : "You may use these data, also commercially, but what you make with them must get the same licence",
      [NAME, ...(sa && nc ? ["Share what you make under the same licence"] : [])], [...(nc ? ["No commercial use"] : []), ...(nd ? ["Do not share a changed version"] : [])]);
  }
  const own = OWN[adapter];
  if (own) return out("open", own.summary ?? `${OPEN}, under the publisher's own terms`, own.must, own.not, own.url ?? page);
  const v = /(\d\.\d)/.exec(l)?.[1];
  if (/^cc0|cc-zero|^creative commons 1\.0 universal/.test(l)) return out("open", `${OPEN}, without conditions`, [], [], CC("zero", "1.0"));
  if (/^(licenseref-)?(us )?(u\.s\. )?public ?domain/.test(l)) return out("open", `${OPEN}; they are in the public domain`, [], adapter.startsWith("opendata:") ? [NO_ENDORSE] : []);
  if (/^licenseref-facts/.test(l)) return out("open", `${OPEN}: these are facts, without copyright`);
  if (/^(cc by|creative commons (by|attribution))/.test(l)) return out("open", `${OPEN}, if you name the source`, [NAME, "Name the licence, with a link to it", CHANGED], [NO_ENDORSE], CC("by", v ?? "4.0", /igo/.test(l)));
  if (/^(ogl|open government licen[cs]e|odc-by|open data commons attribution)/.test(l)) return out("open", `${OPEN}, if you name the source`, [NAME, "Name the licence"], [NO_ENDORSE]);
  if (/^free use with the source named$/.test(l)) return out("open", `${OPEN}, if you name the source`, [NAME]);
  return out("check", `These data have their own licence (${licence}), which the app has not read. Read it before you share or sell anything made with them`);
}

// The terms of a connected source as a whole, before a table is chosen.
export function termsOfSource(adapter, licence) {
  const o = adapter?.startsWith("opendata:") ? OPEN_SOURCES[adapter.slice(9)] : null;
  if (o?.portal) return { state: "open", licence: "Per dataset", summary: "Every dataset has its own licence. Only datasets that you may use, also commercially, are found and added; the terms show when you choose one", must: [], not: [], url: null, page: null };
  const t = termsOf({ licence: o?.licence ?? PROFILES[adapter?.slice(5)]?.licence ?? licence }, adapter);
  return SOME[adapter] ? { ...t, not: [SOME[adapter], ...t.not] } : t;
}
// One text for exports, the log and the assistant.
export const termsText = (t) => [t.summary, ...t.must, ...t.not].join(". ") + `.${t.url ? ` Full terms: ${t.url}` : ""}`;
