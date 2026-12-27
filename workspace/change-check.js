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

const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const plain = (s) => fold(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const whole = (n) => `(?<![\\p{L}\\p{N}_])${plain(n)}(?![\\p{L}\\p{N}_])`;
const says = (text, n) => String(n ?? "").trim() !== "" && new RegExp(whole(n), "u").test(fold(text));
const wordsOf = (s) => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// The same word in another form or in the other language: "correlatie" and "correlation", "flipper" and "flippers".
function alike(a, b) {
  if (a === b) return true;
  let n = 0;
  while (n < a.length && a[n] === b[n]) n++;
  return n >= 4 && n >= 0.75 * Math.max(a.length, b.length);
}
const FEW = new Set(PACKS.flatMap((p) => [...(p.words.article ?? []), ...(p.small_words ?? [])]).map(fold));
const telling = (s) => wordsOf(s).filter((w) => w.length > 2 && !FEW.has(w));
// The words of a request; "temperature step" written as one word gives its first part as well.
function wordsIn(text) {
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
const settingSaid = (def, key, text, words) => says(text, key) || shares([key.replace(/_/g, " "), nameOf(def, key) ?? ""], words)
  || PACKS.some((p) => (p.setting_words?.[key] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text)));

// ------------------------------------------------------------ the value
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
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
function numberSaid(v, was, text) {
  const said = numbersSaid(text);
  if (said.some((n) => near(n, v)) || (v === 0 && rx("(?<![\\p{L}]){no_value}(?![\\p{L}])", "iu").test(text))) return true;
  if (rx("(?<![\\p{L}]){time_length}(?![\\p{L}])", "iu").test(text) && said.some((n) => [60, 24, 7, 12, 3600, 1440].some((k) => near(n * k, v) || near(n / k, v)))) return true;
  if (typeof was !== "number") return false;
  if (rx("(?<![\\p{L}]){twice}(?![\\p{L}])", "iu").test(text) && near(was * 2, v)) return true;
  if (rx("(?<![\\p{L}]){half_of}(?![\\p{L}])", "iu").test(text) && near(was / 2, v)) return true;
  return rx("(?<![\\p{L}]){by_much}(?![\\p{L}])", "iu").test(text) && said.some((n) => [was + n, was - n, was * n, was / n, was * (1 + n), was * (1 - n)].some((x) => near(x, v)));
}
const textSaid = (v, text, words) => says(text, v) || (telling(v).length > 0 && telling(v).every((x) => words.some((w) => alike(x, w))));
const choiceSaid = (def, key, v, text, words) => textSaid(v, text, words) || telling(v).some((x) => words.some((w) => w.length > 4 && x.length > 2 && w.startsWith(x)))
  || PACKS.some((p) => [`${def.id}.${key}`, `*.${key}`, "*"].some((k) => (p.step_options?.[k]?.[v] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text))))
  || PACKS.some((p) => (p.choice_words?.[v] ?? []).some((w) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${w})(?![\\p{L}\\p{N}])`, "iu").test(text)));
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
const empty = (v) => v === null || v === undefined || v === "" || (typeof v === "object" && !Object.keys(v).length);
export const sameSetting = (now, was, p) => JSON.stringify(now) === JSON.stringify(was ?? null) || (empty(now) && empty(was)) || (was === undefined && p?.default !== undefined && JSON.stringify(now) === JSON.stringify(p.default));

// The names of columns in the settings that are not among names: the setting looks for a column that is not there.
export function strangeColumns(def, set, names) {
  const out = [], has = new Set(names), props = def?.params?.properties ?? {};
  const look = (p, v, here) => {
    if (Array.isArray(v)) return v.forEach((x) => look(p?.items ?? {}, x, here));
    if (v && typeof v === "object") { for (const [k, x] of Object.entries(v)) look(p?.properties?.[k], x, k === "column" || p?.properties?.[k]?.format === "column"); return; }
    if (here && typeof v === "string" && v !== "" && !has.has(v)) out.push(v);
  };
  for (const [k, v] of Object.entries(set)) look(props[k], v, ["column", "columns"].includes(holds(def, k)) && (props[k]?.format === "column" || props[k]?.items?.format === "column"));
  return [...new Set(out)];
}

// What is not in the request: null when all is well, else { what: "step", steps, named: the request names them for certain } | { what: "setting", key, value }
// | { what: "value", key }. q: the request; before: what the person asked just before; tool and args as called, with
// the settings that change in set and what they were in was; steps: of the pipeline, step: the one to change.
export function notAsked({ q, before = "", tool, step, steps, set = {}, was = {}, def, defs }) {
  const words = wordsIn(q), keys = Object.keys(set), said = stepsSaid(q, steps), meant = stepsMeant(q, steps, defs);
  const sure = stepsSaid(before, steps), earlier = sure.length ? sure : stepsMeant(before, steps, defs); // the step of the request before, not one that shares a word with it
  const only = (k) => steps.filter((s) => defs.find((d) => d.id === s.module)?.params?.properties?.[k]).length === 1;
  const known = said.length ? said.includes(step) || says(q, step.id)
    : meant.includes(step) || (!strangeStep(q, steps, defs) && ((!meant.length && earlier.includes(step)) || (keys.length > 0 && keys.every(only) && keys.some((k) => settingSaid(def, k, q, words)))));
  if (!known) return { what: "step", named: said.length > 0, steps: (said.length ? said : meant).slice(0, 6) };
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
      if (!named && Array.isArray(v) && v.every((x) => typeof x === "string") && !v.some((x) => (old ?? []).includes?.(x) || telling(x).some((y) => words.some((w) => alike(y, w))))) return { what: "setting", key, value: v };
      continue;
    }
    if (types.includes("string") && !named && !textSaid(v, q, words)) return { what: "setting", key, value: v };
  }
  return null;
}
