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
// Find sources for a research question (ROADMAP A9d, ADR-0037). A rule-based
// search over the local index data/source_index.json (dataflow and table
// titles of Eurostat, the OECD, the ILO, CBS, the ECB and the ABS, indicators of the World Bank, and titles of offices outside Europe, with themes): the question's
// words are expanded with bilingual synonyms per concept, tables are scored
// on the concepts they name (rarer concepts weigh more) and on the area the
// question names, and the best candidates per provider are returned. From
// size S the language model may pass extra words (synonyms, other languages);
// from size M it ranks and explains the candidates it gets back.
import { PACKS } from "../locales/index.js";

// Concept groups: a title that holds one of the phrases names the concept.
// The phrases come from the phrase packs (app/locales, discover), every language
// together, joined by |. A * ends a prefix (unemploy* finds
// unemployment and unemployed); other phrases match as words, plural allowed.
// In the question a phrase may also sit inside a Dutch compound (loongroei).
export const CONCEPTS = Object.keys(PACKS[0].discover.concepts).map((name) => [name, PACKS.flatMap((p) => p.discover?.concepts?.[name] ?? []).join("|")]);
// The main table of a concept per provider: the one an expert would start
// with. Ranked first when the question names that concept.
export const HEADLINES = {
  unemployment: ["une_rt_a", "une_rt_m", "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0", "DF_UNE_2EAP_SEX_AGE_RT", "DF_UNE_DEAP_SEX_AGE_RT", "LF", "80590ned", "SL.UEM.TOTL.ZS"],
  wages: ["earn_nt_net", "lc_lci_r2_a", "nama_10_lp_ulc", "OECD.ELS.SAE,DSD_EARNINGS@AV_AN_WAGE,1.0", "WPI", "AWE", "85663NED"],
  inflation: ["prc_hicp_manr", "prc_hicp_aind", "OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0", "86141NED", "CPI", "HICP", "FP.CPI.TOTL.ZG"],
  gdp: ["nama_10_gdp", "tec00115", "OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD,1.1", "85879NED", "85880NED", "ANA_AGG", "NY.GDP.MKTP.CD", "NY.GDP.MKTP.KD.ZG", "NY.GDP.PCAP.CD"],
  emissions: ["env_air_gge", "OECD.ENV.EPI,DSD_AIR_GHG@DF_AIR_GHG,1.0", "85669NED", "EN.GHG.CO2.PC.CE.AR5", "EN.GHG.ALL.MT.CE.AR5"],
  houses: ["prc_hpi_a", "prc_hpi_q", "OECD.SDD.TPS,DSD_RHPI@DF_RHPI_ALL,1.1", "OECD.ECO.MPD,DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES,1.0", "85773NED", "RES_DWELL_ST", "RESR"],
  interest: ["FM", "MIR", "IRS", "YC"],
  exchange: ["EXR"],
  money: ["BSI"],
  life_expectancy: ["SP.DYN.LE00.IN"],
  poverty: ["SI.POV.DDAY"],
  births: ["SP.DYN.TFRT.IN"],
  households: ["71486ned"],
  moves: ["84547NED", "60048ned"],
  forecast: ["proj_23np", "proj_19np", "86474NED"],
  population: ["demo_pjan", "OECD.ELS.SAE,DSD_POPULATION@DF_POP_ALL,1.0", "85496NED", "ERP_Q", "SP.POP.TOTL"],
};
const PHRASES = CONCEPTS.map(([, w]) => w.split("|"));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RE = PHRASES.map((ps) => new RegExp(`(^|[^a-z0-9])(${ps.map((p) => (p.endsWith("*") ? esc(p.slice(0, -1)) : `${esc(p)}(s|es|en|n)?(?![a-z0-9])`)).join("|")})`));
// In a question: also inside a compound word, for phrases of 4 letters or more.
// A question word may start with a phrase (loon in loongroei) or end with it
// (groei in loongroei), so Dutch compounds are understood.
const questionRe = (ps) => new RegExp(ps.map((p) => { const b = esc(p.replace(/\*$/, "")); return b.length >= 4 ? `(^|[^a-z0-9])${b}|${b}(?![a-z0-9])` : `(^|[^a-z0-9])${b}(?![a-z0-9])`; }).join("|"));
const RE_Q = PHRASES.map(questionRe);
// The office of a language's own country, for a question in that language alone: "huizenprijzen", not "house prices".
const HOME = PACKS.map((p) => ({ home: p.discover?.home, re: questionRe(Object.values(p.discover?.concepts ?? {}).flat()) }));

// Words that name an area (from the phrase packs), and the providers that cover it best.
const area = (key) => new RegExp(`\\b(${PACKS.flatMap((p) => p.discover?.areas?.[key] ?? []).join("|")})\\b`, "i");
const AREAS = [
  [area("world"), { OECD: 2, ILO: 2, WB: 2.5, OWID: 2, ESTAT: 0.5 }],
  [area("europe"), { ESTAT: 2, ECB: 1.5, OECD: 0.5 }],
  [area("netherlands"), { CBS: 2.5, ESTAT: 0.5 }],
  [area("australia"), { ABS: 2.5 }],
  [/\b(oecd)\b/i, { OECD: 3 }], [/\b(eurostat)\b/i, { ESTAT: 3 }], [/\b(ilo|ilostat)\b/i, { ILO: 3 }], [/\b(cbs|statline)\b/i, { CBS: 3 }], [/\b(ecb)\b/i, { ECB: 3 }],
  [/\babs\b|\baustralian bureau of statistics\b/i, { ABS: 3 }],
  // One country each: named in the languages of the phrase packs (English and Dutch).
  [/\bcanad(a|ian|ees|ese)\b|\bstatistics canada\b/i, { STATCAN: 6 }], [/\bmalaysian?\b|\bmaleisi(ë|e|sch|sche)\b/i, { MALAYSIA: 6 }], [/\bsingapore(an)?\b|\bsingaporese?\b/i, { SINGAPORE: 6 }],
  [/\bisra(el|eli|ël|elische?|ëlische?)\b/i, { ILCBS: 6 }], [/\b(uae|emirat\w*|dubai|abu dhabi|vae)\b/i, { UAE: 6 }], [/\bunicef\b|\bchild(ren)?\b|\bkind(eren)?\b/i, { UNICEF: 2.5 }],
  [/\b(world ?bank|wereldbank)\b/i, { WB: 3 }], [/\b(our world in data|owid)\b/i, { OWID: 3 }],
];
const STOP = new Set(PACKS.flatMap((p) => p.discover?.stop ?? []));
export const PROVIDERS = { ESTAT: "Eurostat", OECD: "OECD", ILO: "ILOSTAT", CBS: "CBS StatLine", ECB: "ECB", ABS: "Australian Bureau of Statistics", WB: "World Bank", OWID: "Our World in Data",
  UNICEF: "UNICEF", STATCAN: "Statistics Canada", MALAYSIA: "Malaysia (data.gov.my)", SINGAPORE: "Singapore (data.gov.sg)", ILCBS: "Israel Central Bureau of Statistics", UAE: "United Arab Emirates (FCSC)" };

const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const has = (text, word) => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(text);

// The concepts a question names: indexes into CONCEPTS.
export function conceptsOf(text, extra = []) {
  const t = norm(text), out = new Set(), HH = CONCEPTS.findIndex(([n]) => n === "households"), HOUSES = CONCEPTS.findIndex(([n]) => n === "houses");
  RE_Q.forEach((re, i) => { if (re.test(t)) out.add(i); });
  if (out.has(HH) && !RE_Q[HOUSES].test(t.replace(/[a-z0-9]*huishoud[a-z0-9]*/g, " "))) out.delete(HOUSES); // "huishoudens" are no houses (2026-12-27)
  const UN = CONCEPTS.findIndex(([n]) => n === "unemployment"), EMP = CONCEPTS.findIndex(([n]) => n === "employment");
  if (out.has(UN) && !/(^|[^a-z])(employment|employed|werkgelegenheid)/.test(t)) out.delete(EMP); // unemployment is not employment
  for (const w of extra) { const n = norm(w); CONCEPTS.forEach(([name], i) => { if (name === n || RE[i].test(n)) out.add(i); }); }
  return [...out];
}

// Index rows: [provider, id, title_en, title_nl, from, to, themes].
// Returns {concepts, candidates: [{provider, id, title, from, to, score, matched}]}.
export function discover(index, question, { extraWords = [], perProvider = 5, limit = 15, providers = null } = {}) {
  const want = conceptsOf(question, extraWords);
  const words = norm([question, ...extraWords].join(" ")).match(/[a-z0-9][a-z0-9-]{3,}/g) ?? [];
  const items = index.items ?? [];
  const named = want.map((c) => CONCEPTS[c][0]);
  const besides = words.filter((w) => !STOP.has(w) && !AREAS.some(([re]) => re.test(w)) && !conceptsOf(w).some((c) => CONCEPTS[c][0] === "households")); // "income households", "household waste"
  // The main tables of houses are about their price, not about "energy use of homes"; that of households counts them.
  const main = (name) => (name === "houses" ? named.every((n) => ["houses", "prices", "growth", "inflation"].includes(n)) : name === "households" ? named.length === 1 && !besides.length && !["ESTAT", "WB"].some((p) => (area[p] ?? 1) > 1) : true); // of the Netherlands: not for "households in Europe"
  if (!want.length && !words.length) return { concepts: [], candidates: [] };
  // Rarer concepts weigh more: idf over the index.
  const df = new Map(want.map((c) => [c, 0]));
  const rows = items.map((r) => { const t = norm(`${r[2]} ${r[3]}`); const cs = want.filter((c) => RE[c].test(t)); cs.forEach((c) => df.set(c, df.get(c) + 1)); return [r, t, cs]; });
  // A long word that no title has, in a question without a known concept: what it starts with ("echtscheidingen", "verkeersdoden"; 2026-12-27).
  const near = want.length ? [] : words.filter((w) => w.length > 8 && !STOP.has(w)).flatMap((w) => {
    if (rows.some(([, t]) => has(t, w))) return [];
    for (let n = w.length - 1; n >= 8; n--) if (rows.some(([, t]) => has(t, w.slice(0, n)))) return [w.slice(0, n)];
    return [];
  });
  const idf = new Map([...df].map(([c, n]) => [c, Math.log((items.length + 1) / (n + 1))]));
  const area = { ABS: 0.4, STATCAN: 0.3, MALAYSIA: 0.3, SINGAPORE: 0.3, ILCBS: 0.3, UAE: 0.3 }; // one country: in front only when that country is asked for
  for (const [re, w] of AREAS) if (re.test(question)) for (const [p, x] of Object.entries(w)) area[p] = Math.max(area[p] ?? 1, x);
  const spoken = HOME.filter((h) => h.re.test(norm(question)));
  if (spoken.length === 1 && spoken[0].home && !AREAS.some(([re]) => re.test(question))) for (const [p, x] of Object.entries(spoken[0].home)) area[p] = Math.max(area[p] ?? 1, x);
  const asked = norm(question).split(/[\s,;:()"'?]+/).filter((w) => w.length > 3 && /\d/.test(w) && !/^(19|20)\d\d$/.test(w)), whole = norm(question).trim(); // a table number, or a title copied from the source
  const exact = words.filter((w) => !STOP.has(w)).map((w) => new RegExp(`(^|[^a-z0-9])${w}(?![a-z0-9-])`));
  const scored = [];
  for (const [r, t, cs] of rows) {
    if (providers && !providers.includes(r[0])) continue;
    if (r[1].includes("$")) continue; // Eurostat's derived views of a dataset
    let s = cs.reduce((a, c) => a + idf.get(c), 0);
    s += [...words, ...near].filter((w) => !STOP.has(w) && has(t, w)).length * (want.length ? 0.3 : 1); // other words of the question
    s += exact.filter((re) => re.test(t)).length * 0.1; // the very word: "inkomen" before "inkomensbeoordeling"
    if (whole.length > 11 && whole.includes(" ") && t.trim() === whole) s += 100;
    if (asked.length && asked.includes(r[1].toLowerCase())) s += 200;
    if (cs.length && RE[cs[0]].test(t.slice(0, 30))) s *= 1.3; // the title starts with what is asked
    if (cs.some((c) => main(CONCEPTS[c][0]) && HEADLINES[CONCEPTS[c][0]]?.includes(r[1]))) s *= 4; // a main table of what is asked (2.5 let a narrow table win once ILO was in the index)
    if (/^\s*caribisch n/.test(t) && !/caribi|bonaire|saba|eustatius/i.test(question)) s *= 0.6; // the Caribbean Netherlands: a part of the country, behind the table of the whole
    if (r[7] > 3) s *= 0.5; // the World Bank's databases on one subject, next to its main ones
    if (r[0] === "ESTAT" && /^(enpe|med|cpc|eu|isoc_env)_/.test(r[1])) s *= 0.6; // neighbourhood and side tables
    if (s <= 0) continue;
    if (want.length > 1 && cs.length === want.length) s *= 1.5; // all concepts of the question
    s *= area[r[0]] ?? 1;
    s /= 1 + Math.max(0, t.length - 80) / 200; // a short, plain title is more likely the main table
    if (r[5] && Number(r[5]) < new Date().getFullYear() - 6) s *= 0.5; // stopped long ago
    scored.push({ provider: r[0], id: r[1], title: r[2] || r[3], ...(r[2] && r[3] ? { title_nl: r[3] } : {}), from: r[4] || null, to: r[5] || null, score: Math.round(s * 100) / 100, matched: cs.map((c) => CONCEPTS[c][0]) });
  }
  scored.sort((a, b) => b.score - a.score);
  const per = {}, out = [];
  for (const c of scored) { if ((per[c.provider] = (per[c.provider] ?? 0) + 1) <= perProvider) out.push(c); if (out.length >= limit) break; }
  return { concepts: want.map((c) => CONCEPTS[c][0]), candidates: out };
}
