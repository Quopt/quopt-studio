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
// Whether a change that the language model proposes comes from the person (owner, 2026-12-27). Once the form of
// set_params showed the settings of a step, size S filled one in for requests that cannot be carried out: 120 for
// "a lot", another step for one that is not there, another setting for one that does not exist. So before the
// person is asked to allow a change, the step, the setting and the value must be found in the request; if not, the
// app asks back and nothing changes. The same for every size.
// Pure, no DOM; tested in Node: tests/change-check.test.mjs.
import { PACKS, rx } from "../locales/index.js";
import { stepLabel } from "./layout.js";
import { nameOf, holds } from "./step-options.js";
import { numbersIn } from "./number-check.js";

export const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plain = (s) => fold(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const whole = (n) => `(?<![\\p{L}\\p{N}_])${plain(n)}(?![\\p{L}\\p{N}_])`;
export const says = (text, n) => String(n ?? "").trim() !== "" && new RegExp(whole(n), "u").test(fold(text));
export const wordsOf = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// The same word in another form or in the other language: "correlatie" and "correlation", "flipper" and "flippers".
export function alike(a, b) {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= 0.75 * Math.max(a.length, b.length);
}
const FEW = new Set(PACKS.flatMap((p) => [...(p.words.article ?? []), ...(p.small_words ?? [])]).map(fold));
export const telling = (s) => wordsOf(s).filter((w) => w.length > 2 && !FEW.has(w));
// The words of a request; "temperature step" written as one word gives its first part as well.
export function wordsIn(text) {
  return telling(text).flatMap((w) => { const m = rx("^(\\p{L}{3,}?){step_word}$", "iu").exec(w); return m ? [w, m[1]] : [w]; });
}
const shares = (names, words) => names.flatMap(telling).some((n) => words.some((w) => alike(n, w)));

// ------------------------------------------------------------ the step
// The steps a text names for certain: "step X", "X step", or a whole name of more than one word.
export function stepsSaid(text, steps) {
  const q = fold(text), quote = "[\"“”‘’']?";
  return steps.filter((s) => [s.id, s.title, stepLabel(s)].filter(Boolean).some((n) => rx(`{step_word}\\s+${quote}${whole(n)}`, "iu").test(q) || rx(`${whole(n)}${quote}\\s+{step_word}(?![\\p{L}\\p{N}])`, "iu").test(q) || (/\s/.test(n) && says(q, n))));
}
const stepNames = (s, defs) => [s.id, s.title, stepLabel(s), s.module.split(".").pop(), defs.find((d) => d.id === s.module)?.title, s.params?.type].filter((x) => typeof x === "string");
const byKind = (s, text) => PACKS.some((p) => (p.step_words?.[s.module] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text)));
// The steps a text may be about, by a word of their name or their kind.
export const stepsMeant = (text, steps, defs) => { const words = wordsIn(text); return steps.filter((s) => says(text, s.id) || (s.id.length > 2 && words.some((w) => w.startsWith(fold(s.id)))) /* "the histogram" for the step hist */ || shares(stepNames(s, defs), words) || byKind(s, text)); };
// "of the step weather" when there is no such step.
function strangeStep(text, steps, defs) {
  const m = rx("(?<![\\p{L}])(?:{setting_in}\\s+(?:{article}\\s+)?|{article}\\s+)(?:{step_word}\\s+[\"“‘']?([\\p{L}\\p{N}_-]+)|([\\p{L}\\p{N}_-]+?)\\s*{step_word}(?![\\p{L}]))", "iu").exec(String(text));
  const name = m?.[1] ?? m?.[2];
  return !!name && !stepsMeant(name, steps, defs).length;
}

// ------------------------------------------------------------ the setting
export const settingSaid = (def, key, text, words) => says(text, key) || shares([key.replace(/_/g, " "), nameOf(def, key) ?? ""], words)
  || PACKS.some((p) => (p.setting_words?.[key] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text)));

// ------------------------------------------------------------ the value
export const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
// The numbers a person wrote, the small ones in words too.
export function numbersSaid(text) {
  const out = [];
  for (const n of numbersIn(text)) for (const r of n.reads ?? []) { const v = r.v * (n.sign ?? 1) * (n.scale ?? 1); out.push(v); if (n.percent) out.push(v / 100); }
  for (const m of String(text).matchAll(/(?<![\p{L}\p{N}_.,])-?\d+(?:[.,]\d+)?/gu)) out.push(Number(m[0].replace(",", ".")));
  const words = wordsOf(text);
  for (const { words: w, ten } of PACKS) [...w.num_units, ten].forEach((u, i) => { if (words.includes(fold(u))) out.push(i + 1); });
  return out;
}
// A number is the person's when they wrote it, or when it is the old one changed as they wrote: "double", "10 more",
// "20 % less", or the same length of time in another unit ("8 hours" for 480 minutes).
export function numberSaid(v, was, text) {
  const said = numbersSaid(text);
  if (said.some((n) => near(n, v)) || (v === 0 && rx("(?<![\\p{L}]){no_value}(?![\\p{L}])", "iu").test(text))) return true;
  if (rx("(?<![\\p{L}]){time_length}(?![\\p{L}])", "iu").test(text) && said.some((n) => [60, 24, 7, 12, 3600, 1440].some((k) => near(n * k, v) || near(n / k, v)))) return true;
  if (typeof was !== "number") return false;
  if (rx("(?<![\\p{L}]){twice}(?![\\p{L}])", "iu").test(text) && near(was * 2, v)) return true;
  if (rx("(?<![\\p{L}]){half_of}(?![\\p{L}])", "iu").test(text) && near(was / 2, v)) return true;
  return rx("(?<![\\p{L}]){by_much}(?![\\p{L}])", "iu").test(text) && said.some((n) => [was + n, was - n, was * n, was / n, was * (1 + n), was * (1 - n)].some((x) => near(x, v)));
}
export const textSaid = (v, text, words) => says(text, v) || (telling(v).length > 0 && telling(v).every((x) => words.some((w) => alike(x, w))));
export const choiceSaid = (def, key, v, text, words) => textSaid(v, text, words) || telling(v).some((x) => words.some((w) => w.length > 4 && x.length > 2 && w.startsWith(x)))
  || PACKS.some((p) => [`${def.id}.${key}`, `*.${key}`, "*"].some((k) => (p.step_options?.[k]?.[v] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text))))
  || PACKS.some((p) => (p.choice_words?.[v] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text)));
// A list of names in a setting that is not named: each name that comes in, else one that goes out, must be in the
// request. A name counts by one of its words, but one word stands for one name: "the doctors" does not say which
// of doctor_busy and doctor_queue.
function listSaid(now, old, text, words) {
  const come = now.filter((x) => !old.includes(x)), gone = old.filter((x) => !now.includes(x)), used = new Set();
  const said = (x) => { if (textSaid(x, text, words)) return true; const w = words.find((y) => !used.has(y) && telling(x).some((z) => alike(z, y))); if (w) used.add(w); return !!w; };
  return come.length ? come.every(said) : gone.some(said);
}
const typesOf = (p) => { const one = p?.anyOf ? p.anyOf.find((x) => x.type !== "null") ?? p : p; return [one?.type ?? []].flat(); };
const numeric = (v) => typeof v === "number" || (typeof v === "string" && /^-?\d+(?:[.,]\d+)?$/.test(v.trim()));
const num = (v) => (typeof v === "number" ? v : Number(v.trim().replace(",", ".")));
// The numbers and the values of conditions inside a list of small objects that were not there before.
function insides(now, was) {
  const old = JSON.stringify(was ?? null), out = [];
  const look = (v, key) => { if (Array.isArray(v)) v.forEach((x) => look(x, key)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) look(x, k); else if ((typeof v === "number" || (key === "value" && typeof v === "string" && v !== "")) && !old.includes(JSON.stringify(v))) out.push(v); };
  look(now, "");
  return out;
}

// Settings that say the same as now, an empty one that was empty included, are no change.
export const empty = (v) => v === null || v === undefined || v === "" || (typeof v === "object" && !Object.keys(v).length);
export const sameSetting = (now, was, p) => JSON.stringify(now) === JSON.stringify(was ?? null) || (empty(now) && empty(was)) || (was === undefined && p?.default !== undefined && JSON.stringify(now) === JSON.stringify(p.default));

// The names of columns in the settings that are not among names: the setting looks for a column that is not there.
export function strangeColumns(def, set, names) {
  const out = [], has = new Set(names), props = def?.params?.properties ?? {};
  const look = (p, v, here) => {
    if (Array.isArray(v)) return v.forEach((x) => look(p?.items ?? {}, x, here));
    if (v && typeof v === "object") { for (const [k, x] of Object.entries(v)) look(p?.properties?.[k], x, k === "column" || p?.properties?.[k]?.format === "column"); return; }
    if (here && typeof v === "string" && v !== "" && !has.has(v)) out.push(v);
  };
  for (const [k, v] of Object.entries(set)) look(props[k], v, ["column", "columns"].includes(holds(def, k)));
  return [...new Set(out)];
}

// The request without the first time it names the step: "Can the step chart have another name?" gives no new name.
const withoutStep = (q, step, title) => (says(stepLabel(step), title) || says(step.id, title) ? fold(q).replace(new RegExp(whole(title), "u"), " ") : q);
// A new step for a request about a step that is there, which asks for no new one: the step it is about, else null.
export function notNew(q, module, steps, def) {
  const said = stepsSaid(q, steps);
  return said.length && !has("new_word", q) && !byKind({ module }, q) && !shares([def?.title ?? "", module.split(".").pop()], wordsIn(q).filter((w) => !said.some((s) => names(s).some((n) => telling(n).includes(w))))) ? said : null;
}
// What is not in the request: null when all is well, else { what: "step", steps, named: the request names them for certain } | { what: "setting", key, value }
// | { what: "value", key } | { what: "name" }. q: the request; before: what the person asked just before; tool and args as called, with
// the settings that change in set and what they were in was; steps: of the pipeline, step: the one to change.
export function notAsked({ q, before = "", tool, step, steps, set = {}, was = {}, def, defs }) {
  const words = wordsIn(q), keys = Object.keys(set), said = stepsSaid(q, steps), meant = stepsMeant(q, steps, defs);
  const sure = stepsSaid(before, steps), earlier = sure.length ? sure : stepsMeant(before, steps, defs); // the step of the request before, not one that shares a word with it
  const only = (k) => steps.filter((s) => defs.find((d) => d.id === s.module)?.params?.properties?.[k]).length === 1;
  const known = said.length ? said.includes(step) || says(q, step.id)
    : meant.includes(step) || (!strangeStep(q, steps, defs) && ((!meant.length && earlier.includes(step)) || (keys.length > 0 && keys.every(only) && keys.some((k) => settingSaid(def, k, q, words)))));
  if (!known) return { what: "step", named: said.length > 0, steps: (said.length ? said : meant).slice(0, 6) };
  // A new name must be in the request, unless it asks to think of one.
  if (tool === "rename_step") return !set.title || textSaid(String(set.title), withoutStep(q, step, set.title), wordsIn(withoutStep(q, step, set.title))) || has("own_idea", q) ? null : { what: "name" };
  if (tool !== "set_params") return null;
  // "Make that 100": the setting of the request before, only when this one names no step itself.
  const beforeWords = wordsIn(before), props = def?.params?.properties ?? {}, anySaid = Object.keys(props).some((k) => settingSaid(def, k, q, words));
  for (const [key, v] of Object.entries(set)) {
    const p = props[key], old = was[key], types = typesOf(p);
    const named = settingSaid(def, key, q, words) || (!anySaid && !meant.length && settingSaid(def, key, before, beforeWords)) || (!empty(old) && typeof old !== "object" && (numeric(old) ? numbersSaid(q).some((n) => near(n, num(old))) : textSaid(String(old), q, words)));
    if (empty(v)) { if (!named) return { what: "setting", key, value: v }; continue; }
    if (typeof v === "boolean") { if (!named && !shares([p?.description ?? ""], words.filter((w) => w.length > 4))) return { what: "setting", key, value: v }; continue; }
    if (numeric(v) && !p?.enum) {
      if (!numberSaid(num(v), old, q) && !(named && !numbersSaid(q).length && numbersSaid(before).some((n) => near(n, num(v))))) return { what: "value", key };
      if (!named) return { what: "setting", key, value: v };
      continue;
    }
    if (p?.enum) { if (!choiceSaid(def, key, v, q, words)) return { what: named ? "value" : "setting", key, value: v }; continue; }
    if (Array.isArray(v) || typeof v === "object") {
      for (const x of insides(v, old)) if (typeof x === "number" ? !numberSaid(x, null, q) : !textSaid(x, q, words) && !(numeric(x) && numberSaid(num(x), null, q))) return { what: "value", key };
      if (!named && Array.isArray(v) && v.every((x) => typeof x === "string") && !listSaid(v, Array.isArray(old) ? old : [], q, words)) return { what: "setting", key, value: v };
      continue;
    }
    if (types.includes("string") && !named && !textSaid(v, q, words)) return { what: "setting", key, value: v };
  }
  return null;
}

// ------------------------------------------------------------ is it a request for a change?
const begins = (key, q) => rx(`^(?:(?:{change_lead}|{asks_you})[ ,]+)*{${key}}(?![\\p{L}\\p{N}])`, "iu").test(q), has = (key, q) => rx(`(?<![\\p{L}\\p{N}]){${key}}(?![\\p{L}\\p{N}])`, "iu").test(q);
const polite = (q) => rx("^(?:{change_lead}|{asks_you})(?![\\p{L}\\p{N}])", "iu").test(q);
const trimmed = (q) => String(q ?? "").trim().replace(/^[^\p{L}\p{N}"“'‘]+/u, "");
// "Can I …?", "How do I …?", "Is it possible to …?": it wants to know whether or how, and nothing is to be done yet.
// "Can you …?" is a polite request.
export const asksWhether = (q) => { const t = trimmed(q); return !polite(t) && rx("^(?:{and_also}[ ,]+)?{can_ask}(?![\\p{L}\\p{N}])", "iu").test(t); };
// A request to change a step that is there, whatever its verb: "Run the step chain for 60 periods", "The step des
// should stop at 540" (owner, 2026-12-27). No list of verbs: the step must be named for certain, the sentence must be
// an order or a wish and no question, and it must say what changes: a setting of that step, a choice or a number, a
// new name, or that the step must go. Returns { what: "set" | "rename" | "remove", step } or null.
export function changeOfStep(text, steps, defs) {
  const q = trimmed(text), kind = polite(q);
  if (!q || (!kind && (/\?\s*$/.test(q) || begins("ask_start", q) || asksWhether(q)))) return null;
  // More than one sentence with a question at the end asks for an answer: "Use Germany: what was …?"
  if (/[.:;]\s.*\?\s*$/.test(q)) return null;
  const sure = stepsSaid(q, steps), step = sure[0] ?? steps.find((s) => says(q, s.id) && Object.keys(settingsOf(s, defs)).some((k) => /_/.test(k) && says(q, k)));
  if (!step) return null;
  const wish = has("wish", q) || has("no_need", q), order = kind || (!begins("no_verb_start", q) && !begins("where_start", q)), tells = begins("tell_start", q) || (kind && has("tell_end", q));
  const rest = names(step).reduce((t, n) => t.replace(new RegExp(whole(n), "giu"), " "), fold(q)); // the name of the step says nothing about what changes
  const props = settingsOf(step, defs), def = defOf(step, defs), words = wordsIn(rest), keys = Object.keys(props).filter((k) => !FEW.has(k) && (k.length > 2 || numbersIn(rest).length)); // "k" and "dt" only beside a number
  const byName = keys.some((k) => says(rest, k) || says(rest, nameOf(def, k) ?? "")), number = numbersIn(rest).length > 0;
  const choice = keys.some((k) => (props[k].enum ?? []).some((v) => typeof v === "string" && v.length > 2 && says(rest, v)));
  const loose = keys.some((k) => settingSaid(def, k, rest, words));
  if (tells) return step.module.startsWith("viz.") && has("only_word", rest) ? { what: "set", step } : null;
  if (!wish && !order && !(begins("where_start", q) && (byName || loose) && (number || choice))) return null;
  if (has("no_need", rest) || (has("gone_word", rest) && !byName)) return { what: "remove", step };
  if (has("name_word", rest) && !byName) return { what: "rename", step };
  return byName || number || choice || (loose && wish) || (step.module.startsWith("viz.") && has("only_word", rest)) ? { what: "set", step } : null;
}
const defOf = (s, defs) => defs.find((d) => d.id === s.module && (!s.version || d.version === s.version)) ?? defs.find((d) => d.id === s.module), settingsOf = (s, defs) => defOf(s, defs)?.params?.properties ?? {};
const names = (s) => [...new Set([s.title, stepLabel(s), s.id].filter(Boolean))].sort((a, b) => b.length - a.length);
