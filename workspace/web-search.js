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
// Web search for the assistant (owner, 2026-12-20), opt-in and off by default: the
// search words of a question leave the computer only when the person turned it on
// in Settings. The browser asks the services itself (no proxy on our server); the
// Content-Security-Policy lets it only after turning on adds their hosts (and a
// reload). Each tool returns a few short, cited results, so it fits 4096 tokens.
//   search_news       GDELT DOC 2.0 API: articles by words, country and period
//                     (titles and links only; GDELT allows any use with citation)
//   search_reference  Wikipedia (MediaWiki API, origin=*): a short excerpt per page,
//                     shown with attribution (text CC BY-SA 4.0, never stored)
//   look_up_term  Eurostat Statistics Explained (MediaWiki API, origin=*): the
//                     official definition of a statistical term (CC BY 4.0)
//   check_fact      Wikidata (origin=*): one property of one subject, with the date and
//                     the source of the value (CC0)
//   check_paper  does a DOI exist: Crossref, then DataCite (datasets, software); or
//                     articles on a subject: DOAJ (open access journals), Crossref for all
//                     journals (public metadata; abstracts are not used, they can be copyrighted)
//   web_search        a search engine the installation configures (SITE.webSearch,
//                     a URL with {q}, e.g. a SearXNG with format=json)

export const GDELT_HOST = "api.gdeltproject.org";
export const wikiHost = (lang) => `${/^[a-z]{2,3}$/.test(lang) ? lang : "en"}.wikipedia.org`;
export const WIKIDATA_HOST = "www.wikidata.org";
export const CROSSREF_HOST = "api.crossref.org";
export const DATACITE_HOST = "api.datacite.org";
export const DOAJ_HOST = "doaj.org";
export const EXPLAINED_HOST = "ec.europa.eu"; // Eurostat's host: a trusted data host already
export const WEB_HOSTS = [GDELT_HOST, wikiHost("en"), wikiHost("nl"), WIKIDATA_HOST, CROSSREF_HOST, DATACITE_HOST, DOAJ_HOST, EXPLAINED_HOST];

const clip = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// "2020", "2020-03" or "2020-03-15" -> GDELT's YYYYMMDDHHMMSS (start or end of that period).
export function gdeltTime(s, end = false) {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const [y, mo, d] = [m[1], m[2], m[3]];
  if (!end) return `${y}${mo ?? "01"}${d ?? "01"}000000`;
  const lastDay = d ?? String(new Date(Date.UTC(Number(y), Number(mo ?? 12), 0)).getUTCDate()).padStart(2, "0");
  return `${y}${mo ?? "12"}${lastDay}235959`;
}
export function gdeltUrl({ query, country = "", from = "", to = "", max = 8 }) {
  const q = `${String(query ?? "").trim()}${country ? ` sourcecountry:${String(country).replace(/[^A-Za-z]/g, "")}` : ""}`;
  const u = new URL(`https://${GDELT_HOST}/api/v2/doc/doc`);
  u.search = new URLSearchParams({ query: q, mode: "ArtList", format: "json", maxrecords: String(Math.min(10, Math.max(1, Number(max) || 8))), sort: "HybridRel",
    ...(gdeltTime(from) ? { startdatetime: gdeltTime(from) } : {}), ...(gdeltTime(to, true) ? { enddatetime: gdeltTime(to, true) } : {}) }).toString();
  return u.href;
}
// GDELT's answer -> {text, results}; seendate is "20200315T120000Z".
export function gdeltResults(json, query) {
  const arts = Array.isArray(json?.articles) ? json.articles : [];
  const results = arts.slice(0, 10).map((a) => ({ title: clip(a.title, 140), date: String(a.seendate ?? "").replace(/^(\d{4})(\d{2})(\d{2}).*/, "$1-$2-$3"), source: a.domain ?? "", country: a.sourcecountry ?? "", url: a.url }));
  return { text: results.length ? `${results.length} news article(s) for “${query}” (GDELT, gdeltproject.org; cite the source and date):` : `No news articles found for “${query}” in GDELT.`, results };
}
export function wikiUrl({ query, lang = "en", max = 3 }) {
  const u = new URL(`https://${wikiHost(lang)}/w/api.php`);
  u.search = new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: String(query ?? ""), gsrlimit: String(Math.min(5, Math.max(1, Number(max) || 3))),
    prop: "extracts|info", exintro: "1", explaintext: "1", exsentences: "3", exlimit: "max", inprop: "url" }).toString();
  return u.href;
}
export function wikiResults(json, query, lang = "en") {
  const pages = Object.values(json?.query?.pages ?? {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const results = pages.map((p) => ({ title: p.title, excerpt: clip(p.extract, 360), url: p.fullurl ?? `https://${wikiHost(lang)}/wiki/${encodeURIComponent(String(p.title).replace(/ /g, "_"))}` }));
  return { text: results.length ? `${results.length} Wikipedia page(s) for “${query}” (text: Wikipedia, CC BY-SA 4.0; name Wikipedia and the page when you use it):` : `No Wikipedia page found for “${query}”.`, results };
}

// ---- Eurostat Statistics Explained: definitions
const EXPLAINED = `https://${EXPLAINED_HOST}/eurostat/statistics-explained`;
const query = (o) => new URLSearchParams(o).toString();
// Glossary pages (namespace 100) and articles (0); without a namespace the wiki finds almost nothing.
export const explainedSearchUrl = (term) => `${EXPLAINED}/api.php?${query({ action: "query", format: "json", origin: "*", list: "search", srnamespace: "0|100", srlimit: "10", srsearch: String(term ?? "").trim() })}`;
export const explainedPageUrl = (title) => `${EXPLAINED}/api.php?${query({ action: "parse", format: "json", origin: "*", redirects: "1", prop: "text", page: title })}`;
// The English titles, the page named exactly like the term first ("/de" and "/fr" are translations).
export function explainedTitles(json, term) {
  const name = (t) => t.replace(/^Glossary:/, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const want = name(String(term ?? ""));
  const titles = (json?.query?.search ?? []).map((x) => x.title).filter((t) => !/\/[a-z]{2}$/.test(t));
  return [...titles.filter((t) => name(t) === want), ...titles.filter((t) => name(t) !== want)];
}
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " };
const plain = (html) => String(html ?? "").replace(/<!--[\s\S]*?-->|<(style|script)\b[\s\S]*?<\/\1>/g, " ").replace(/<\/(p|li)>/g, " ").replace(/<[^>]*>/g, "")
  .replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => { const c = parseInt(n, x ? 16 : 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : " "; }).replace(/&([a-z]+);/g, (m, n) => ENTITIES[n] ?? " ");
export function explainedResult(json, others = []) {
  const title = json?.parse?.title;
  if (!title) return null;
  const intro = String(json.parse.text?.["*"] ?? "").split(/<div id="toc"|<h2\b/)[0]; // before the contents and the first heading
  const excerpt = clip(plain(intro), 600);
  const url = `${EXPLAINED}/index.php?title=${encodeURIComponent(title.replace(/ /g, "_")).replace(/%3A/g, ":")}`;
  const name = title.replace(/^Glossary:/, "");
  return { text: `${name}, by Eurostat (Statistics Explained, CC BY 4.0; name Eurostat when you use it): ${excerpt}${others.length ? ` Related: ${others.slice(0, 4).map((t) => t.replace(/^Glossary:/, "")).join(", ")}.` : ""} Page: ${url}`,
    results: [{ title: name, excerpt, url }] };
}

// ---- Wikidata: one fact about one subject
const wikidata = (o) => `https://${WIKIDATA_HOST}/w/api.php?${query({ format: "json", origin: "*", ...o })}`;
export const wikidataSearchUrl = (words, type = "item") => wikidata({ action: "wbsearchentities", type, language: "en", uselang: "en", limit: type === "item" ? "3" : "5", search: String(words ?? "").trim() });
export const wikidataClaimsUrl = (item, property) => wikidata({ action: "wbgetclaims", entity: item, property });
export const wikidataLabelsUrl = (ids) => wikidata({ action: "wbgetentities", props: "labels", languages: "en", languagefallback: "1", ids: [...ids].slice(0, 50).join("|") });
const idOf = (x) => /(Q\d+)$/.exec(String(x ?? ""))?.[1] ?? null;
// "+2018-09-30T00:00:00Z" with its precision (9 year, 10 month, 11 day) -> "2018-09-30".
export function wikidataDate(v) {
  const m = /^([+-])(\d+)-(\d\d)-(\d\d)/.exec(String(v?.time ?? ""));
  if (!m) return "";
  const y = `${String(Number(m[2]))}${m[1] === "-" ? " BC" : ""}`;
  return v.precision >= 11 ? `${y}-${m[3]}-${m[4]}` : v.precision === 10 ? `${y}-${m[3]}` : y;
}
// The best statements: not deprecated, the newest date first, then the preferred one. A newer
// value may stand beside a preferred older one, so the date decides (and is always shown).
export function wikidataFacts(json, property, max = 3) {
  const list = (json?.claims?.[property] ?? []).filter((c) => c.rank !== "deprecated" && c.mainsnak?.snaktype === "value").map((c) => {
    const v = c.mainsnak.datavalue.value, type = c.mainsnak.datavalue.type, ref = Object.assign({}, ...(c.references ?? []).map((r) => r.snaks ?? {}).reverse());
    const when = c.qualifiers?.P585?.[0]?.datavalue?.value;
    return { preferred: c.rank === "preferred", date: wikidataDate(when), sort: when ? String(when.time).slice(1) : "",
      amount: type === "quantity" ? String(v.amount).replace(/^\+/, "") : type === "time" ? wikidataDate(v) : type === "string" ? v : type === "monolingualtext" ? v.text : "",
      item: type === "wikibase-entityid" ? v.id : null, unit: type === "quantity" ? idOf(v.unit) : null,
      source: ref.P854?.[0]?.datavalue?.value ?? "", stated: ref.P248?.[0]?.datavalue?.value?.id ?? null };
  }).filter((f) => f.amount || f.item);
  const current = list.some((f) => f.sort) ? list : list.some((f) => f.preferred) ? list.filter((f) => f.preferred) : list;
  return current.sort((a, b) => b.sort.localeCompare(a.sort) || b.preferred - a.preferred).slice(0, max);
}
export const wikidataLabelIds = (facts) => new Set(facts.flatMap((f) => [f.item, f.unit, f.stated]).filter(Boolean));
export function wikidataResult({ subject, property, facts, labels }) {
  const name = (id) => labels?.entities?.[id]?.labels?.en?.value ?? id;
  const url = `https://${WIKIDATA_HOST}/wiki/${subject.id}#${property.id}`;
  const lines = facts.map((f) => `${f.item ? name(f.item) : f.amount}${f.unit ? ` ${name(f.unit)}` : ""} (${f.date ? `date: ${f.date}` : "no date given"}; source: ${f.source ? hostOf(f.source) : f.stated ? name(f.stated) : "none given"})`);
  return { text: `${property.label} of ${subject.label}${subject.description ? ` (${subject.description})` : ""}, Wikidata: ${lines.join("; ")}. Always name the date with the value: it can be old. For current statistics use a statistical office. Page: ${url}`,
    results: [{ title: `${property.label} of ${subject.label}`, excerpt: lines[0], date: facts[0]?.date ?? "", url }] };
}

// ---- Crossref, DataCite and DOAJ: publications. They say that a publication exists, not that it is right.
const EXISTS_ONLY = "This says that it exists, not that its content is right.";
// "https://doi.org/10.1038/171737a0" or "doi:10.1038/171737a0" -> "10.1038/171737a0"; null when it is no DOI.
export function doiOf(s) {
  const m = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/\S+)$/i.exec(String(s ?? "").trim());
  return m ? m[1].replace(/[.,;]+$/, "") : null;
}
export const crossrefDoiUrl = (doi) => `https://${CROSSREF_HOST}/works/${encodeURIComponent(doi)}`;
export const crossrefSearchUrl = (words, max = 4) => `https://${CROSSREF_HOST}/works?${query({ "query.bibliographic": String(words ?? "").trim(), filter: "type:journal-article", rows: String(Math.min(5, Math.max(1, Number(max) || 4))), select: "title,author,container-title,issued,is-referenced-by-count,DOI" })}`;
const publication = (w) => {
  const who = (w.author ?? []).map((a) => a.family ?? a.name).filter(Boolean);
  return { title: clip(plain(w.title?.[0] ?? "(no title)"), 140), authors: who.length > 2 ? `${who[0]} et al.` : who.join(" and "), journal: clip(plain(w["container-title"]?.[0] ?? ""), 60),
    date: String(w.issued?.["date-parts"]?.[0]?.[0] ?? ""), cited: w["is-referenced-by-count"] ?? 0, url: `https://doi.org/${w.DOI}` };
};
export function crossrefWork(json, doi) {
  if (!json?.message) return { found: false, text: `Crossref has no publication with DOI ${doi}.`, results: [] };
  const p = publication(json.message);
  return { found: true, text: `DOI ${doi} exists (Crossref): “${p.title}”${p.authors ? `, ${p.authors}` : ""}${p.journal ? `, ${p.journal}` : ""}${p.date ? `, ${p.date}` : ""}; cited ${p.cited} times. ${EXISTS_ONLY} ${p.url}`, results: [p] };
}
// DataCite registers the DOIs of datasets, software and reports (Zenodo, 4TU, DANS), without checking their content.
export const dataciteDoiUrl = (doi) => `https://${DATACITE_HOST}/dois/${encodeURIComponent(doi)}`;
export function dataciteWork(json, doi) {
  const a = json?.data?.attributes;
  if (!a) return { found: false, text: `Neither Crossref nor DataCite has DOI ${doi}, so the reference may be wrong. A few publishers register their DOIs elsewhere.`, results: [] };
  const who = (a.creators ?? []).map((c) => c.familyName ?? c.name).filter(Boolean);
  const p = { title: clip(plain(a.titles?.[0]?.title ?? "(no title)"), 140), authors: clip(who.length > 2 ? `${who[0]} et al.` : who.join(" and "), 80), journal: clip(typeof a.publisher === "string" ? a.publisher : a.publisher?.name, 60),
    kind: String(a.types?.resourceTypeGeneral ?? "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), date: String(a.publicationYear ?? ""), url: `https://doi.org/${a.doi ?? doi}` };
  return { found: true, text: `DOI ${doi} exists (DataCite${p.kind ? `, ${p.kind}` : ""}): “${p.title}”${p.authors ? `, ${p.authors}` : ""}${p.journal ? `, ${p.journal}` : ""}${p.date ? `, ${p.date}` : ""}. ${EXISTS_ONLY} ${p.url}`, results: [p] };
}
export function crossrefResults(json, words) {
  const results = (json?.message?.items ?? []).map(publication);
  return { text: results.length ? `${results.length} article(s) for “${words}” (Crossref; the order is by matching words, not by quality, and only the titles were read): ${results.map((p) => `“${p.title}”${p.authors ? `, ${p.authors}` : ""}${p.date ? `, ${p.date}` : ""}, cited ${p.cited} times, ${p.url}`).join("; ")}` : `No article found for “${words}” in Crossref.`, results };
}
// DOAJ: articles of open access journals that it checked. Every word must occur; its query
// language refuses signs such as "/" and "?", so only letters and digits go in ("" without any).
export function doajSearchUrl(words, max = 4) {
  const terms = String(words ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return terms.length ? `https://${DOAJ_HOST}/api/search/articles/${encodeURIComponent(terms.join(" AND "))}?pageSize=${Math.min(5, Math.max(1, Number(max) || 4))}` : "";
}
export function doajResults(json, words) {
  const results = (json?.results ?? []).map(({ bibjson: b = {} }) => {
    const who = (b.author ?? []).map((a) => a.name).filter(Boolean), doi = (b.identifier ?? []).find((i) => /^doi$/i.test(i.type))?.id;
    return { title: clip(plain(b.title ?? "(no title)"), 140), authors: clip(who.length > 2 ? `${who[0]} et al.` : who.join(" and "), 80), journal: clip(b.journal?.title, 60), date: String(b.year ?? ""),
      url: doi ? `https://doi.org/${doi}` : b.link?.find((l) => /^https?:/.test(l.url))?.url ?? "" };
  });
  return { text: results.length ? `${results.length} article(s) for “${words}” in open access journals checked by DOAJ (journals behind a paywall are missing; the order is by matching words, and only the titles were read, so they prove nothing yet): ${results.map((p) => `“${p.title}”${p.authors ? `, ${p.authors}` : ""}${p.date ? `, ${p.date}` : ""}${p.url ? `, ${p.url}` : ""}`).join("; ")}` : `No article found for “${words}” in DOAJ.`, results };
}
// The installation's own search engine: a URL with {q}; SearXNG's JSON or any {results: [{title, url, content}]}.
export function customUrl(template, query) {
  if (!/^https:\/\/[^/]+\/.*\{q\}/.test(String(template ?? ""))) return null;
  return template.replace("{q}", encodeURIComponent(String(query ?? "")));
}
export function customResults(json, query) {
  const list = Array.isArray(json?.results) ? json.results : Array.isArray(json) ? json : [];
  const results = list.slice(0, 6).map((r) => ({ title: clip(r.title, 140), excerpt: clip(r.content ?? r.snippet ?? r.description, 240), date: r.publishedDate ?? r.date ?? "", url: r.url ?? r.link }));
  return { text: results.length ? `${results.length} web result(s) for “${query}” (cite the source):` : `No web results for “${query}”.`, results };
}
export function hostOf(url) { try { return new URL(url).hostname; } catch { return ""; } }
