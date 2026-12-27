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
// A request for a new step (owner, 2026-12-27). Size S called add_step without the settings and without the step to
// read from, and then said that they were set: "takes the first 10 rows" while n stood at 20. So the app reads from
// the request which kind of step it is and which step it reads (newStep), so that the form of add_step can show the
// settings of that kind. Before the person is asked, every number, choice, column and quoted text of the request
// must be in the settings (lost), and what the request does not say is left out or marked (fitted). The same for
// every size. Pure, no DOM; tested in Node: tests/new-step.test.mjs.
import { PACKS, rx } from "../locales/index.js";
import { stepLabel } from "./layout.js";
import { MAIN, holds, nameOf } from "./step-options.js";
import { numbersIn } from "./number-check.js";
import { fold, whole, says, alike, telling, wordsOf, wordsIn, settingSaid, near, numberSaid, textSaid, choiceSaid, empty, asksWhether } from "./change-check.js";

const edge = (key) => rx(`(?<![\\p{L}\\p{N}_])(?:{${key}})(?![\\p{L}\\p{N}_])`, "iu");
const quoted = /["“”„«]([^"“”„«»]+)["”“»]|(?<![\p{L}\p{N}])['‘]([^'‘’]+)['’](?![\p{L}\p{N}])/gu;
const wipe = (t, at, end) => t.slice(0, at) + " ".repeat(end - at) + t.slice(end);
const props = (def) => def?.params?.properties ?? {};
const main = (p) => (p?.anyOf ? { ...p, ...(p.anyOf.find((x) => x.type !== "null") ?? {}) } : p ?? {});
const typesOf = (p) => [main(p).type ?? []].flat();
const isNumber = (p) => !p?.enum && typesOf(p).some((t) => t === "number" || t === "integer");

// ------------------------------------------------------------ which kind of step
const escaped = (s) => fold(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\s_-]+/g, "[\\s_-]?");
let kindsOf = null, kindsFor = null; // the patterns per step type, made once per list of types
function kinds(defs) {
  if (kindsFor === defs) return kindsOf;
  kindsFor = defs;
  return (kindsOf = defs.map((d) => {
    const last = d.id.split(".").pop(), names = [d.id, d.title, ...(d.aliases ?? []), ...(last.length > 3 ? [last] : [])].filter((x) => x.length > 2).map(escaped);
    const own = PACKS.flatMap((p) => [...(p.add_words?.[d.id] ?? []), ...(p.step_words?.[d.id] ?? [])]);
    return { d, re: rx(`(?<![\\p{L}\\p{N}_])(?:${[...names, ...own].join("|")})(?=$|[^\\p{L}\\p{N}_]|(?:s|en)?-?(?:{step_word}|{kind_tail})(?![\\p{L}\\p{N}_]))`, "giu") };
  }));
}
// The step types a text names, the likeliest first: the one that stands with the word step ("a sample step") or right after the verb ("Add a histogram"), then the longest name, then the first.
export function kindsNamed(text, defs) {
  const t = fold(text), out = [], head = rx("^\\W*(?:(?:{change_lead}|{asks_you})[ ,]+)*(?:(?:{add_verb}|{add_any}|{make_new})\\s+)?(?:{article}\\s+)?(?:(?:{after_word}|{from_word})\\s+\\S+\\s+)?(?:{article}\\s+)?$", "iu");
  for (const { d, re } of kinds(defs)) {
    let best = null;
    for (const m of t.matchAll(re)) {
      const after = t.slice(m.index + m[0].length), before = t.slice(0, m.index);
      const at = { d, at: m.index, len: m[0].length, s: m[0].length + (rx("^s?[\\s-]?{step_word}(?![\\p{L}\\p{N}_])", "iu").test(after) ? 40 : 0) + (head.test(before) ? 30 : 0) };
      if (!best || at.s > best.s) best = at;
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.s - a.s || a.at - b.at).map((x) => x.d);
}

// ------------------------------------------------------------ which step it reads
const namesOf = (s) => [...new Set([s.title, stepLabel(s), s.id].filter(Boolean))].sort((a, b) => b.length - a.length);
// Where the text names steps: [{s, at, end, sure}]. sure: "after X" or "the step X"; else "from X", which may also be a column.
function mentions(text, steps, columns) {
  const out = [], q = fold(text), quote = "[\"“”„‘’']?";
  for (const s of steps) for (const n of namesOf(s)) {
    const it = `${quote}${whole(n)}${quote}`;
    const forms = [[`(?<![\\p{L}\\p{N}_])(?:{after_word})\\s+(?:{article}\\s+)?(?:{step_word}\\s+)?${it}(?:\\s+{step_word}(?![\\p{L}\\p{N}_]))?`, 2], [`(?<![\\p{L}\\p{N}_]){step_word}\\s+${it}`, 1], [`(?<![\\p{L}\\p{N}_]){article}\\s+${it}\\s+{step_word}(?![\\p{L}\\p{N}_])`, 1]];
    if (!columns.some((c) => (n === s.id ? fold(c) === fold(n) : c.length > 1 && says(n, c))) && !PLAIN(n)) forms.push([`(?<![\\p{L}\\p{N}_])(?:{from_word})\\s+(?:{article}\\s+)?${it}`, 0], [`${it}\\s+(?:{as_source})(?![\\p{L}\\p{N}_])`, 1]);
    else if (n === s.id && !columns.some((c) => fold(c) === fold(n))) forms.push([`(?<![\\p{L}\\p{N}_])(?:{add_into})\\s+${it}(?=\\s*[.!?]?\\s*$)`, 0]); // "… to tot": an ordinary word, but at the end and after "to"
    for (const [f, sure] of forms) for (const m of q.matchAll(rx(f, "giu"))) out.push({ s, sure, at: m.index, end: m.index + m[0].length, name: m.index + m[0].length - n.length }); // name: "sorts src" keeps its verb
  }
  // "the total of applicants per department" does not name the step "Applicants per department" when another one is
  // named for certain, or when that name holds a column.
  return (out.some((m) => m.sure) ? out.filter((m) => m.sure) : out).sort((a, b) => b.sure - a.sure || (b.end - b.at) - (a.end - a.at));
}
// A name that is also an ordinary word ("total", "count", "chart") names a step only next to "step" or "after".
const PLAIN = (n) => PACKS.some((p) => [...Object.values(p.choice_words ?? {}), ...Object.values(p.step_words ?? {}), ...Object.values(p.add_words ?? {})].flat().some((w) => new RegExp(`^(?:${w})$`, "iu").test(fold(n)))) || rx("^(?:{calc_small}|{small_word_any})$", "iu").test(fold(n));
export function readsStep(text, steps, columns = []) {
  const all = mentions(text, steps, columns);
  if (!all.length) { // "after the source": the step that reads the data, when there is one
    const io = steps.filter((s) => s.module.startsWith("io."));
    if (io.length === 1 && rx("(?<![\\p{L}\\p{N}_])(?:{after_word}|{from_word})\\s+{definite}\\s+(?:{source_step})(?![\\p{L}\\p{N}_])", "iu").test(fold(text))) return io[0];
    const bare = steps.filter((s) => s.id.length > 2 && !PLAIN(s.id) && !columns.some((c) => fold(c) === fold(s.id)) && says(text, s.id)); // "a step that groups src by year"
    return bare.length === 1 ? bare[0] : null;
  }
  const top = all.filter((m) => m.sure === all[0].sure), longest = top.filter((m) => !top.some((o) => o.s !== m.s && o.at <= m.at && o.end >= m.end && o.end - o.at > m.end - m.at)), found = [...new Set(longest.map((m) => m.s))];
  return found.length === 1 ? found[0] : null;
}

// The step a new one reads when the request names none: the last one with the most of the columns that it names, so
// that a histogram of a column is not put behind a test that gives only r and p. steps: [{ s, columns or null }].
export function sourceFor(text, steps) {
  const count = steps.map((x) => (x.columns ?? []).filter((c) => c.length > 1 && says(fold(text), c)).length), most = Math.max(0, ...count);
  return most ? steps[count.lastIndexOf(most)].s : steps.at(-1)?.s ?? null;
}

// ------------------------------------------------------------ is a new step asked?
// The parts of a request that asks for more than one thing: "add a sort step and rename X", "… and a sample step".
// A sentence that only tells something ("There are 344 rows. Add …") is no part, and "Can you add that?" goes with the one before.
const verbs = "(?:{change_verb}|{add_verb}|{add_any}|{rename_verb}|{set_word})";
export function partsOf(q) {
  const text = String(q ?? ""), cut = [0], hidden = text.replace(quoted, (m) => "x".repeat(m.length)), that = rx(`^(?:(?:{change_lead}|{asks_you})[ ,]+)*(?:${verbs}\\s+)?(?:{that_one})(?![\\p{L}\\p{N}_])[^.;]{0,30}$`, "iu");
  for (const m of hidden.matchAll(rx(`(?:[,;.]\\s*)?(?<![\\p{L}\\p{N}_])(?:{and_also}|{then_word})\\s+(?:{then_word}\\s+|{also_word}\\s+)?(?=${verbs}(?![\\p{L}\\p{N}_])|{a_step}(?![\\p{L}\\p{N}_]))|[.;!]\\s+`, "giu"))) if (m.index > cut.at(-1) && !that.test(hidden.slice(m.index + m[0].length).trim())) cut.push(m.index);
  const all = cut.map((at, i) => text.slice(at, cut[i + 1]).replace(/^[.;!,]\s*/, "").trim()).filter((x) => /\p{L}/u.test(x));
  const asks = all.filter((x) => rx(`(?<![\\p{L}\\p{N}_])${verbs}(?![\\p{L}\\p{N}_])`, "iu").test(x) || edge("a_step").test(x) || /\?\s*$/.test(x));
  return asks.length ? asks : all.length ? [text.trim()] : [];
}
// Does this part ask for a new step? Not by its first word: "After src, please put an ANOVA …", "With seed 21, add a split",
// "I need a calculated column …" ask it too.
function asksNew(part, steps, defs, columns) {
  const f = fold(part), blank = f.replace(quoted, (m) => " ".repeat(m.length)), all = mentions(blank, steps, columns);
  if (edge("new_step").test(blank)) return true;
  if (rx("^\\W*(?:(?:{change_lead}|{asks_you})[ ,]+)*(?:{not_new})(?![\\p{L}\\p{N}_])", "iu").test(blank)) return false;
  const aStep = edge("a_step").test(blank), named = kindsIn(blank, all, defs).length > 0, start = rx("^\\W*(?:(?:{change_lead}|{asks_you})[ ,]+)*(?:{add_verb})(?![\\p{L}\\p{N}_])", "iu").test(blank);
  if (aStep) return true;
  if (!named) return false;
  return start || edge("add_any").test(blank) || edge("add_there").test(blank) || (edge("make_new").test(blank) && all.some((m) => m.sure === 2)) || (all.length > 0 && newKind(blank, defs, "one_of")) || newKind(blank, defs);
}
// "In a new chart", "an extra table": the word new right before the name of a kind of step.
// And "a chart of src", "as a csv file": one of a kind, and not the one that is there ("the chart").
const newKind = (t, defs, lead = "new_adj") => [...t.matchAll(rx(`(?<![\\p{L}\\p{N}_])(?:{${lead}})\\s+`, "giu"))].some((m) => { const rest = t.slice(m.index + m[0].length); return kinds(defs).some(({ re }) => rest.search(re) === 0); });
const kindsIn = (t, all, defs) => { for (const m of all) t = wipe(t, m.sure ? m.at : m.name, m.end); return kindsNamed(t.replace(rx("(?<![\\p{L}\\p{N}_])(?:{add_into})\\s+{definite}\\s+[\\p{L}\\p{N}_-]+", "giu"), (m) => " ".repeat(m.length)), defs); }; // "add X to the chart" is about the chart that is there
// Null when the request asks for no new step; else { parts, kinds: [step type], after: step or null }.
// "Add body_mass_g to the step chart" is about a step that is there.
export function newStep(q, steps, defs, columns = []) {
  const text = String(q ?? "").trim(), polite = rx("(?:^|[.;,!]\\s+)(?:{change_lead}|{asks_you})(?![\\p{L}\\p{N}_])", "iu").test(text);
  if (!text || !defs?.length || asksWhether(text) || (!polite && (/\?\s*$/.test(partsOf(text)[0] ?? "") || rx("^\\W*(?:{ask_start})(?![\\p{L}\\p{N}_])", "iu").test(text)))) return null;
  let parts = partsOf(text), first = parts.find((x) => asksNew(x, steps, defs, columns));
  if (!first && asksNew(text, steps, defs, columns)) parts = [first = text];
  if (!first) return null;
  const t = fold(first).replace(quoted, (m) => " ".repeat(m.length)), named = kindsIn(t, mentions(t, steps, columns), defs), aStep = edge("a_step").test(first) || edge("new_step").test(first);
  // "… to the chart", "… to the step X": added to something that is there.
  if (!aStep && steps.some((s) => [...namesOf(s)].some((n) => rx(`(?<![\\p{L}\\p{N}_])(?:{add_into})\\s+(?:{definite}\\s+)(?:{step_word}\\s+)?["“‘']?${whole(n)}(?!\\s+(?:{step_word}|data))`, "iu").test(fold(first)) && edge("add_any").test(first) && !rx(`(?:{after_word})\\s+(?:{article}\\s+)?${whole(n)}`, "iu").test(fold(first))))) return null;
  return { parts, kinds: named, after: readsStep(first, steps, columns) ?? (parts.length === 1 ? readsStep(text, steps, columns) : null) };
}
// A step that the language model proposes for a request that is not recognised as one for a new step: looked at in the same way.
export const lateStep = (q, steps, defs, columns = []) => ({ parts: partsOf(q), kinds: kindsIn(fold(q), mentions(q, steps, columns), defs), after: readsStep(q, steps, columns), late: true });
// The part of the request that is about this kind of step; the whole when that is not clear.
export function partFor(q, def, defs) {
  const parts = partsOf(q);
  if (parts.length < 2) return parts[0] ?? String(q ?? "");
  const own = parts.filter((x) => kindsNamed(x, defs)[0]?.id === def.id);
  return own.length === 1 ? own[0] : String(q ?? "");
}
// Step types that may fit a text without a name for one: by the words of their title, aliases, choices and description.
export function kindsLike(text, defs, many = 6) {
  const words = [...new Set(wordsIn(String(text).replace(/[_.]/g, " ")).filter((w) => w.length > 3))], hits = (list) => { const l = telling(list.join(" ")); return words.filter((w) => l.some((x) => alike(x, w))).length; };
  return defs.map((d) => ({ d, s: 3 * hits([d.id.replace(/[._]/g, " "), d.title, ...(d.aliases ?? [])]) + hits([d.description ?? "", ...Object.values(props(d)).flatMap((p) => main(p).enum ?? []).map((x) => String(x).replace(/_/g, " "))]) })).filter((x) => x.s > 1).sort((a, b) => b.s - a.s).slice(0, many).map((x) => x.d);
}

// ------------------------------------------------------------ what the settings hold
function values(v, out = { n: [], s: [] }) {
  if (Array.isArray(v)) v.forEach((x) => values(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => values(x, out));
  else if (typeof v === "number") out.n.push(v);
  else if (typeof v === "string" && v !== "") { out.s.push(v); for (const n of numbersIn(v)) for (const r of n.reads) out.n.push(r.v * (n.sign ?? 1)); }
  return out;
}
const withDefaults = (def, params) => ({ ...Object.fromEntries(Object.entries(props(def)).filter(([, p]) => main(p).default !== undefined && main(p).default !== null).map(([k, p]) => [k, main(p).default])), ...Object.fromEntries(Object.entries(params ?? {}).filter(([, v]) => v !== null && v !== undefined)) });
const addWords = (key) => PACKS.flatMap((p) => p.add_setting_words?.[key] ?? []);
const packWords = (key) => [...PACKS.flatMap((p) => p.setting_words?.[key] ?? []), ...addWords(key)];
// Is this piece of text the name of the setting, in one of its words?
function isKey(def, key, piece) {
  const t = fold(piece);
  return says(t, key) || says(t, key.replace(/_/g, " ")) || packWords(key).some((w) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${w})(?![\\p{L}\\p{N}_])`, "iu").test(t)) || telling(`${key.replace(/_/g, " ")} ${nameOf(def, key) ?? ""}`).some((k) => wordsIn(t).some((w) => alike(k, w) || (k.length > 7 && w.length > 7 && kin(k, w))));
}
const inside = (def, w) => telling([def.title, ...(def.aliases ?? []), def.description, ...Object.entries(props(def)).flatMap(([k, p]) => [k.replace(/_/g, " "), p.description, ...(main(p).enum ?? [])])].join(" ")).some((x) => alike(x, fold(w)));
const CHOICES = /^(?:method|type|function|action|format|fn|to|how|show|algorithm|rotation)$/;
const chosen = (def, key) => (MAIN[def.id] ?? []).includes(key) || CHOICES.test(key);
// The choices of a setting that a text names. Without a choice that is part of a longer one ("bar" in "stacked bar").
// "q05 in the columns" is about the setting columns, and does not choose "column_percent" for another one.
const byOther = (def, key, v, text) => { const parts = String(v).split("_").filter((x) => x.length > 2), said = parts.filter((x) => wordsIn(text).some((w) => alike(x, w))); return parts.length > 1 && said.length > 0 && said.length < parts.length && said.every((x) => Object.keys(props(def)).some((k) => k !== key && alike(k, x))); };
const saidChoices = (def, key, opts, text) => opts.filter((v) => !byOther(def, key, v, text) && (typeof v === "string" && v.length > 1 && choiceSaid(def, key, v.replace(/_/g, " "), text, wordsIn(text)) || (typeof v === "string" && v.length > 1 && choiceSaid(def, key, v, text, wordsIn(text)))));

// A value that only repeats what was asked for explains nothing: the title "Violin plot of mass" of a bubble chart, the new column "sentiment_score", or
// "hot deck imputation" as the value that goes into empty cells. The texts that the settings hold without such ones.
const freeText = (def, k) => typesOf(props(def)[k]).includes("string") && !main(props(def)[k]).enum && !holds(def, k);
const WAY = "(?<![\\p{L}\\p{N}_])(?!(?:{with_word})\\s)(?:{choice_by})\\s+(?:{article}\\s+)?"; // "by", "according to", and not "with"
const real = (text, def, params, defs) => values(Object.fromEntries(Object.entries(params ?? {}).filter(([k, v]) => !(freeText(def, k) && typeof v === "string" && /[\s_]/.test(v.trim()) && (fold(v).replace(/_/g, " ").search(kindRe(def, defs) ?? /$^/) >= 0 || rx(`${WAY}${whole(fold(v.trim()))}`, "iu").test(text)))))).s.map(fold);
// "Set the sweetness to 12": a setting with a number that this kind of step does not have. [{ word, name, n }]
export function strangeSettings(text, def) {
  const out = [], t = fold(text), P = props(def), numeric = Object.keys(P).filter((k) => isNumber(P[k]));
  for (const m of t.matchAll(rx("(?<![\\p{L}\\p{N}_])(?:{set_at})\\s+(?:{article}\\s+)?(\\p{L}{4,})\\s+(?:{value_link})\\s+(?=\\d)", "giu"))) {
    if (inside(def, m[1]) || numeric.some((k) => isKey(def, k, m[1])) || rx("^(?:{column_word}|{row_word}|{any_kind}|{label_word}|{time_col}|{date_col}|{step_word})$", "iu").test(m[1])) continue;
    const raw = /^[\d.,]+/.exec(t.slice(m.index + m[0].length))[0].replace(/[.,]$/, "");
    out.push({ word: `${m[1]} ${raw}`, name: m[1], n: numbersIn(raw)[0]?.reads.map((r) => r.v) ?? [] });
  }
  return out;
}

// The words that name the kind of step in a request and that say nothing of the step proposed: "Poisson" for a linear
// regression, "conjoint" for any step (owner, 2026-12-27: another kind never comes in silence in place of the one that
// was asked). Known are the words of its name, aliases, settings, choices and packs; those of its description only
// when no other step has the word in its name. Returns { words, of: the step types that do have them }.
const nameWords = (d) => telling([d.id.replace(/[._]/g, " "), d.title, ...(d.aliases ?? [])].join(" "));
const choiceWords = (d) => telling(Object.entries(props(d)).flatMap(([k, p]) => [k, nameOf(d, k) ?? "", ...(main(p).enum ?? [])]).join(" ").replace(/_/g, " "));
const CHARTS = "{bar}|{line}|{scatter}|{ct_stacked_bar}|{ct_stacked_area}|{ct_floating_bar}|{ct_column}|{ct_lines}|{ct_step}|{ct_area}|{ct_band}|{ct_bubble}|{ct_combo}|{ct_radar}|{ct_pie}|{ct_doughnut}|{ct_polar}|{ct_heatmap}|{ct_pyramid}|{ct_waterfall}|{ct_pictogram}";
const kindWords = (d) => rx(`^(?:${[d.id, d.title, ...(d.aliases ?? [])].map(escaped).concat(PACKS.flatMap((p) => p.add_words?.[d.id] ?? [])).join("|")})$`, "iu");
const choiceStems = (d) => Object.values(props(d)).flatMap((p) => main(p).enum ?? []).filter((x) => typeof x === "string").flatMap((x) => x.split("_")).filter((x) => x.length > 3).map(fold); // "stepped" is the choice "step"
const kindRe = (d, defs) => kinds(defs).find((x) => x.d === d)?.re;
export function phrasesOf(text, defs) {
  const out = [], word = "[\\p{L}\\p{N}][\\p{L}\\p{N}'’-]*", re = rx(`(?<![\\p{L}\\p{N}_])(?:(?:{one_of}|{new_adj})\\s+|(?:{add_verb}|{add_any}|{make_new})\\s+(?!{article}\\s|{from_word}\\s|{after_word}\\s|{kind_end}\\s))((?:(?!{kind_end}(?![\\p{L}\\p{N}_]))${word})(?:\\s+(?!{kind_end}(?![\\p{L}\\p{N}_]))${word}){0,4})`, "giu");
  const names = (x) => rx("(?:{step_word}|{kind_tail})$", "iu").test(x) || kinds(defs).some(({ re: k }) => x.search(k) >= 0);
  const later = []; // "with a window of 10" is a setting; "extend src with a regression" names the kind
  for (const m of text.matchAll(re)) { const before = text.slice(0, m.index); if (/,{2}\s*$/.test(before)) continue;
    const given = rx("(?:{one_of}|{new_adj})\\s+$", "iu").test(m[0].slice(0, m[0].length - m[1].length)); // without "a" before it only when it is a kind of step
    if (given || names(m[1])) (rx("(?:{with_word}|{value_link}|{column_word})\\s+$", "iu").test(before) ? later : out).push(m[1]); }
  return [...out, ...later.filter(names)];
}
export function strangeKind({ q, def, params = {}, columns = [], steps = [], defs }) {
  let t = fold(partFor(q, def, defs)).replace(quoted, (m) => " ".repeat(m.length));
  for (const m of mentions(t, steps, columns ?? [])) t = wipe(t, m.at, m.end);
  for (const s of steps) if (s.id.length > 2 && !PLAIN(s.id)) t = t.replace(new RegExp(whole(s.id), "gu"), (m) => ",".repeat(m.length));
  for (const c of [...(columns ?? [])].sort((a, b) => b.length - a.length)) if (c.length > 1) t = t.replace(new RegExp(whole(c), "gu"), (m) => ",".repeat(m.length));
  const own = [...nameWords(def), ...choiceWords(def)], given = real(fold(q), def, params, defs), re = kindRe(def, defs), step = rx("^(?:s|en)?-?(?:{step_word}|{kind_tail}|{any_kind})$", "iu");
  const bits = (w) => { const m = rx("^(\\p{L}{4,}?)(?:s|en)?-?(?:{step_word}|{kind_tail})$", "iu").exec(w); return m ? [w, m[1]] : small(w); }, stems = choiceStems(def);
  const knows = (d, w) => bits(w).some((b) => nameWords(d).some((x) => alike(x, b) || (b.length > 4 && x.includes(b))) || choiceWords(d).some((x) => alike(x, b)));
  const isChart = (w) => { const m = rx("^(\\p{L}{3,}?)(?:s|en)?(?:{kind_tail})$", "iu").exec(w); return def.id === "viz.chart" && [w, ...(m ? [`${m[1]}s`, `${m[1]}en`, `${m[1]}`] : [])].some((x) => rx(`^(?:${CHARTS})`, "iu").test(x)); };
  // "Gestapeld staafdiagram": the word for a choice that the settings hold.
  const picked = Object.entries(params ?? {}).filter(([k, v]) => main(props(def)[k]).enum?.includes(v)).flatMap(([, v]) => PACKS.flatMap((p) => p.choice_words?.[v] ?? [])), choices = picked.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(?:${picked.join("|")})(?![\\p{L}\\p{N}_])`, "giu") : /$^/g;
  for (const phrase of phrasesOf(t, defs)) {
    // "Knikkerdiagram": any word that ends in chart, but no chart that is known.
    const odd = phrase.split(/\s+/).filter((w) => { const m = rx("^(\\p{L}{4,}?)(?:s|en)?(?:{kind_tail})$", "iu").exec(w); return m && re && w.search(re) === 0 && !kindWords(def).test(w) && !isChart(w) && !own.some((x) => alike(x, m[1]) || x === w) && !stems.some((x) => m[1].startsWith(x)) && !step.test(m[1]); });
    const chosenOut = phrase.replace(choices, (m) => " ".repeat(m.length)), rest = re ? chosenOut.replace(re, (m) => (odd.includes(m) ? m : " ".repeat(m.length))) : chosenOut, words = rest.split(/[\s-]+/).filter((w) => /^\p{L}{4,}$/u.test(w) && !step.test(w) && !rx("^(?:{small_word_any}|{calc_small}|{new_adj}|{article}|{any_number}|{soft_word}|{make_new}|{add_verb}|{add_any})$", "iu").test(w));
    if (!words.length && rest === phrase) continue; // "a step", "a chart": look further
    const strange = words.filter((w) => odd.includes(w) || !isChart(w) && !stems.some((x) => w.startsWith(x)) && !bits(w).some((b) => step.test(b) || (re && b.search(re) === 0) || own.some((x) => alike(x, b) || kin(x, b) || (b.length > 4 && (x.includes(b) || (x.length > 3 && b.startsWith(x)) || (x.length > 4 && b.includes(x) && !step.test(x)))))) && !given.some((v) => v.includes(w)) && !Object.keys(props(def)).some((k) => isKey(def, k, w) || (main(props(def)[k]).enum ?? []).some((v) => saidChoices(def, k, [v], w).length)));
    if (!strange.length) return { words: [], of: [] };
    // "A pool chart (polar)": the choice that the settings hold stands right behind it.
    const next = t.slice(t.indexOf(phrase) + phrase.length).match(/^\s*[(,:]\s*([\p{L}\p{N}_-]+)/u)?.[1];
    if (next && Object.entries(params ?? {}).some(([k, v]) => main(props(def)[k]).enum?.includes(v) && saidChoices(def, k, [v], next).length)) return { words: [], of: [] };
    if (re && t.replace(phrase, (m) => " ".repeat(m.length)).search(re) >= 0) continue; // "a count per island, as a frequency table"
    const named = defs.filter((d) => d !== def && phrase.search(kindRe(d, defs)) >= 0), knowing = defs.filter((d) => d !== def && strange.some((w) => knows(d, w) || (kindRe(d, defs) && w.search(kindRe(d, defs)) === 0))), of = [...new Set([...knowing.filter((d) => named.includes(d)), ...knowing, ...named])];
    const left = of.length ? strange : strange.filter((w) => !telling(def.description ?? "").some((x) => alike(x, w)));
    return { words: left, of: left.length ? of.slice(0, 3) : [] };
  }
  return { words: [], of: [] };
}

// The same word in two languages: "netwerk" and "network" (at most three in ten letters differ).
const kin = (a, b) => { if (Math.min(a.length, b.length) < 5 || a[0] !== b[0]) return false; let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length] / Math.max(a.length, b.length) <= 0.3; };
const small = (w) => { const m = rx("^(\\p{L}{3,}?)(?:{small_end})$", "iu").exec(w); return m ? [w, m[1]] : [w]; }; // "tabelletje": a small "tabel"
// Is a word one that this step, its settings, the columns or the packs explain?
function knownWord({ q = "", def, params = {}, columns = [], defs = [def] }) {
  const given = real(fold(q), def, params, defs), kind = kindRe(def, defs);
  const plain = rx("^(?:{value_link}|{article}|{with_word}|{from_word}|{and_also}|{small_word_any}|{calc_small}|{after_word}|{step_word}|{column_word}|{row_word}|{kind_tail}|{any_kind}|{kind_end}|{new_adj}|{choice_lead}|{choice_by}|{any_number}|{per_word}|{pr_down}|{label_word}|{add_verb}|{add_any}|{make_new}|{change_verb}|{change_lead}|{asks_you}|{set_word}|{also_word}|{then_word}|{soft_word})$", "iu");
  const options = Object.entries(props(def)).map(([k, p]) => { const o = main(p).enum ?? main(main(p).items).enum ?? main(main(p).items).properties?.fn?.enum ?? []; return [k, o]; }), stems = choiceStems(def);
  const one = (w) => plain.test(w) || numbersIn(w).length > 0 || (kind && w.search(kind) === 0) || PACKS.some((p) => Object.values(p.choice_words ?? {}).flat().some((x) => new RegExp(`^(?:${x})$`, "iu").test(w))) || given.some((v) => v.includes(w)) || stems.some((x) => w.startsWith(x)) || inside(def, w) || kindsNamed(w, defs).length > 0 || options.some(([k, o]) => isKey(def, k, w) || saidChoices(def, k, o, w).length) || (columns ?? []).some((c) => telling(c.replace(/_/g, " ")).some((x) => alike(x, w)));
  return (w) => small(w).some(one) || (w.includes("-") && w.split("-").filter((x) => x.length > 1).some((x) => given.some((v) => v === x))) || (w.includes("-") && w.split("-").filter((x) => x.length > 3).every((x) => small(x).some(one)));
}
// A way of working that the request names and this step does not know: "made with the prophet method", "scheffe as the
// post hoc test", "volgens dbscan" (owner, 2026-12-27: another method never comes in silence in its place). It stands
// next to a word such as method, or after "with", "using", "by", and is in nothing that the step or its settings say.
export function strangeChoices({ q, def, params = {}, columns = [], steps = [], defs = [def] }) {
  let t = fold(partFor(q, def, defs)).replace(quoted, (m) => ",".repeat(m.length));
  for (const m of mentions(t, steps, columns ?? [])) t = t.slice(0, m.at) + ",".repeat(m.end - m.at) + t.slice(m.end);
  for (const s of steps) if (s.id.length > 2 && !PLAIN(s.id)) t = t.replace(new RegExp(whole(s.id), "gu"), (m) => ",".repeat(m.length));
  for (const c of [...(columns ?? [])].sort((a, b) => b.length - a.length)) if (c.length > 1) t = t.replace(new RegExp(whole(c), "gu"), (m) => ",".repeat(m.length));
  if (!Object.entries(props(def)).some(([, p]) => main(p).enum)) return []; // this step has no ways to choose from
  const W = "([\\p{L}][\\p{L}\\p{N}'’-]{3,})", out = new Set(), known = knownWord({ q, def, params, columns, defs });
  // "With the McNemar test": the word before the name of a setting; "a support vector machine as the algorithm".
  const key = [...new Set(Object.keys(props(def)).flatMap((k) => telling(k.replace(/_/g, " "))).filter((w) => w.length > 3))].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), named = `(?:{choice_lead}${key.length ? `|${key.join("|")}` : ""})`;
  // A name with a capital in the middle of a sentence ("Scheffé") that is no value either.
  const raw = partFor(q, def, defs).replace(quoted, (m) => ",".repeat(m.length)), low = t;
  for (const m of raw.matchAll(/(?<=[\p{Ll}\p{N},)] )(?:\p{Lu}[\p{L}\p{N}'’-]{2,})/gu)) if (low.slice(m.index, m.index + m[0].length) === fold(m[0]) && !known(fold(m[0]))) out.add(m[0]);
  for (const re of [`(?:{with_word})\\s+(?:{article}\\s+)?${W}\\s+${named}`, `((?:[\\p{L}][\\p{L}\\p{N}'’-]{2,}\\s+){1,3})(?:{as_word})\\s+(?:{article}\\s+)?${named}`, `${W}\\s+(?:[\\p{L}-]+\\s+)?{choice_lead}`, `(?:{choice_by})\\s+${W}`]) for (const m of t.matchAll(rx(`(?<![\\p{L}\\p{N}_])${re}(?![\\p{L}\\p{N}_])`, "giu"))) for (const w of m[1].trim().split(/\s+/)) if (w.length > 3 && !known(w)) { out.add(m[1].trim().split(/\s+/).slice(m[1].trim().split(/\s+/).indexOf(w)).join(" ")); break; }
  // "By hot deck imputation": a way of more than one word, the first of them short, and none of them known.
  for (const m of t.matchAll(rx(`${WAY}(\\p{L}{3}\\s+\\p{L}{4,}(?:\\s+\\p{L}{4,})?)(?![\\p{L}\\p{N}_])`, "giu"))) if (m[1].split(/\s+/).every((w) => !known(w))) out.add(m[1]);
  return [...out];
}

// What the request says for this new step and its settings do not hold: { missing: [{ word, key? }], unused: [word] }.
// unused: this kind of step has no setting that could take it, such as a number that is none.
// columns: names of the columns it reads (null: not known); steps: those of the pipeline; tried: columns of an
// earlier call that are not there: when the request says them, another column may not take their place.
export function lost({ q, def, params = {}, columns = null, steps = [], defs = [def], tried = [] }) {
  const missing = [], unused = [], P = props(def), all = withDefaults(def, params), has = values(all), given = values(params ?? {});
  const add = (word, key, loose) => { if (!missing.some((m) => m.word === word)) missing.push({ word, ...(key ? { key } : {}), ...(loose ? { loose } : {}) }); }; // loose: asked for once more, and then only said
  const numeric = Object.keys(P).filter((k) => isNumber(P[k])), nested = JSON.stringify(P).match(/"type":\s*(?:"(?:number|integer)"|\[[^\]]*"(?:number|integer)")/g)?.length > numeric.length;
  const texts = Object.keys(P).filter((k) => typesOf(P[k]).includes("string") && !main(P[k]).enum && !holds(def, k)), takesText = texts.length > 0 || "where" in P;
  const takesColumn = Object.keys(P).some((k) => ["column", "columns"].includes(holds(def, k)) || /"column"/.test(JSON.stringify(P[k]))) || ["expr", "query", "code", "x"].some((k) => k in P);
  let t = partFor(q, def, defs);
  for (const m of mentions(t, steps, columns ?? [])) t = wipe(t, m.at, m.end);
  // Texts between quotes, and a name after "called".
  const inText = (x) => has.s.some((v) => fold(v).includes(fold(x)));
  for (const m of [...t.matchAll(quoted)]) {
    const x = (m[1] ?? m[2]).trim(), isKind = kindsNamed(x, [def]).length > 0;
    t = wipe(t, m.index, m.index + m[0].length);
    if (!isKind && !inText(x)) (takesText ? add(`“${x}”`) : unused.push(`“${x}”`));
  }
  const named = rx("(?<![\\p{L}\\p{N}_])(?:{pr_named})\\s+([\\p{L}\\p{N}_.-]*[\\p{L}\\p{N}_])", "iu").exec(t);
  if (named) { if (!inText(named[1])) (["name", "into", "filename", "title", "sheet"].some((k) => k in P) ? add(named[1]) : unused.push(named[1])); t = wipe(t, named.index, named.index + named[0].length); }
  // Columns, the longest name first, so that "mass" is not found in "body_mass_g".
  const said = [];
  for (const c of [...(columns ?? [])].sort((a, b) => b.length - a.length)) {
    const plain = c.length < 2 ? false : rx("^(?:{change_verb}|{add_verb}|{article}|{and_also})$", "iu").test(c) || PLAIN(c);
    const re = plain ? rx(`(?:(?<![\\p{L}\\p{N}_])(?:{column_word}|{per_word}|{from_word})\\s+|\\()${whole(c)}`, "giu") : new RegExp(whole(c), c.length < 2 ? "gu" : "giu"), src = c.length < 2 ? t : fold(t);
    const hits = [...src.matchAll(c.length < 2 ? new RegExp(`(?<![\\p{L}\\p{N}_])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "gu") : re)].filter((m) => !(c.length < 2 && edge("any_number").test(c)));
    if (hits.length) said.push(c);
    for (const m of hits) t = wipe(t, m.index, m.index + m[0].length);
  }
  const placed = values(Object.fromEntries(Object.entries(all).filter(([k]) => k !== "names"))).s; // a readable name for a column shows nothing of it
  // "Every order stays in, also when its region is unknown": a join holds its key, and the other words may be no columns.
  const keyed = said.some((c) => placed.includes(c));
  for (const c of said) if (!placed.some((v) => v === c || (/[^\p{L}\p{N}_ ]/u.test(v) && says(v, c)))) (takesColumn ? add(c, null, (def.inputs ?? []).filter((i) => i.type === "dataset").length > 1 && keyed) : unused.push(c));
  if (columns) {
    for (const c of tried) if (says(t, c)) add(c);
    const no = rx("(?<![\\p{L}\\p{N}_]){column_word}\\s+([\\p{L}\\p{N}_]*[\\p{L}\\p{N}])", "iu").exec(t);
    if (no && no[1].length > 2 && !has.s.includes(no[1]) && !rx("^(?:{value_link}|{with_word}|{from_word}|{and_also}|{small_word_any}|{article})$", "iu").test(no[1]) && !inside(def, no[1]) && takesColumn && !said.length) add(no[1]);
  }
  // "The age of the students" is not the column student: what stands before it is no column and no known word.
  if (columns) {
    const known = knownWord({ q, def, params, columns, defs }), taken = values(Object.fromEntries(Object.entries(params ?? {}).filter(([k]) => holds(def, k) === "column" || holds(def, k) === "columns"))).s.filter((c) => columns.includes(c) && !says(fold(q), c));
    for (const m of fold(partFor(q, def, defs)).matchAll(rx("(?<![\\p{L}\\p{N}_])(\\p{L}{3,})(?=\\s+(?:{value_link})\\s+(?:{definite}\\s+|{article}\\s+)?(\\p{L}{4,}))", "giu"))) if (taken.some((c) => telling(c).some((x) => alike(x, m[2]))) && !known(m[1]) && !columns.some((c) => telling(c).some((x) => alike(x, m[1])))) add(m[1], null, true);
  }
  // A name written as a column ("eye_colour") that is no column, step or setting: it may not be left out in silence.
  for (const [w] of t.matchAll(/(?<![\p{L}\p{N}_])\p{L}[\p{L}\p{N}]*(?:_[\p{L}\p{N}]+)+(?![\p{L}\p{N}_])/gu)) if (!inText(w) && !steps.some((s) => fold(s.id) === fold(w)) && !JSON.stringify([def.id, P]).toLowerCase().includes(w)) add(w);
  // The method "time" without the column that holds the time.
  for (const [k, p] of Object.entries(P)) if (main(p).enum && typeof params?.[k] === "string" && holds(def, all[k]) === "column" && !all[all[k]]) add(`${all[k]} (which column)`, all[k], true);
  // "The total of …" without the column to add up.
  for (const a of Array.isArray(all.aggregates) ? all.aggregates : []) if (a?.fn && a.fn !== "count" && !a.column) add(`${a.fn} (of which column)`, "aggregates");
  // Numbers. One that stands with the name of a setting belongs there; any other must be somewhere.
  t = t.replace(rx("(?<![\\p{L}\\p{N}_])(?:{any_number}|\\d+)\\s+(?:\\p{L}+\\s+)?{step_word}(?![\\p{L}\\p{N}_])", "giu"), (m) => (/\d/.test(m) ? " ".repeat(m.length) : m));
  const nums = numbersIn(t).filter((n) => n.reads.length);
  for (const [i, n] of nums.entries()) {
    const vs = n.reads.flatMap((r) => { const v = r.v * (n.sign ?? 1) * (n.scale ?? 1); return n.percent ? [v, v / 100] : [v]; }), is = (list) => list.some((x) => typeof x === "number" && vs.some((v) => near(x, v)));
    const from = Math.max(i ? nums[i - 1].end : 0, 0), left = t.slice(from, n.at), right = t.slice(n.end, nums[i + 1]?.at ?? t.length);
    const before = left.split(/[,;.]\s/).pop().trim().split(/\s+/).slice(-3).join(" "), after = right.split(/[,;.](?:\s|$)/)[0].trim().split(/\s+/).slice(0, 2).join(" ");
    const linked = rx("(?<![\\p{L}\\p{N}_])(?:{with_word})\\s{1,2}(?:{article}\\s{1,2})?([\\p{L}_-]{3,})\\s{1,2}(?:{value_link})?\\s*[-–]?$", "iu").exec(left)?.[1]; // no more than two spaces: a column that was found stood there
    let keys = numeric.filter((k) => isKey(def, k, before.replace(/[-–]$/, "")));
    if (!keys.length) keys = numeric.filter((k) => isKey(def, k, after));
    const label = `${before && linked ? `${linked} ` : ""}${n.sign < 0 ? "-" : ""}${n.raw}${n.percent && !/%/.test(n.raw) ? " %" : ""}`;
    if (keys.length) { if (!is(keys.map((k) => all[k])) && !is(given.n.filter((x) => !numeric.some((k) => params?.[k] === x)))) add(label, keys[0]); }
    // "with a temperature of 5": a setting this step does not have, so 5 may not go to another one.
    else if (linked && telling(linked).length && !inside(def, linked) && !rx("^(?:{column_word}|{row_word}|{end_word})$", "iu").test(linked)) add(label);
    // "for year 2", "task 3": the number of something, and no setting. "The year 2008" may be a value.
    else if (!is(has.n) && rx("(?<![\\p{L}\\p{N}_]){label_word}\\s*$", "iu").test(left) && vs.every((v) => Math.abs(v) < 100)) unused.push(label);
    else if (!is(has.n)) { if (numeric.length || nested) { add(label); if (!linked) missing.find((m) => m.word === label).loose = true; } else unused.push(label); } // loose: a number without a word that says what it is
  }
  // Choices: "with the spearman method"; and a setting called by its name with a choice it does not have.
  for (const [k, p] of Object.entries(P)) {
    const opts = main(p).enum;
    if (!opts) continue;
    if (!chosen(def, k)) { // "random effects", "errors HC3": a choice right next to the name of its setting
      const name = `(?:${telling(k.replace(/_/g, " ")).filter((w) => w.length > 3).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, by = name === "(?:)" ? [] : opts.filter((v) => typeof v === "string" && v.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}_])(?:${whole(fold(v.replace(/_/g, " ")))}\\s+${name}|${name}\\s+${whole(fold(v.replace(/_/g, " ")))})`, "iu").test(fold(t)));
      if (by.length && !by.includes(all[k])) add(`${by.map((v) => v.replace(/_/g, " ")).join(" / ")} (${k.replace(/_/g, " ")})`, k);
      continue;
    }
    const saidOpts = saidChoices(def, k, opts, t), own = telling(k.replace(/_/g, " ")).filter((w) => w.length > 3);
    if (saidOpts.length) { if (!saidOpts.includes(all[k]) && !(typeof all[k] === "string" && all[k].length > 3 && !saidOpts.some((o) => o.includes(all[k])) && wordsOf(t).some((w) => w.startsWith(fold(all[k]))))) add(saidOpts.map((v) => v.replace(/_/g, " ")).join(" / "), k); }
    else {
      const words = wordsOf(t), at = words.findIndex((w) => own.some((o) => alike(o, w)) || addWords(k).some((x) => new RegExp(`^(?:${x})$`, "iu").test(w)));
      const next = at < 0 ? null : words.slice(at + 1).find((w) => !rx("^(?:{value_link}|{article}|{with_word}|{from_word})$", "iu").test(w));
      if (next && next.length > 2 && !telling(def.title).some((x) => alike(x, next)) && !Object.keys(P).some((o) => o !== k && isKey(def, o, next))) add(`${k.replace(/_/g, " ")} ${next}`, k);
    }
  }
  // "By the method X", "errors of the type HC9": X must be somewhere, or this step does not know it.
  for (const m of t.matchAll(rx("(?<![\\p{L}\\p{N}_]){choice_lead}\\s{1,2}(?:(?:{value_link}|{article})\\s{1,2})*([\\p{L}\\p{N}_-]{3,})", "giu"))) {
    const w = fold(m[1]), known = has.s.some((v) => alike(fold(v), w) || fold(v).includes(w)) || Object.entries(P).some(([k, p]) => (main(p).enum ?? []).includes(all[k]) && saidChoices(def, k, [all[k]], w).length) || kindsNamed(w, defs).length || rx("^(?:{value_link}|{article}|{with_word}|{from_word}|{and_also}|{small_word_any}|{after_word}|{step_word}|{column_word}|{kind_tail})$", "iu").test(w) || telling(def.title).some((x) => alike(x, w));
    if (!known && !missing.some((x) => fold(x.word).includes(w))) add(m[1]);
  }
  for (const w of strangeChoices({ q, def, params: all, columns: columns ?? [], steps, defs })) if (!missing.some((x) => fold(x.word).includes(fold(w)))) add(w, null, w !== fold(w));
  // Another calculation than the one that was asked: "the moving median" and a moving average.
  const calcs = Object.entries(PACKS.reduce((o, p) => { for (const [k, v] of Object.entries(p.choice_words ?? {})) if (["mean", "sum", "median", "min", "max"].includes(k)) (o[k] ??= []).push(...v); return o; }, {})), calcIn = (x) => calcs.filter(([k, v]) => wordsOf(x).some((w) => w === k || v.some((r) => new RegExp(`^(?:${r})$`, "iu").test(w)))).map(([k]) => k);
  for (const [k, p] of Object.entries(P)) if (main(p).enum && typeof all[k] === "string" && all[k].includes("_")) {
    const does = calcIn(all[k].replace(/_/g, " ")), want = calcIn(t);
    if (does.length && want.length && !does.some((x) => want.includes(x))) add(wordsOf(t).find((w) => calcIn(w).length) ?? want[0], k, true);
  }
  // "Per school type" while the step groups by a column that the request does not say.
  if (columns?.length && (params?.group_by?.length || params?.by?.length)) for (const m of t.matchAll(rx("(?<![\\p{L}\\p{N}_]){per_word}\\s+(?:{article}\\s+)?(\\p{L}{4,})", "giu"))) if (!has.s.some((v) => alike(fold(v), m[1]) || kin(fold(v), m[1])) && !columns.some((c) => alike(fold(c), m[1])) && !rx("^(?:{time_col}|{date_col}|{step_word}|{row_word}|{column_word}|{any_kind}|{small_word_any})$", "iu").test(m[1]) && !said.some((c) => [params.group_by, params.by].flat().some((g) => (g?.column ?? g) === c))) add(m[1], "group_by" in P ? "group_by" : "by", true);
  // "Renames it to households".
  const renamed = rx("(?<![\\p{L}\\p{N}_])(?:{rename_verb})\\p{L}*\\s+(?:\\S+\\s+){0,4}?(?:{rename_to})\\s+([\\p{L}\\p{N}_]{3,})", "iu").exec(t);
  if (renamed && (takesText || JSON.stringify(P).includes("\"rename\"")) && !inText(renamed[1])) add(renamed[1]);
  // "Set its patience to 9": a setting with a value that this step does not have.
  for (const x of strangeSettings(t, def)) if (!missing.some((m) => fold(m.word).includes(x.name))) { const at = missing.findIndex((m) => m.loose && !m.key && x.n.some((v) => near(v, Number(m.word)))); if (at >= 0) missing.splice(at, 1); add(x.word, null, true); }
  // "Without standardising": a setting that is on by itself has to be off, and what this step does not know is said.
  for (const m of t.matchAll(rx("(?<![\\p{L}\\p{N}_])(?:{without_word})\\s+(?:{article}\\s+|{value_link}\\s+|{inf_to}\\s+)?([\\p{L}-]{4,})", "giu"))) {
    const on = Object.keys(P).filter((k) => main(P[k]).type === "boolean" && main(P[k]).default === true && !/^(?:drop|remove|exclude|ignore|skip|no)_/.test(k) && isKey(def, k, m[1]));
    if (on.length) { if (on.every((k) => all[k] !== false)) add(m[0].trim(), on[0], true); }
    else if (!knownWord({ def, params, columns: columns ?? [], defs })(m[1]) && !has.s.some((v) => fold(v).includes(m[1]))) unused.push(m[0].trim());
  }
  // What is calculated per group: "the total of", "the average of".
  const fns = P.aggregates && main(P.aggregates).items?.properties?.fn?.enum;
  if (fns) { const f = saidChoices(def, "fn", fns.filter((x) => ["sum", "mean", "median", "min", "max", "std"].includes(x)), t); if (f.length && !f.some((x) => (all.aggregates ?? []).some((a) => a?.fn === x))) add(f.join(" / "), "aggregates"); }
  // The order: "highest first", "aflopend".
  const down = edge("pr_down").test(t), deep = JSON.stringify(all);
  if (down && ("descending" in P ? all.descending !== true : P.by && /"descending"/.test(JSON.stringify(P.by)) && !/"descending":true/.test(deep))) add(edge("pr_down").exec(t)[0], "descending" in P ? "descending" : "by");
  if ("largest" in P && edge("pr_low_end").test(t) && all.largest !== false) add(edge("pr_low_end").exec(t)[0], "largest");
  return { missing, unused: [...new Set(unused)] };
}

// The settings of a new step that go into it: { params, own: [setting] }. A setting that says the same as its default
// and that nobody asked for is left out, and so is one that nobody asked for and the step can do without. own: what
// the step cannot do without or what the request may mean in other words, filled in by the language model.
export function fitted({ q, def, params = {}, columns = null, defs = [def] }) {
  const text = String(q ?? ""), words = wordsIn(text), P = props(def), must = new Set(def?.params?.required ?? []), out = {}, own = [];
  const cols = columns ?? [], colSaid = (c) => says(text, c) || textSaid(c, text, words) || telling(c).some((x) => words.some((w) => w.length > 3 && alike(x, w)));
  const elsewhere = strangeSettings(text, def).flatMap((x) => x.n); // "the sweetness to 12" is not a number for another setting
  for (const [k, given] of Object.entries(params ?? {})) {
    // A list of columns as plain names, where this step wants { column: name }.
    const p = main(P[k]), item = main(p.items), v = Array.isArray(given) && item.properties?.column && given.length && given.every((x) => typeof x === "string") ? given.map((column) => ({ column })) : given;
    const asDefault = p.default !== undefined && JSON.stringify(p.default) === JSON.stringify(v), named = settingSaid(def, k, text, words) || isKey(def, k, text);
    if (!P[k] || (empty(v) && !must.has(k)) || (empty(v) && must.has(k))) continue;
    const keep = () => { out[k] = v; }, mine = () => { out[k] = v; if (!asDefault) own.push(k); }, drop = () => { if (must.has(k)) mine(); };
    if (typeof v === "boolean") { const order = (k === "descending" && edge("pr_down").test(text)) || (k === "largest" && edge("pr_low_end").test(text)); if (order || (named && !asDefault)) keep(); else drop(); continue; }
    if (typeof v === "number") { if (numberSaid(v, null, text) && (named || !elsewhere.some((x) => near(x, v)))) keep(); else drop(); continue; }
    if (p.enum) { if ((choiceSaid(def, k, v, text, words) && !byOther(def, k, v, text)) || saidChoices(def, k, [v], text).length) keep(); else if (asDefault) drop(); else mine(); continue; }
    if (asDefault) { drop(); continue; }
    if (typeof v === "string") {
      const what = holds(def, k);
      if (textSaid(v, text, words) || (what === "column" && colSaid(v)) || (/^(?:expr|query|code)$/.test(k) && (cols.some((c) => says(v, c) && colSaid(c)) || !cols.length))) keep(); else drop();
      continue;
    }
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) {
      const yes = v.filter(colSaid);
      if (yes.length) out[k] = ["column", "columns"].includes(holds(def, k)) ? yes : v; else if (named && !must.has(k)) mine(); else drop();
      continue;
    }
    if (k === "names" && Array.isArray(v) && !v.some((x) => x?.name && textSaid(x.name, text, words) && fold(x.name).replace(/[^\p{L}\p{N}]/gu, "") !== fold(x.column ?? "").replace(/[^\p{L}\p{N}]/gu, ""))) continue; // names nobody asked for
    const inner = values(v), said = inner.n.every((x) => numberSaid(x, null, text)) && (!inner.s.length || inner.s.some((x) => colSaid(x)));
    if (said) keep(); else if (named || k === "aggregates") mine(); else drop(); // what is calculated never goes in silence
  }
  // A setting that only works with a choice of the same name: "a share of 0.1" also sets the method to share.
  for (const k of Object.keys(out)) if (!own.includes(k)) for (const [o, p] of Object.entries(P)) if (o !== k && main(p).enum?.includes(k) && (out[o] === undefined || own.includes(o))) { out[o] = k; const at = own.indexOf(o); if (at >= 0) own.splice(at, 1); }
  if (def.id === "data.select" && out.columns && edge("just_these").test(text)) out.others = "drop"; // "only time and stock"
  if (def.id === "viz.chart" && out.y2 && empty(out.primary)) { out.primary = out.y2; delete out.y2; } // the second axis without a first one
  // "With item along the bottom" as the moment: that setting is one picture per value, and without an x axis the chart shows nothing.
  if (def.id === "viz.chart" && out.moment && empty(out.x) && !cols.includes("time") && !isKey(def, "moment", text)) { out.x = out.moment; delete out.moment; }
  // "Bars of income per region": region goes along the axis, not among the bars.
  if (def.id === "viz.chart" && empty(out.x) && Array.isArray(out.primary) && out.primary.length > 1) {
    const per = out.primary.filter((c) => rx(`(?<![\\p{L}\\p{N}_]){per_word}\\s+(?:{article}\\s+)?${whole(fold(c))}`, "iu").test(fold(text)));
    if (per.length === 1) { out.x = per[0]; out.primary = out.primary.filter((c) => c !== per[0]); }
  }
  // A column that the request says once has one place: not on the x axis and among the lines as well.
  const once = (c) => [...fold(text).matchAll(new RegExp(whole(c), "gu"))].length < 2, taken = new Set(Object.keys(out).filter((k) => holds(def, k) === "column" && typeof out[k] === "string").map((k) => out[k]));
  for (const k of Object.keys(out)) if (holds(def, k) === "columns" && Array.isArray(out[k])) {
    const left = out[k].filter((c) => !(taken.has(c) && once(c)));
    if (left.length || !must.has(k)) { if (left.length) out[k] = left; else delete out[k]; }
    left.forEach((c) => taken.add(c));
  }
  return { params: out, own };
}

// ------------------------------------------------------------ what the tool loop is told, and how often a kind is asked
// "Add 2 sample steps": 2; else 1. The same step is not added twice for one request.
export function howMany(q) {
  const t = String(q ?? ""), n = numbersIn(t).find((x) => rx("^\\s+(?:[\\p{L}-]+\\s+){0,2}[\\p{L}-]*{step_word}(?![\\p{L}\\p{N}_])", "iu").test(t.slice(x.end)));
  return Math.max(1, n?.reads[0]?.v ?? 1);
}
// { tools, text } for the tool loop. settings: def -> its settings as text; columns: those the new step reads, or null.
export function newStepHints(asked, { steps, defs, settings, source = null, columns = null }) {
  const like = asked.kinds.length ? [] : kindsLike(asked.parts.join(" "), defs), kinds = asked.kinds.slice(0, 2), title = (s) => (stepLabel(s) === s.id ? s.id : `${s.id} (${stepLabel(s)})`);
  return {
    tools: ["add_step", ...(asked.parts.length > 1 ? ["set_params", "rename_step"] : [])],
    text: [
      "This asks for a new step: call add_step with module, after (the id of the step it reads) and params, which holds every setting the request gives. Leave out what the request does not say; those settings keep their defaults.",
      kinds.length ? `${kinds.length > 1 ? "Modules that fit" : "Module"}: ${kinds.map((d) => `${d.id} (${d.title}), settings: ${settings(d)}`).join(". ")}.` : `${like.length ? `Modules that may fit: ${like.map((d) => `${d.id} (${d.title})`).join(", ")}. ` : ""}All modules: ${defs.map((d) => d.id).join(", ")}.`,
      steps.length ? `Steps: ${steps.slice(-12).map(title).join(", ")}.${asked.after ? ` The new step reads ${asked.after.id}: after is ${JSON.stringify(asked.after.id)}.` : ` Without after it reads ${source?.id ?? "the last step"}.`}` : "",
      columns?.length ? `Columns of ${source.id}: ${columns.slice(0, 25).join(", ")}.` : "",
      asked.parts.length > 1 ? "The request asks for more than this step: do the other part too, with its own call." : "",
    ].filter(Boolean).join("\n"),
  };
}
