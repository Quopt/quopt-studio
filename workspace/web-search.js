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
//   web_search        a search engine the installation configures (SITE.webSearch,
//                     a URL with {q}, e.g. a SearXNG with format=json)

export const GDELT_HOST = "api.gdeltproject.org";
export const wikiHost = (lang) => `${/^[a-z]{2,3}$/.test(lang) ? lang : "en"}.wikipedia.org`;
export const WEB_HOSTS = [GDELT_HOST, wikiHost("en"), wikiHost("nl")];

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
