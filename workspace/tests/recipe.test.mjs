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
// node app/workspace/tests/recipe.test.mjs — build recipes (.qbuild, SPEC-006):
// every recipe in app/recipes parses; the data profile finds types, keys and
// links; the right recipes are proposed for payments and orders; a recipe run
// answers its questions and builds a pipeline; and, when python3 is there,
// every built pipeline runs in CPython with the real step modules and finds
// what was planted in the data.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as R from "../recipe.js";

const APP = new URL("../../", import.meta.url);
const ROOT = new URL("../", APP);
const index = JSON.parse(readFileSync(new URL("recipes/index.json", APP), "utf8"));
const recipes = index.recipes.map((f) => R.parseRecipe(readFileSync(new URL(`recipes/${f}`, APP), "utf8")));
const byId = (id) => recipes.find((r) => r.id === id);
const versions = {};
const moduleVersion = (id) => {
  if (versions[id]) return versions[id];
  const j = JSON.parse(readFileSync(new URL(`python/modules/${id.replace(/\./g, "_")}.json`, APP), "utf8"));
  return (versions[id] = j.version);
};

// ------------------------------------------------------------------ the files
assert.equal(recipes.length, 26, "the start recipe and 25 to choose from");
assert.equal(byId("start").kind, "start");
for (const r of recipes) {
  for (const s of r.steps) for (const p of s.pipeline ?? []) {
    assert.ok(existsSync(new URL(`python/modules/${p.module.replace(/\./g, "_")}.json`, APP)), `${r.id}: module ${p.module} exists`);
  }
  if (r.kind !== "start") assert.ok(r.steps.some((s) => s.type === "build"), `${r.id}: builds something`);
}
assert.throws(() => R.parseRecipe("{"), /not valid JSON/);
assert.throws(() => R.parseRecipe({ qs_build: "1.0", id: "x", version: 1, title: "x", goal: "x", group: "x", words: [], steps: [{ type: "ask", ask: "data", card: { in: "a", does: "b" } }] }), /card.out/);
assert.throws(() => R.parseRecipe({ qs_build: "1.0", id: "x", version: 1, title: "x", goal: "x", group: "x", words: [], steps: [{ type: "build", card: { in: "a", does: "b", out: "c" }, pipeline: [{ id: "a", module: "data.join" }] }] }), /title must be a text/);

// ------------------------------------------------------------------ synthetic data
// Deterministic: a small linear congruential generator.
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const countries = ["NL", "BE", "DE", "FR"];
const orders = [], payments = [], planted = new Set();
for (let i = 1; i <= 300; i++) {
  const o = `O${String(i).padStart(4, "0")}`, c = `C${String(1 + Math.floor(rnd() * 120)).padStart(3, "0")}`;
  const amt = Math.round((20 + rnd() * 80) * 100) / 100, ship = pick(countries);
  orders.push([o, c, amt, ship]);
  payments.push([`P${String(i).padStart(4, "0")}`, o, c, amt, `card_${c}`, ship]);
}
const pay = (row, why) => { payments.push(row); planted.add(row[0]); void why; };
pay(["P9001", "O0010", "C010", 400, "card_C010", orders[9][3]], "amount mismatch");
pay(["P9002", "O9999", "C011", 30, "card_C011", "NL"], "no order");
pay(["P9003", "O0020", orders[19][1], orders[19][2], `card_${orders[19][1]}`, orders[19][3]], "paid twice");
for (const [k, c] of ["C201", "C202", "C203"].entries()) pay([`P910${k}`, `O00${30 + k}`, c, orders[29 + k][2], "card_shared", orders[29 + k][3]], "shared card");
pay(["P9201", "O0040", orders[39][1], orders[39][2], `card_${orders[39][1]}`, orders[39][3] === "NL" ? "US" : "NL"], "foreign card");
// Several planted payments are a second payment of an order that was paid
// normally first (P0010, P0020, P0030...); only the later one is flagged.
const tables = {
  payments: { columns: ["payment_id", "order_id", "customer_id", "amount", "card_id", "card_country"], rows: payments },
  orders: { columns: ["order_id", "customer_id", "order_amount", "shipping_country"], rows: orders },
};

// ------------------------------------------------------------------ the profile
// All rows count (up to PROFILE_ROWS), so the planted order that does not
// exist shows in the overlap.
const profile = R.profileData(tables);
const P = (t, c) => profile.tables.find((x) => x.name === t).columns.find((x) => x.name === c);
assert.equal(P("payments", "amount").type, "number");
assert.equal(P("orders", "order_id").unique, true);
assert.equal(P("payments", "card_country").type, "text");
assert.ok(profile.links.some((l) => l.from.table === "payments" && l.from.column === "order_id" && l.to.table === "orders" && l.to.column === "order_id" && l.overlap > 0.99 && l.overlap < 1));
assert.ok(!profile.links.some((l) => l.to.column === "customer_id"), "customer_id is not unique in orders");
assert.equal(R.profileTable("x", { columns: ["d"], rows: [["2025-01-02"], ["2025-03-04"]] }).columns[0].type, "date");

// ------------------------------------------------------------------ matching and proposals
const m = R.matchRecipe(byId("payment_screening"), profile);
assert.ok(m.fits, `payment screening fits: ${JSON.stringify(m)}`);
assert.deepEqual(m.tables, { payments: "payments", orders: "orders" });
assert.equal(m.roles["payments.order"], "order_id");
assert.equal(m.roles["payments.amount"], "amount");
assert.equal(m.roles["orders.amount"], "order_amount");
assert.equal(m.roles["payments.card"], "card_id");
assert.equal(m.roles["payments.customer"], "customer_id");
assert.equal(m.roles["orders.country"], "shipping_country");
assert.equal(m.roles["payments.card_country"], "card_country");

const sug = R.suggest(recipes, profile, { text: "find fraud in these payments" });
assert.equal(sug.top[0].recipe.id, "payment_screening", "fraud screening first");
assert.ok(sug.top.length >= 2 && sug.top.length <= 3);
assert.ok(sug.top.every((x) => x.fits));
assert.match(sug.top[0].preview, /^100% of the order numbers/);
assert.ok(!sug.groups.some((g) => g.items.some((x) => x.recipe.kind === "start")), "the start recipe is not proposed");
const find = (s, id) => s.groups.flatMap((g) => g.items).find((x) => x.recipe.id === id);
assert.equal(find(sug, "pivot").fits, true, "a pivot table works on the data itself, not only on the result of a step");
assert.equal(R.suggest(recipes, R.profileData({ payments: tables.payments }), { text: "make a pivot table" }).top[0].recipe.id, "pivot");
// Column names the recipe does not know: it can still be chosen, the person fills
// in the columns; among the best only when the words ask for it.
const strange = R.profileData({ list: { columns: ["creditor", "pay_before", "euros"], rows: [["A", "2025-01-01", 5], ["B", "2025-02-01", 6], ["A", "2025-03-01", 7]] } });
const od = find(R.suggest(recipes, strange), "overdue_invoices");
assert.deepEqual([od.fits, od.open, od.match.tables], [false, true, { data: "list" }]);
assert.match(od.why, /no column found for/);
assert.ok(R.suggest(recipes, strange, { text: "overdue invoices" }).top.some((x) => x.recipe.id === "overdue_invoices"));
assert.ok(R.suggest(recipes, strange).top.every((x) => x.fits));
// No column of the type it needs: then it does not fit, and cannot be chosen.
const words1 = find(R.suggest(recipes, R.profileData({ list: { columns: ["a", "b"], rows: [["x", "y"], ["z", "w"]] } })), "overdue_invoices");
assert.deepEqual([words1.fits, words1.open], [false, false]);
assert.deepEqual(R.catalogue(recipes, "factuur").flatMap((g) => g.items.map((r) => r.id)), ["paid_twice", "overdue_invoices"], "another form of a word");
// One table: payment screening does not fit, and says why.
const one = R.profileData({ payments: tables.payments });
const s1 = R.suggest(recipes, one);
const ps = s1.groups.flatMap((g) => g.items).find((x) => x.recipe.id === "payment_screening");
assert.equal(ps.fits, false);
assert.match(ps.why, /needs 2 tables/);
assert.ok(s1.groups.flatMap((g) => g.items).find((x) => x.recipe.id === "dedupe").fits, "one table: dedupe fits");
assert.equal(s1.top.length, 3, "and there are three proposals");
assert.equal(R.findRecipes(recipes, "ontdubbelen van klanten")[0].recipe.id, "dedupe");
assert.equal(R.findRecipes(recipes, "make a pivot table with subtotals")[0].recipe.id, "pivot");
assert.equal(R.findRecipes(recipes, "hernormeren van een test")[0].recipe.id, "renorm");

// ------------------------------------------------------------------ a run
const ps0 = byId("payment_screening");
let run = R.startRun(ps0);
assert.equal(R.currentStep(ps0, run).ask, "data");
assert.throws(() => R.answer(ps0, run, { payments: "payments" }), /choose the data for orders/);
assert.throws(() => R.answer(ps0, run, { payments: "payments", orders: "payments" }), /different data/);
run = R.answer(ps0, run, m.tables);
assert.equal(R.currentStep(ps0, run).ask, "roles");
assert.throws(() => R.answer(ps0, run, { ...m.roles, "payments.amount": "" }), /choose a column for amount paid/);
run = R.answer(ps0, run, m.roles);
assert.throws(() => R.answer(ps0, run, { margin: 3 }), /at most 1/);
run = R.answer(ps0, run, { margin: "0.1", anomaly: "yes" });
assert.equal(run.answers.options.margin, 0.1);
assert.equal(run.answers.options.anomaly, true);
assert.equal(R.currentStep(ps0, run).ask, "rule");
assert.throws(() => R.answer(ps0, run, [{ name: "bad name!", when: "x" }]), /letters, digits/);
run = R.answer(ps0, run, [{ name: "big_foreign", when: "amount > 350 and card_country != shipping_country", reason: "{amount} paid abroad" }]);
const card = R.stepCard(ps0, R.currentStep(ps0, run), run, { profile });
assert.equal(card.in, "Your answers.");
const back = R.back(ps0, run);
assert.equal(R.currentStep(ps0, back).ask, "rule", "back to the last question, answers kept");
assert.equal(back.answers.rules.length, 1);
const runCard = R.stepCard(ps0, ps0.steps.at(-1), run, { profile });
assert.equal(runCard.out, "… flagged payments, the most suspicious first; a table of how often each rule fired.", "unknown rows show as …");
assert.equal(R.stepCard(ps0, ps0.steps.at(-1), run, { results: { "screened.flagged": { num_rows: 12 } } }).out.slice(0, 2), "12");
assert.equal(R.stepCard(ps0, ps0.steps[1], run).out, "Order number order_id links to order_id; amount paid amount, order amount order_amount.");

const sourceFor = () => ({ module: "io.csv_source", version: moduleVersion("io.csv_source"), params: {} });
const built = R.materialise(ps0, run.answers, { existing: ["payments"], sourceFor, versionOf: moduleVersion, profile });
const ids = built.steps.map((s) => s.id);
assert.deepEqual(ids, ["payments_2", "orders", "linked", "numbered", "per_card", "with_card", "unusual", "screened", "flagged_table", "rules_table"]);
const step = (id) => built.steps.find((s) => s.id === id);
assert.deepEqual(step("linked").inputs, { left: "payments_2.data", right: "orders.data" });
assert.deepEqual(step("linked").params.left_on, ["order_id"]);
assert.equal(step("unusual").params.threshold, 5, "a whole placeholder keeps its type");
assert.equal(step("unusual").inputs.data, "with_card.data");
const rules = step("screened").params.rules;
assert.deepEqual(rules.map((x) => x.name), ["amount_mismatch", "no_order", "paid_twice", "shared_card", "foreign_card", "unusual_amount", "big_foreign"]);
assert.equal(rules[0].when, "amount > order_amount * (1 + 0.1)");
assert.equal(rules[0].reason, "paid {amount} for an order of {order_amount}");
assert.equal(rules[4].when, "card_country != shipping_country");
assert.equal(step("payments_2").params.data, "payments");
assert.equal(step("screened").version, "1.0.0");
run = R.answer(ps0, run, built);
assert.equal(R.currentStep(ps0, run).type, "run");
assert.deepEqual(R.record(ps0, run).steps, ids);
assert.deepEqual(built.ruleColumns.slice(-4), ["payment_number", "customers_on_card", "anomaly_score", "anomaly"]);
assert.ok(R.ruleColumns(ps0, run.answers, { sourceFor, versionOf: moduleVersion, profile }).includes("shipping_country"));
// Without card and countries those rules and steps are left out.
const lean = { ...run.answers, roles: Object.fromEntries(Object.entries(run.answers.roles).filter(([k]) => !/card|customer|country/.test(k))), options: { ...run.answers.options, anomaly: false }, rules: [] };
const b2 = R.materialise(ps0, lean, { sourceFor, versionOf: moduleVersion, profile });
assert.deepEqual(b2.steps.map((s) => s.id), ["payments", "orders", "linked", "numbered", "screened", "flagged_table", "rules_table"]);
assert.equal(b2.steps.find((s) => s.id === "screened").inputs.data, "numbered.data");
assert.deepEqual(b2.steps.find((s) => s.id === "screened").params.rules.map((x) => x.name), ["amount_mismatch", "no_order", "paid_twice"]);

// A join that renames: the order amount is called "amount" in both tables.
const t2 = { payments: tables.payments, orders: { columns: ["order_id", "customer_id", "amount", "shipping_country"], rows: orders } };
const p2 = R.profileData(t2);
const m2 = R.matchRecipe(ps0, p2);
assert.equal(m2.roles["orders.amount"], "amount");
const b3 = R.materialise(ps0, { ...run.answers, roles: m2.roles }, { sourceFor, versionOf: moduleVersion, profile: p2 });
assert.equal(b3.steps.find((s) => s.id === "screened").params.rules[0].when, "amount > amount_order * (1 + 0.1)");

// The start recipe: any number of tables, then a pick.
const st = byId("start");
let sr = R.startRun(st);
assert.throws(() => R.answer(st, sr, { tables: [] }), /at least one/);
sr = R.answer(st, sr, { tables: ["payments", "orders"] });
assert.deepEqual(sr.answers.tables, { payments: "payments", orders: "orders" });
sr = R.answer(st, sr, { recipe: "payment_screening" });
assert.equal(sr.done, true);
assert.equal(sr.next, "payment_screening");

// $each and {item}; a fragment on a step result.
const pv = byId("pivot");
const pvAns = { tables: { data: "step:sales.data" }, roles: { "data.rows": ["region", "product"], "data.key": "year", "data.values": ["revenue", "units"] }, options: { ...R.optionDefaults(pv), subtotals: true, export: true }, rules: [] };
const pb = R.materialise(pv, pvAns, { existing: ["sales", "pivot"], sourceFor, versionOf: moduleVersion });
assert.deepEqual(pb.steps.map((s) => s.id), ["pivot_2", "pivot_table", "export_pivot"], "no source step for a step result; ids stay unique");
assert.deepEqual(pb.steps[0].inputs, { data: "sales.data" });
assert.deepEqual(pb.steps[0].params.measures, [{ values: "revenue", fn: "sum", name: "revenue" }, { values: "units", fn: "sum", name: "units" }]);
assert.equal(pb.steps[1].inputs.data, "pivot_2.data");
assert.equal(R.matchRecipe(pv, R.profileData({ "step:sales.data": { columns: ["region", "year", "revenue"], rows: [["N", 2024, 1]] } })).fits, true, "the result of a step fits too; the person picks the columns");

// Conditions.
const ans = { tables: { a: "x" }, roles: { "a.b": "c", "a.m": [] }, options: { y: true, n: false, ch: "none", k: "bar" }, rules: [] };
assert.ok(R.holds("has:a and has:a.b and opt:y and !opt:n and !opt:ch and opt:k=bar and !rules and !has:a.m", ans));
assert.throws(() => R.holds("bogus:x", ans), /unknown condition/);

// ------------------------------------------------------------------ values, dates and files with the same columns
assert.deepEqual(["2025-03-31", "2025-03-31T10:00", "31-3-2025", "31/03/2025", "31-2-2025", "2025-13-01", "x", 5].map(R.isoDate), ["2025-03-31", "2025-03-31", "2025-03-31", "2025-03-31", null, null, null, null]);
const vp = R.profileData({ t: { columns: ["Left early", "Order date", "Score", "Year", "id"], rows: [["yes", "1-2-2025", 3, 2023, 7], ["no", "28-2-2025", 10, 2024, 8], ["no", "3-1-2025", 9, 2025, 9]] } });
const C = (n) => vp.tables[0].columns.find((c) => c.name === n);
assert.equal(C("Order date").type, "date"); assert.equal(C("Order date").latest, "2025-02-28");
assert.ok(R.fitsType("date", C("Year")) && !R.fitsType("date", C("Score")), "a column of years can be the date");
const card3 = { in: "a", does: "b", out: "c" };
const vr = R.parseRecipe({ qs_build: "1.0", id: "vr", version: 1, title: "x", goal: "x", group: "x", words: [],
  tables: [{ role: "t", title: "T", columns: [{ role: "left", title: "Left", hints: ["left"] }, { role: "date", title: "Date", type: "date", hints: ["date"] }, { role: "few", title: "Few", type: "number", distinct: [2, 3], fallback: true }, { role: "x", title: "X", many: true, model_input: true, last: true, default_all: true }] }],
  options: [{ id: "event", title: "Event", type: "value", of: "t.left", pick: "positive" }, { id: "until", title: "Until", type: "date", of: "t.date", pick: "latest" }, { id: "on", title: "On", type: "date" },
    { id: "kind", title: "Kind", type: "choice", default: "many", choices: [{ value: "two" }, { value: "many" }], guess: { of: "t.left", rules: [{ max_distinct: 2, value: "two" }] } }],
  steps: [{ type: "ask", ask: "options", options: ["event", "until", "on", "kind"], card: card3 },
    { type: "build", card: card3, pipeline: [{ id: "a", module: "data.compute", title: "A", inputs: { data: "@t", extra: "@none?" }, params: { name: "z", expr: "{expr:t.left} == \"{opt:event}\"", all: "{columns:t}" } }] }] });
const vm = R.matchRecipe(vr, vp);
assert.deepEqual(vm.roles, { "t.left": "Left early", "t.date": "Order date", "t.few": "Score", "t.x": ["Year"] }, "the id is not a model input; the last role gets what is left");
let vrun = R.startRun(vr, { tables: vm.tables, roles: vm.roles });
vrun = R.fillDefaults(vr, vrun, vp, "2030-01-01");
assert.deepEqual(vrun.answers.options, { event: "yes", until: "2025-02-28", on: "2030-01-01", kind: "two" });
assert.deepEqual(R.valueChoices(vr, vr.options[0], vrun.answers, vp), ["no", "yes"]);
assert.throws(() => R.answer(vr, vrun, { event: "maybe" }, { profile: vp }), /not a value of Left early; choose one of no, yes/);
assert.throws(() => R.answer(vr, vrun, { until: "soon" }, { profile: vp }), /give a date/);
const vb = R.materialise(vr, R.answer(vr, vrun, { event: "no", until: "1-2-2025", kind: "many" }, { profile: vp }).answers, { sourceFor, versionOf: () => "1.0.0", profile: vp });
assert.deepEqual(vb.steps.at(-1).inputs, { data: "t.data" }, "an optional input that is not there is left out");
assert.equal(vb.steps.at(-1).params.expr, "`Left early` == \"no\"", "a name with a space goes in backticks");
assert.deepEqual(vb.steps.at(-1).params.all, ["Left early", "Order date", "Score", "Year", "id"]);
assert.equal(R.fillDefaults(vr, R.back(vr, R.answer(vr, vrun, { kind: "many" }, { profile: vp })), vp).answers.options.kind, "many", "an answer stays, the guess does not come back");
assert.throws(() => R.parseRecipe({ ...vr, options: [{ id: "event", title: "E", type: "value", of: "t.nope" }] }), /of must name a column role/);
const jan = { columns: ["a", "b", "c"], rows: [[1, 2, 3]] };
assert.ok(R.matchRecipe(byId("stack_files"), R.profileData({ jan, feb: jan })).fits);
const other = R.profileData({ jan, x: { columns: ["p", "q"], rows: [[1, 2]] } });
assert.match(R.whyNot(byId("stack_files"), R.matchRecipe(byId("stack_files"), other), other), /same columns/);

// AI jobs by assistant size.
// S since 2026-12-24 (Gemma 4 E4B); its fallback model counts as XS (ws.js).
assert.ok(R.canAI("map_columns", "S") && R.canAI("pick_recipe", "S") && !R.canAI("rule", "S"));
assert.ok(!R.canAI("map_columns", "XS") && !R.canAI("pick_recipe", "XS"));
assert.equal(R.canAI("map_columns", "M"), true);
assert.equal(R.canAI("rule", "S"), false);
assert.equal(R.canAI("rule", "M"), true);
assert.deepEqual(R.unknownNames("amount > 5 and foo == 'x y'", ["amount"]), ["foo"]);

// ------------------------------------------------------------------ run them in CPython
const py = spawnSync("python3", ["-c", "import numpy"], { encoding: "utf8" });
if (py.status !== 0) {
  console.log("recipe.test: python3 with numpy not found; built pipelines not run");
} else {
  const dir = new URL("test/out/recipes/", ROOT);
  mkdirSync(dir, { recursive: true });
  const csv = (t) => [t.columns.join(","), ...t.rows.map((r) => r.join(","))].join("\n") + "\n";
  const files = {};
  const write = (name, t) => { writeFileSync(new URL(`${name}.csv`, dir), csv(t)); files[name] = `test/out/recipes/${name}.csv`; };
  const runSteps = (name, steps) => {
    const wf = { schema_version: "0.1", id: name, title: name, steps: steps.map((s) => (s.module === "io.csv_source" ? { ...s, params: { path: files[s.params.data] } } : s)) };
    const f = new URL(`${name}.json`, dir);
    writeFileSync(f, JSON.stringify(wf, null, 1));
    const out = spawnSync("python3", [fileURLToPath(new URL("python/tools/run_workflow.py", ROOT)), fileURLToPath(f), "--json"], { encoding: "utf8", maxBuffer: 1 << 28 });
    assert.equal(out.status, 0, `${name}: ${out.stderr}${out.stdout.slice(0, 2000)}`);
    return JSON.parse(out.stdout);
  };
  const rowsOf = (res, key) => { const t = res.tables[key] ?? res.previews[key]; assert.ok(t, `no ${key} in ${Object.keys(res.tables)}`); return { names: t.schema.map((x) => x.name), rows: t.rows, n: t.num_rows }; };

  // Payment screening finds exactly what was planted.
  write("payments", tables.payments); write("orders", tables.orders);
  const res = runSteps("payment_screening", built.steps);
  const fl = rowsOf(res, "screened.flagged");
  const at = fl.names.indexOf("payment_id");
  const found = new Set(fl.rows.map((r) => r[at]));
  assert.deepEqual([...found].sort(), [...planted].sort(), `flagged: ${[...found].sort()}`);
  const reasons = fl.rows.find((r) => r[at] === "P9001")[fl.names.indexOf("rule_reasons")];
  assert.match(reasons, /paid 400 for an order of /);
  assert.match(fl.rows.find((r) => r[at] === "P9101")[fl.names.indexOf("rule_reasons")], /card used by 3 customers/);

  // Dedupe: similar spellings within a postcode.
  const people = { columns: ["name", "street", "postcode"], rows: [
    ["Jansen BV", "Dorpsstraat 1", "1234AB"], ["JANSEN bv", "Dorpsstraat 1", "1234AB"], ["Janssen BV", "Dorpstraat 1", "1234AB"],
    ["Pietersen", "Kerkweg 4", "5678CD"], ["de Vries", "Laan 7", "1234AB"], ["De Vries", "Laan 7", "1234AB"], ["Bakker", "Markt 2", "9999ZZ"]] };
  write("people", people);
  const dd = byId("dedupe"), pp = R.profileData({ people });
  const dm = R.matchRecipe(dd, pp);
  assert.deepEqual(dm.roles["data.match"], ["name", "street"]);
  assert.deepEqual(dm.roles["data.block"], ["postcode"]);
  assert.match(R.preview(dd, dm, pp), /^2 of the first 7 rows repeat an earlier row/);
  const db = R.materialise(dd, { tables: dm.tables, roles: dm.roles, options: R.optionDefaults(dd), rules: [] }, { sourceFor, versionOf: moduleVersion, profile: pp });
  assert.deepEqual(db.steps.find((s) => s.id === "deduped").params.block_on, ["postcode"]);
  const dres = runSteps("dedupe", db.steps);
  assert.deepEqual(rowsOf(dres, "deduped.data").rows.map((r) => r[0]), ["Jansen BV", "Pietersen", "de Vries", "Bakker"]);

  // Join and report: sales with products, totals per category and a chart.
  const products = { columns: ["product_code", "category"], rows: [["A1", "Fruit"], ["A2", "Fruit"], ["B1", "Bread"]] };
  const sales = { columns: ["sale_id", "product_code", "region", "revenue"], rows: [[1, "A1", "North", 10], [2, "A2", "South", 5], [3, "B1", "North", 7], [4, "A1", "North", 3], [5, "Z9", "South", 1]] };
  write("products", products); write("sales", sales);
  const jr = byId("join_report"), jp = R.profileData({ sales, products });
  const jm = R.matchRecipe(jr, jp);
  assert.ok(jm.fits, JSON.stringify(jm));
  assert.deepEqual(jm.tables, { main: "sales", other: "products" });
  assert.equal(jm.roles["main.key"], "product_code");
  assert.equal(jm.roles["other.group"], "category");
  const jroles = { ...jm.roles, "main.value": ["revenue"] };
  delete jroles["main.group"];
  jroles["main.group"] = "region";
  const jb = R.materialise(jr, { tables: jm.tables, roles: jroles, options: { ...R.optionDefaults(jr), export: true }, rules: [] }, { sourceFor, versionOf: moduleVersion, profile: jp });
  assert.deepEqual(jb.steps.find((s) => s.id === "totals").params.group_by, ["region", "category"]);
  assert.deepEqual(jb.steps.find((s) => s.id === "totals_chart").params.primary, ["total_revenue"]);
  const jres = runSteps("join_report", jb.steps);
  const tot = rowsOf(jres, "totals.data");
  assert.deepEqual(tot.names, ["region", "category", "rows", "total_revenue"]);
  assert.equal(rowsOf(jres, "combined.data").n, 5, "a left join keeps the sale without a product");

  // Renorm: a norm table per sex.
  const normRows = [];
  for (let i = 0; i < 400; i++) normRows.push([i + 1, i % 2 ? "m" : "f", Math.round(20 + 10 * (rnd() + rnd() + rnd() - 1.5))]);
  write("sample", { columns: ["person", "gender", "raw_score"], rows: normRows });
  const rn = byId("renorm"), rp = R.profileData({ sample: { columns: ["person", "gender", "raw_score"], rows: normRows } });
  const rm = R.matchRecipe(rn, rp);
  assert.equal(rm.roles["data.score"], "raw_score");
  assert.deepEqual(rm.roles["data.groups"], ["gender"]);
  const rb = R.materialise(rn, { tables: rm.tables, roles: rm.roles, options: R.optionDefaults(rn), rules: [] }, { sourceFor, versionOf: moduleVersion, profile: rp });
  assert.deepEqual(rb.steps.map((s) => s.id), ["sample", "norms", "norms_table", "groups_table", "export_norms"]);
  const rres = runSteps("renorm", rb.steps);
  assert.ok(rowsOf(rres, "norms.norms").names.includes("stanine"));

  // Pivot on an existing step.
  const pres = runSteps("pivot", [{ id: "sales", module: "io.csv_source", version: moduleVersion("io.csv_source"), params: { data: "sales" } },
    ...R.materialise(pv, { tables: { data: "step:sales.data" }, roles: { "data.rows": ["region"], "data.key": "product_code", "data.values": ["revenue"] }, options: R.optionDefaults(pv), rules: [] }, { existing: ["sales"], sourceFor, versionOf: moduleVersion }).steps]);
  const pt = rowsOf(pres, "pivot.data");
  assert.deepEqual(pt.names, ["region", "A1", "A2", "B1", "Z9", "Total"]);
  assert.deepEqual(pt.rows.at(-1).slice(0, 1), ["Total"]);
}

// The assistant's columns: a text column is a date only when its values look like one.
{
  const r = R.parseRecipe(readFileSync(new URL("../../recipes/forecast_series.qbuild", import.meta.url), "utf8"));
  const one = (values) => { const p = R.profileData({ t: { columns: ["when", "revenue"], rows: values.map((v, i) => [v, 10 + i]) } }), run = { answers: { tables: { data: "t" }, roles: {} } }; return R.applyMapping(r, run, p, { roles: { "data.date": "when" } }).roles["data.date"]; };
  assert.equal(one(["tea", "bread", "milk"]), undefined);
  assert.equal(one(["Jan", "Feb", "Mar"]), "when");
  assert.equal(one(["week 01", "week 02", "week 03"]), "when");
}
// The last complete period: a month that has only begun is left out, a full one is not.
{
  const days = (from, n, step = 1) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * step * 86400000).toISOString().slice(0, 10));
  assert.equal(R.lastComplete([...days("2025-01-01", 365), "2026-01-01", "2026-01-02"], "month"), "2025-12-31");
  assert.equal(R.lastComplete(days("2025-01-01", 365), "month"), "2025-12-31");
  assert.equal(R.lastComplete(days("2025-01-01", 59), "month"), "2025-02-28", "too few periods to judge");
  assert.equal(R.lastComplete(["2025-01-15", "2025-02-15", "2025-03-15", "2025-04-15"], "month"), "2025-04-15", "one date a month");
  assert.equal(R.lastComplete(days("2022-01-01", 1200), "year"), "2024-12-31", "April is no whole year");
  assert.equal(R.lastComplete(days("2025-01-06", 38), "week"), "2025-02-09");
}
// One column down the side and across the top: the pivot table of 2026-12-25 whose run failed.
{
  const p = R.profileData({ sales: { columns: ["region", "year", "revenue"], rows: [["N", 2024, 1], ["S", 2024, 2], ["N", 2025, 3], ["S", 2025, 4]] } });
  const run = (roles) => ({ answers: { tables: { data: "sales" }, roles } }), out = { roles: { "data.rows": ["region"], "data.key": "region", "data.values": ["revenue"] } };
  assert.deepEqual(R.applyMapping(byId("pivot"), run({}), p, out).roles, { "data.rows": ["region"], "data.values": ["revenue"] }, "the person chooses the other");
  assert.equal(R.applyMapping(byId("pivot"), run({ "data.key": "year" }), p, out).roles["data.key"], "year");
  const at = R.answer(byId("pivot"), R.startRun(byId("pivot"), {}), { data: "sales" });
  assert.throws(() => R.answer(byId("pivot"), at, out.roles), /A column for each value of: choose another column; region is already used for “Rows”/);
  assert.ok(R.answer(byId("pivot"), at, { ...out.roles, "data.key": "year" }));
}
// A month's name without a year is no date: the recipe is not proposed for it (regression night, 2026-12-25).
{
  const table = (values) => R.profileData({ weather: { columns: ["month", "station", "rain"], rows: values.map((v, i) => [v, i % 2 ? "A" : "B", i * 1.5]) } });
  const fit = (values) => R.matchRecipe(byId("period_report"), table(values));
  assert.equal(fit(["January", "January", "July", "July"]).fits, false, "names of months only");
  assert.deepEqual(fit(["January", "January", "July", "July"]).missing, ["data.date"]);
  assert.equal(fit(["January 2025", "February 2025", "March 2025"]).roles["data.date"], "month");
  assert.equal(fit(["2025MM01", "2025MM02", "2025MM03"]).roles["data.date"], "month");
}
console.log("recipe.test: ok");
