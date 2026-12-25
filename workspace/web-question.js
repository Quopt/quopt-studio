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
// Does a typed question ask to look something up on the internet, and which tools find it (owner,
// 2026-12-25)? The words per language stand in locales/; no language model is used here. The answer
// holds for every size: the tools are offered first, and more_tools still gives all others.
import { rx, toolWords } from "../locales/index.js";

const has = (key, q) => rx(`(?<![\\p{L}\\d]){${key}}(?![\\p{L}\\d])`, "iu").test(q);
const parts = (s) => String(s ?? "").toLowerCase().split(/[^\p{L}\d]+/u).filter((w) => w.length > 2);
export const DOI_IN = /(?<![\w.])10\.\d{4,9}\/\S+/;

// The words of the names in a model: its data, columns, steps and variables.
function namesOf(model) {
  const out = new Set(), add = (s) => parts(s).forEach((w) => out.add(w));
  for (const [n, d] of Object.entries(model?.data ?? {})) {
    add(n); add(d?.title);
    for (const c of d?.embedded?.columns ?? []) add(typeof c === "string" ? c : c?.name);
    for (const r of (d?.embedded?.rows ?? []).slice(0, 5000)) if (["equations", "constants"].includes(n)) add(r?.[0]);
  }
  for (const s of model?.pipeline?.steps ?? []) { add(s.id); add(s.title); }
  return out;
}
// A place on the internet that is a word of the data ("orders online", visits to Wikipedia) says nothing.
const inData = (model, word) => Object.values(model?.data ?? {}).some((d) => [d?.title, ...(d?.embedded?.columns ?? []).map((c) => (typeof c === "string" ? c : c?.name)), ...(d?.embedded?.rows ?? []).slice(0, 5000).flat()].some((v) => typeof v === "string" && v.length < 200 && parts(v).includes(word)));

// null, or { sure, known, tools }. sure: it names the internet, a source there, a DOI or articles;
// otherwise it only asks what can be found about something the model does not have.
// known: it also names something of the model, so the language model chooses from all tools.
export function webQuestion(text, model = {}) {
  const q = String(text ?? "").trim(), names = namesOf(model);
  const doi = DOI_IN.test(q), site = /(?<![\p{L}\d])(wikipedia|wikidata|crossref|datacite|doaj|eurostat)(?![\p{L}\d])/iu.exec(q)?.[1].toLowerCase();
  const finds = has("web_find", q), place = finds && has("web_place", q), article = finds && has("web_article", q), defines = has("web_define", q);
  const said = [site, place && /internet/i.test(q) && "internet", place && /(?<![\p{L}])web(?![\p{L}])/iu.test(q) && "web", place && /online/i.test(q) && "online"].filter(Boolean);
  const own = !doi && said.some((w) => inData(model, w));
  const sure = !own && (doi || place || article || (site === "eurostat" ? defines : !!site));
  const about = sure ? null : rx("^(?:{ask_lead}[ ,]*)*{web_about}\\s+(.+)$", "iu").exec(q);
  const subject = parts(sure ? q : about?.[1]).filter((w) => !rx("^{web_plain}$", "iu").test(w));
  const known = subject.some((w) => names.has(w));
  if (!sure) {
    const offices = toolWords().sources ?? [];
    if (own || !about || !subject.length || known || has("the_data", q) || offices.some((w) => parts(q).includes(w))) return null;
  }
  const tools = doi || article || ["crossref", "datacite", "doaj"].includes(site) ? ["check_paper"]
    : site === "wikipedia" ? ["search_reference"] : site === "wikidata" ? ["check_fact"] : site === "eurostat" ? ["look_up_term"]
      : ["search_reference", "check_fact", "web_search"];
  return { sure, known, tools };
}
