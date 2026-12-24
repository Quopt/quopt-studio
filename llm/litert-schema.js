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
// LiteRT-LM (0.21.0) has no response_format: a JSON Schema can only reach the model as a tool
// whose parameters have a schema. This turns a schema of the app into tools, and the tool call
// that comes back into the JSON text the app expects. The library does not hold the model to the
// schema, so misfit() checks what came back. Pure; tests/litert.test.mjs.
//
// What the chat template of Gemma 4 can hold decides the form: every value has a type, an enum
// only on a text, no anyOf, and names without dots or spaces.

const NULL = "null"; // null in an enum, written as a text and turned back
const plainName = (s) => String(s).replace(/[^A-Za-z0-9_]/g, "_").replace(/^(?=\d)/, "_");

// {anyOf: [X, {type: "null"}]} is X or null: the only anyOf inside a schema that a tool can hold.
function flat(s) {
  const alts = s.anyOf?.filter((x) => x.type !== "null");
  if (alts?.length !== 1 || alts.length === s.anyOf.length) return s;
  const { anyOf: _, ...rest } = s;
  return { ...rest, ...alts[0], ...(alts[0].enum ? { enum: [...alts[0].enum, null] } : { type: [typeOf(alts[0]), "null"] }) };
}
const holds = (s) => !flat(s).anyOf && Object.values(flat(s).properties ?? {}).every(holds) && (!flat(s).items || holds(flat(s).items));

function typeOf(s) {
  if (Array.isArray(s.type)) return s.type.find((t) => t !== "null") ?? "string";
  if (s.type) return s.type;
  if (s.properties) return "object";
  if (s.items) return "array";
  return "string"; // an enum without a type, or any value
}

// A schema of the app as the subset LiteRT-LM reads (conversation_config.d.ts, Schema).
export function toLiteRT(schema) {
  const s = flat(schema);
  const type = typeOf(s), out = { type };
  if (s.description) out.description = s.description;
  if (type === "object") {
    const names = nameMap(s);
    out.properties = Object.fromEntries(Object.entries(s.properties ?? {}).map(([k, v]) => {
      const x = toLiteRT(v);
      if (names.get(k) !== k) x.description = [k, x.description].filter(Boolean).join(": "); // the name the prompt uses
      return [names.get(k), x];
    }));
    const required = (s.required ?? []).filter((k) => names.has(k)).map((k) => names.get(k));
    if (required.length) out.required = required;
  } else if (type === "array") out.items = toLiteRT(s.items ?? { type: "string" });
  else if (s.enum && type === "string") out.enum = s.enum.map((v) => (v === null ? NULL : String(v)));
  return out;
}

// Property name -> the plain name given to the model, each one different.
function nameMap(s) {
  const map = new Map(), used = new Set();
  for (const k of Object.keys(s.properties ?? {})) {
    let n = plainName(k);
    while (used.has(n)) n += "_";
    used.add(n); map.set(k, n);
  }
  return map;
}

// The value that came back, with the app's own names and values.
export function fromLiteRT(schema, v) {
  const s = flat(schema), type = typeOf(s);
  if (type === "object" && v && typeof v === "object" && !Array.isArray(v)) {
    const back = new Map([...nameMap(s)].map(([k, n]) => [n, k])), out = {};
    for (const [n, x] of Object.entries(v)) { const k = back.get(n) ?? n; if (x === null && !s.required?.includes(k) && misfit(s.properties?.[k] ?? {}, x)) continue; out[k] = s.properties?.[k] ? fromLiteRT(s.properties[k], x) : x; }
    return out;
  }
  if (type === "array" && typeof v === "string") v = [v]; // one item, written without its list
  if (type === "array" && Array.isArray(v)) return v.slice(0, s.maxItems ?? Infinity).map((x) => fromLiteRT(s.items ?? {}, x));
  if (s.enum && !s.enum.includes(v)) {
    if (v === NULL && s.enum.includes(null)) return null;
    const same = s.enum.find((x) => x !== null && String(x) === String(v));
    if (same !== undefined) return same;
  }
  return v;
}

// The tools for one schema: [{tool, back(args) -> the JSON value}].
//   {anyOf: [{tool: "x", args}, ...]} (agent.js callSchema): each choice is a tool of its own;
//   anything else: one tool, write_json, whose parameters are the schema.
export function schemaTools(schema) {
  if (isToolChoice(schema)) {
    return schema.anyOf.map((o) => {
      const name = o.properties.tool.enum[0], { tool: _, ...rest } = o.properties;
      const nested = Object.keys(rest).length === 1 && rest.args; // {tool, args:{...}}
      const params = nested ? rest.args : { type: "object", properties: rest, required: (o.required ?? []).filter((k) => k !== "tool") };
      return { tool: { name, description: DESCRIBE[name] ?? `The tool ${name} of the app.`, parameters: withoutLong(toLiteRT(params)) },
        back: (args) => (nested ? { tool: name, args: fromLiteRT(params, args ?? {}) } : { tool: name, ...fromLiteRT(params, args ?? {}) }) };
    });
  }
  if (!holds(schema)) return null; // no form the template can hold: asked as text
  return [{ tool: { name: "write_json", description: "Give the answer. The parameters are the JSON object asked for.", parameters: toLiteRT(schema) }, back: (args) => fromLiteRT(schema, args ?? {}) }];
}
// The tools stand in the prompt, so every choice of an enum costs tokens: the 200 tool names of
// more_tools took 900 of the 3072. A longer list than this is left out; agent.js checks the value.
const LONGEST = 40;
function withoutLong(s) {
  if (s.enum?.length > LONGEST) { const { enum: _, ...rest } = s; return rest; }
  return { ...s, ...(s.items ? { items: withoutLong(s.items) } : {}), ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, withoutLong(v)])) } : {}) };
}
const DESCRIBE = {
  more_tools: "Ask for other tools of the catalogue, by name.",
  ask_user: "Ask the person one short question when their question is unclear.",
  answer: "Give the answer to the person, in the parameter text.",
};

// Does this schema leave each choice a tool of its own (agent.js)? The tool loop checks the
// parameters itself and tells the model what was wrong.
export const isToolChoice = (schema) => !!schema.anyOf?.every((o) => o.properties?.tool?.enum?.length === 1);

// Why a value does not fit the schema, or null. A library that forces the format cannot give such
// an answer; this one can, and nothing may be changed on the ground of it.
export function misfit(s, v, at = "the answer") {
  if (s.anyOf) return s.anyOf.some((x) => !misfit(x, v, at)) ? null : `${at} has a form that was not asked for`;
  if (s.enum) return s.enum.includes(v) ? null : `${at} is not one of the choices`;
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : s.properties ? ["object"] : s.items ? ["array"] : [];
  const is = v === null ? "null" : Array.isArray(v) ? "array" : typeof v;
  if (types.length && !types.some((t) => t === is || (t === "integer" && Number.isInteger(v)))) return `${at} is not of type ${types.join(" or ")}`;
  if (is === "array") {
    if (v.length < (s.minItems ?? 0)) return `${at} has too few items`;
    for (const x of v) { const bad = s.items && misfit(s.items, x, `an item of ${at}`); if (bad) return bad; }
  }
  if (is === "object") {
    for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${k} is missing`;
    for (const [k, x] of Object.entries(v)) {
      if (!s.properties?.[k]) { if (s.additionalProperties === false) return `${k} was not asked for`; continue; }
      const bad = misfit(s.properties[k], x, k);
      if (bad) return bad;
    }
  }
  return null;
}

// A part of an answer that is missing or has no usable form gets the default of its schema, when it
// has one: "n is missing" is then no reason to throw away an order that is right.
export function filled(s, v) {
  if (!s.properties || !v || typeof v !== "object" || Array.isArray(v)) return v;
  const out = { ...v };
  for (const [k, x] of Object.entries(s.properties)) if (x.default !== undefined && (!Object.hasOwn(v, k) || misfit(x, v[k]))) out[k] = x.default;
  return out;
}

// The first tool call as JSON text, or null when it is none of these tools.
export function callText(tools, calls) {
  const f = calls?.[0]?.function, t = f && tools.find((x) => x.tool.name === f.name);
  if (!t) return null;
  let args = f.arguments;
  if (typeof args === "string") { try { args = JSON.parse(args); } catch { return null; } }
  return JSON.stringify(t.back(args));
}

// JSON the model wrote as plain text (the library leaves it free to do so): the object without
// a code fence or words around it. null when there is no valid object.
export function jsonInText(text) {
  const s = String(text ?? ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.stringify(JSON.parse(s.slice(a, b + 1))); } catch { return null; }
}
