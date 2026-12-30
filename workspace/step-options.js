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
// How the settings of a step are laid out for someone who does not know the terms (owner,
// 2026-12-23): plain names, the few settings that matter first, everything else in groups
// that open with a click. No setting is ever left out: layout() places every field that
// step-check.js gives, and tests/step-options.test.mjs checks that for every step.
// Pure, no DOM; the HTML is in step-form.js.
import { SMALL } from "./charts.js";
import { rx } from "../locales/index.js";
import { fieldOf } from "./step-info.js";

// What a setting is called in the form: per key, and per step where a key means something else.
// The technical name stays the name in the model file, for the assistant and in JSON.
export const NAMES = {
  time: "Time column", value: "Number column", group_by: "Split into groups by", seed: "Random start number", weight: "Weight column", confidence: "How sure (confidence)",
  to: "To", predictors: "What might explain it", outcome: "What you want to explain", dependent: "What you want to explain", target: "What you want to predict",
  features: "What to predict it with", into: "Name of the new column", path: "File or web address", items: "Questions or items", replications: "Number of repeats",
  dt: "Time step", categorical: "Columns that are categories", threshold: "Limit", reference: "Compare with", n: "How many", event: "Event column",
  batch_rows: "Rows per batch", cluster: "Rows that belong together", lags: "Steps back in time", horizon: "How far ahead", folds: "Number of test rounds",
  chart_size: "Size of the chart", max_iter: "Most attempts", entity: "Who or what", bins: "Number of bars", split_column: "Column that splits train and test",
  party: "Party column", seats: "Seats column", age: "Age column", order_by: "Order by", filename: "File name", delimiter: "Sign between columns", expr: "Formula",
  suffix: "Added to the name", action: "What to do", ignore_words: "Words to ignore", coordinates: "Kind of coordinates", labels: "Names", standardise: "Put on the same scale",
  ties: "When two are equal", region: "Region column", missing: "Empty values", missing_values: "Counts as empty", save_every: "Save every",
  test_share: "Part kept for testing", algorithm: "Kind of model", sd: "Standard deviation", votes: "Votes column", respondent: "Person column", chosen: "Chosen or not",
  text: "Text column", top: "How many to show", description: "What should it do?", operation: "What to do with the text", raw_score: "Raw score column",
  statistic: "What to calculate", k: "Number of groups", left_key: "Column in the first table", right_key: "Column in the second table", on: "Column that is in both tables",
  left_on: "Column in the first table", right_on: "Column in the second table", how: "Which rows to keep", to_x: "To: x", to_y: "To: y", case: "Case or person column",
  fn: "How to combine", start_year: "First year", query: "Your SQL", code: "Your code", year_min: "First year", year_max: "Last year", scale_min: "Lowest possible answer",
  scale_max: "Highest possible answer", percent: "As percentages", max_columns: "Most new columns", row_totals: "Total per row", column_totals: "Total per column",
  scores: "Scores", start: "Start", stop: "Stop", outputs: "What to keep from the result", output: "What to look at", basket: "Basket or receipt column", item: "Item column",
  test_value: "Compare with this number", second: "Second measurement", on_failure: "If it goes wrong", else: "All other values", op: "Rule", reason: "Why",
  when: "When (formula)", rename: "New name", keep: "Keep", reversed: "Reversed question", descending: "Highest first", thousands: "Dots in big numbers", decimals: "Decimals",
  integer: "Whole numbers only", caption: "Text below it", licence: "Licence", observed: "Real data column", simulated: "Column in the simulation", changes: "What changes",
  step: "Step", item_1: "First question", item_2: "Second question",
};
export const STEP_NAMES = fieldOf("names");
// The settings a step cannot do without or that decide what it does: they come first.
export const MAIN = fieldOf("main");
// The choices of a setting in plain words, where the technical word says little; the word itself
// stays in the model and in the explanation.
export const CHOICES = fieldOf("choices");
export const INPUT_NAMES = { left: "First table", right: "Second table" };
const SIGNS = { "==": "is", "!=": "is not", "<": "less than", "<=": "at most", ">": "more than", ">=": "at least" };
// A value as a person reads it: no_change → No change, == → is.
export function human(v) {
  const t = SIGNS[v] ?? String(v ?? "").replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const typeOf = (p) => (Array.isArray(p?.type) ? p.type.find((t) => t !== "null") ?? p.type[0] : p?.type);
const COLUMN_KEY = /^(x|column|group_by|target|value|on|left_on|right_on|weight|key|values|rows|columns)$/;

// What a setting holds: "column" (one column of the input), "columns" (a list of them),
// "list" (a list of other things) or "" (anything else). The schema says so with "format":
// "column"; for the others the key and the description do.
export function holds(def, key, p = def?.params?.properties?.[key], inRow = false) {
  const t = typeOf(p), text = `${p?.description ?? ""} ${key}`;
  if (t === "array" && (typeOf(p.items) === "string" || !p.items)) {
    if (p.items?.enum) return "list";
    if (p.items?.format === "column") return "columns";
    if (/ages|cuts|ignore_words|missing_values|aliases|levels|stop_words|methods/.test(key)) return "list";
    if (/column|variable|predictor|indicator|item|attribute|group_by|covariate|feature|auxiliary/i.test(text)) return "columns";
    return (MAIN[def?.id] ?? []).includes(key) && !/step|output/.test(key) ? "columns" : "list";
  }
  if (t !== "string" || p.enum || p.format === "code" || p.format === "expression") return "";
  if (p.format === "column" || (COLUMN_KEY.test(key) && /column/i.test(text))) return "column";
  if (inRow || /^(female|male|name)$/.test(key)) return "";
  return /\b(the|a) (\w+ )?column\b/i.test(p.description ?? "") && !/new column|name of|added|into|expression|formula/i.test(text) ? "column" : "";
}

// The name of a setting. row: the settings inside one row of a list.
const IN_ROW = new Set(["value", "target", "weight", "to", "time"]);
export function nameOf(def, key, row = false) {
  if (!row) {
    const own = STEP_NAMES[def?.id]?.[key];
    if (own) return own;
  }
  const g = NAMES[key];
  if (g && !(row && IN_ROW.has(key)) && !(!row && g.endsWith(" column") && !holds(def, key))) return g;
  return human(key);
}

export const GROUPS = [["cols", "Columns"], ["calc", "How it is calculated"], ["miss", "Empty or wrong values"], ["name", "Names and text"], ["look", "Look and layout"], ["yes", "Extras, yes or no"], ["limit", "Limits and repeating"], ["list", "Lists and rules"]];
export function groupOf(f) {
  const k = f.key;
  if (/missing|invalid|empty_|incomplete|on_error/.test(k)) return "miss";
  if (/chart_size|colou?r|decimals|template|theme|width|layout|thousands|legend/.test(k)) return "look";
  if (/^(seed|tol|tolerance|workers|save_every|runs|folds|replications|limit)$|^max_|_max$|iter|batch|bootstrap|draws$|permutations/.test(k)) return "limit";
  if (f.holds === "column" || f.holds === "columns") return "cols";
  if (f.kind === "rows" || f.kind === "json" || f.code) return "list";
  if (f.kind === "bool") return "yes";
  if (/name|prefix|suffix|title|label|caption|subtitle|author|note|description|unit/.test(k)) return "name";
  return "calc";
}
export const isEmpty = (v) => v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
export const needed = (f) => !!f.required && f.kind !== "bool" && isEmpty(f.value) && isEmpty(f.default);

// {main: [field], groups: [{id, title, fields}]} for the fields of paramFields. With six or fewer
// extra settings they are one group. Every field is in it exactly once.
export function layout(def, fields) {
  const named = fields.map((f) => ({ ...f, optNames: f.optNames ?? CHOICES[def?.id]?.[f.key], name: f.key === "data" && f.kind === "data" ? "Dataset" : nameOf(def, f.key), holds: holds(def, f.key) || (f.kind === "columns" ? "list" : "") }));
  const seen = new Map(); // two settings with one name: the second by its own key
  for (const f of named) { if (seen.has(f.name)) f.name = human(f.key); seen.set(f.name, f); }
  const order = MAIN[def?.id] ?? [], at = (f) => (f.kind === "data" ? -1 : order.includes(f.key) ? order.indexOf(f.key) : f.required ? 50 : 99);
  let main = named.filter((f) => at(f) < 99).sort((a, b) => at(a) - at(b));
  if (!main.length) main = named.slice(0, 2);
  const rest = named.filter((f) => !main.includes(f));
  const groups = rest.length > 6 ? GROUPS.map(([id, title]) => ({ id, title, fields: rest.filter((f) => groupOf(f) === id) })).filter((g) => g.fields.length)
    : rest.length ? [{ id: "more", title: "More options", fields: rest }] : [];
  return { main, groups, total: fields.length, todo: named.filter(needed).map((f) => f.name) };
}

// ------------------------------------------------------------ the chart step: what do you want to show?
// Per goal the chart types that fit, with a plain name and when to use it. `spread` is the
// distribution step (viz.distribution); together they hold every chart type of the app.
export const GOALS = [
  { id: "time", title: "How something changes", text: "Over days, months or years", module: "viz.chart",
    types: [["line", "Line", "One line per chart. Good for most things that change over time."], ["lines", "Lines together", "Several lines in one chart, to compare them."], ["area", "Area", "A line with colour below it: shows how much."],
      ["step", "Steps", "For things that jump, such as a price or a stock."], ["band", "Line with range", "The value with the lowest and highest around it."], ["stacked_area", "Stacked areas", "Parts that make a total together, over time."]] },
  { id: "groups", title: "Compare groups", text: "Schools, regions, products", module: "viz.chart",
    types: [["column", "Bars", "The simplest way to compare."], ["bar", "Lying bars", "Handy when the names are long."], ["stacked_bar", "Stacked bars", "Several numbers on top of each other: also shows the total."], ["combo", "Bars and line", "Two different things in one chart, such as rain and temperature."],
      ["floating_bar", "From low to high", "A bar from the lowest to the highest value."], ["pyramid", "Two sides", "Two numbers back to back, such as men and women by age."], ["waterfall", "Up and down", "What was added and taken away, and the total."], ["radar", "Spider web", "Several numbers per group around a circle."], ["heatmap", "Colour table", "A table in which darker means more."]] },
  { id: "parts", title: "Parts of a whole", text: "What is it made of?", module: "viz.chart",
    types: [["pie", "Pie", "Works best with a few parts."], ["doughnut", "Doughnut", "A pie with a hole, with the total in it."], ["pictogram", "Little figures", "A crowd: a colour per number, such as a village of 100 people."], ["polar", "Rose", "Every slice is equally wide; a longer slice is more."]] },
  { id: "pair", title: "Two numbers together", text: "Do they go up together?", module: "viz.chart",
    types: [["scatter", "Dots", "One dot per row. Do the dots go up together? Then the two are related."], ["bubble", "Bubbles", "Dots with a third number as their size."]] },
  { id: "spread", title: "How values are spread", text: "Which values happen most?", module: "viz.distribution",
    types: [["histogram", "Bars", "How often does each value happen?"], ["box", "Box", "The middle half in a box, the rest beside it."], ["density", "Smooth line", "The bars as one flowing line."], ["qq", "Normal check", "Do the values follow the normal curve?"]] },
];
export const goalOf = (module, type) => GOALS.find((g) => g.module === module && g.types.some(([t]) => t === type)) ?? GOALS.find((g) => g.module === module);

// The settings a chart type uses, in the order to choose them, with a name that fits the type;
// the others stay reachable under "Other settings of this step".
export function chartSlots(type, { per = "" } = {}) {
  const g = goalOf("viz.chart", type)?.id, out = [];
  const x = g === "time" ? "Along the bottom" : g === "groups" ? "Compare" : g === "parts" ? "Divide into" : "Along the bottom (a number)";
  out.push({ key: "x", name: x, want: g === "time" ? "date" : g === "pair" ? "number" : "text" });
  if (g !== "pair") out.push({ key: "per", name: g === "time" ? "One point per" : g === "parts" ? "One part per" : "One bar per" });
  if (g !== "pair" && per) out.push({ key: "calc", name: "Calculate" });
  const one = ["pie", "doughnut", "polar", "waterfall", "bubble", "floating_bar"].includes(type);
  out.push({ key: "primary", name: type === "pyramid" ? "The two sides (pick two)" : g === "time" || g === "pair" ? `Up the side${one ? "" : " (pick one or more)"}` : `What to show${one ? "" : " (pick one or more)"}`, want: "number", one });
  if (type === "combo") out.push({ key: "bars", name: "Which of these are bars", want: "number" });
  if (type === "bubble") out.push({ key: "size", name: "Size of the dots", want: "number" });
  if (type === "band" || type === "floating_bar") out.push({ key: "low", name: "Range from", want: "number" }, { key: "high", name: "Range to", want: "number" });
  if (["pyramid", "pictogram", "column"].includes(type)) out.push({ key: "moment", name: "One picture per (such as a year)", want: "number" });
  if (type === "waterfall") out.push({ key: "total", name: "Total at the end" });
  return out;
}
export function chartGroups(type) {
  const small = SMALL.has(type ?? "line"), axes = [...(["line", "step", "area", "scatter", "lines", "band", "bubble"].includes(type ?? "line") ? ["axis_start"] : []), ...(["lines", "combo"].includes(type) ? ["y2"] : [])];
  return [
    { id: "size", title: "Size", keys: ["chart_size"] },
    { id: "text", title: "Title and names", keys: ["title", "names"] },
    { id: "colour", title: small ? "Colours" : "Colours and legend", keys: small ? ["colours"] : ["colours", "legend"] },
    ...(axes.length ? [{ id: "axes", title: "Axes", keys: axes }] : []),
    { id: "points", title: "Many points", keys: ["max_points"] },
  ];
}

// The columns to start a new chart with, so that it draws at once: a date, time or year along the
// bottom, else the first text; and the first number that is not that column or a year.
const TIMEY = rx("^(?:{time_col}|{date_col})s?$");
export function chartStart(columns) {
  const nums = columns.filter((c) => c.type === "number"), txt = columns.filter((c) => c.type === "text");
  const x = columns.find((c) => c.type === "date") ?? columns.find((c) => TIMEY.test(c.name)) ?? txt[0] ?? nums[0];
  if (!x) return null;
  const y = nums.find((c) => c !== x && !TIMEY.test(c.name) && !/(^|_)(id|code|lat|lon|latitude|longitude)$/i.test(c.name)) ?? nums.find((c) => c !== x);
  const text = x.type === "text" && !TIMEY.test(x.name);
  return { x: x.name, primary: y ? [y.name] : [], chart_size: "full", ...(text ? { type: "column", per: "value", calc: "sum" } : {}) };
}
