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
// Test data for the build recipes (SPEC-006), one or more cases per recipe:
// small tables with something planted in them, what a person would type to
// find the recipe (ambiguous: other recipes fit the data as well, so only the
// words decide), the answers that differ from the proposed ones (before:
// the pipeline that is already there), and a check that
// the built pipeline finds what was planted. Used by
// tests/recipe-cases.test.mjs (Node and CPython) and by
// test/browser/recipes_all.mjs (the page, with the assistant's tools).
import assert from "node:assert/strict";

// Deterministic numbers: a small linear congruential generator per case.
export const generator = (seed) => { let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); return { rnd, int: (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick: (a) => a[Math.floor(rnd() * a.length)], normal: () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()) }; };
const day = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const two = (x) => Math.round(x * 100) / 100;
const near = (a, b, eps = 1e-6, what = "") => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} is not ${b}`);
const table = (columns, rows) => ({ columns, rows });

// The pipeline that is already there (c.before): it reads the data and does one
// step; the recipe works on that step's result, "earlier.data".
export const pipelineBefore = (c, source, versionOf) => (!c.before ? [] : [
  { id: c.before.data, module: source, version: versionOf(source), title: "Read", params: { data: c.before.data } },
  { id: "earlier", module: c.before.module, version: versionOf(c.before.module), title: "Earlier", inputs: { data: `${c.before.data}.data` }, params: c.before.params }]);

const SALES = [["North", "2024", 10], ["North", "2025", 12], ["South", "2024", 5], ["South", "2025", 4], ["North", "2025", 3]];
const checkPivot = (t) => {
  assert.deepEqual(t.names, ["Region", "2024", "2025", "Total"]);
  assert.deepEqual(t.rows, [["North", 10, 15, 25], ["South", 5, 4, 9], ["Total", 15, 19, 34]]);
};

export const CASES = [
  {
    recipe: "quality_check", ask: ["check the quality of this file", "controleer de kwaliteit van dit bestand"],
    data: () => {
      const { int } = generator(3), rows = [];
      for (let i = 1; i <= 80; i++) rows.push([i, `Client ${i}`, `client${i}@example.org`, int(20, 60)]);
      rows[9][1] = null; rows[19][2] = "client20.example.org"; rows[29][3] = 900; rows[39][0] = 39; // four planted errors
      rows.push([...rows[0]]); // and a row that is there twice
      return { clients: table(["client_id", "name", "email", "age"], rows) };
    },
    roles: { "data.key": "client_id", "data.email": "email", "data.numbers": ["age"], "data.required": ["name", "email", "age"] },
    check: (get) => {
      const issues = get("checked.issues").rows.map((r) => `${r[2]}:${r[3]}`).sort();
      assert.deepEqual(issues, ["client_id:40", "client_id:81", "email:20", "name:10"]);
      assert.deepEqual(get("strange.outliers").col("value"), [900]);
      assert.equal(get("repeated.groups").n, 2);
    },
  },
  {
    recipe: "stack_files", ask: ["put these monthly files in one file", "maandbestanden samenvoegen"],
    data: () => ({
      january: table(["date", "shop", "sales"], [["2025-01-03", "A", 10], ["2025-01-09", "B", 20]]),
      february: table(["date", "shop", "sales"], [["2025-02-01", "A", 30]]),
      march: table(["date", "shop", "sales", "note"], [["2025-03-01", "A", 5, "late"], ["2025-03-02", "B", 6, null], ["2025-03-02", "B", 6, null]]),
    }),
    options: { unique: true },
    check: (get) => {
      assert.deepEqual(get("stacked.data").names, ["date", "shop", "sales", "note", "file"]);
      const per = Object.fromEntries(get("per_file.data").rows);
      assert.deepEqual(per, { january: 2, february: 1, march: 2 });
    },
  },
  {
    recipe: "match_names", ask: ["match names with different spelling", "namen koppelen met een andere schrijfwijze"],
    data: () => ({
      customers: table(["customer_name", "revenue"], [["Jansen B.V.", 10], ["De Vries Transport", 20], ["Bakkerij Smit", 30], ["Pietersen & Zn", 40], ["Quantum Labs", 50]]),
      register: table(["company_name", "city"], [["Janssen BV", "Utrecht"], ["de vries transport", "Breda"], ["Bakkerij Smits", "Zwolle"], ["Pietersen & Zn.", "Ede"], ["Molenaar", "Tiel"]]),
    }),
    check: (get) => {
      const t = get("matched.data"), city = Object.fromEntries(t.rows.map((r) => [r[0], r[t.names.indexOf("city")]]));
      assert.deepEqual(city, { "Jansen B.V.": "Utrecht", "De Vries Transport": "Breda", "Bakkerij Smit": "Zwolle", "Pietersen & Zn": "Ede", "Quantum Labs": null });
      assert.deepEqual(get("no_match.data").col("customer_name"), ["Quantum Labs"]);
    },
  },
  {
    recipe: "period_report", ask: ["revenue per month with a trend", "omzet per maand"],
    data: () => {
      const rows = [];
      // 100 per month in 2024 and 150 in 2025, in two rows a month; Dutch dates.
      for (let m = 0; m < 24; m++) for (const d of [5, 20]) rows.push([`${d}-${(m % 12) + 1}-${2024 + Math.floor(m / 12)}`, m < 12 ? 50 : 75, d === 5 ? "North" : "South"]);
      return { sales: table(["order_date", "revenue", "region"], rows) };
    },
    roles: { "data.group": undefined },
    check: (get) => {
      const t = get("year_change_m.data");
      assert.equal(t.n, 24);
      assert.deepEqual([t.col("period")[0], t.col("period")[23]], ["2024-01", "2025-12"]);
      assert.deepEqual([t.col("revenue")[0], t.col("revenue")[23]], [100, 150]);
      assert.equal(t.col("change_pct")[12], 50);
      assert.equal(t.col("change_year_pct")[11], null);
      assert.equal(t.col("change_year_pct")[12], 50);
    },
  },
  {
    recipe: "period_report", name: "period_report per group", ask: ["quarterly report over time"],
    data: () => ({ hours: table(["day", "hours", "department"], [["2025-01-10", 8, "Care"], ["2025-02-10", 4, "Care"], ["2025-02-11", 6, "Office"], ["2025-05-01", 9, "Care"], ["2025-05-02", 3, "Office"], [null, 99, "Care"]]) }),
    options: { to: "quarter", fn: "mean" },
    check: (get) => {
      assert.deepEqual(get("by_group.data").rows, [["2025Q1", 6, 6], ["2025Q2", 9, 3]]);
      assert.deepEqual(get("by_group.data").names, ["period", "Care", "Office"]);
    },
  },
  {
    recipe: "explain_difference", ask: ["explain the difference between budget and actual", "verschil tussen begroting en realisatie verklaren"],
    data: () => ({ costs: table(["department", "budget", "actual"], [["Sales", 100, 90], ["IT", 200, 260], ["HR", 50, 50], ["IT", 10, 20]]) }),
    check: (get) => {
      const t = get("why.contributions");
      assert.deepEqual(t.rows.map((r) => [r[0], r[3]]), [["IT", 70], ["Sales", -10], ["HR", 0]]);
      near(t.col("change").reduce((a, b) => a + b, 0), 60);
      assert.match(get("in_words.table").rows[0][0], /360.*420/);
    },
  },
  {
    recipe: "explain_difference", name: "explain_difference between years", ambiguous: true, ask: ["compare periods: why did it change"],
    data: () => ({ turnover: table(["year", "product", "sales"], [[2023, "A", 5], [2023, "B", 5], [2024, "A", 10], [2024, "B", 20], [2025, "A", 18], [2025, "B", 15]]) }),
    options: { from: 2024 },
    check: (get, run) => {
      assert.equal(run.answers.options.to, 2025);
      assert.deepEqual(get("why_periods.contributions").rows.map((r) => [r[0], r[3]]), [["A", 8], ["B", -5]]);
    },
  },
  {
    recipe: "region_map", ask: ["show it on a map", "op de kaart per gemeente"],
    data: () => ({ towns: table(["gemeente", "inwoners"], [["GM0344", 370], ["GM0363", 930], ["GM0363", 5], ["GM0599", 670], ["GM0518", 560], ["GM0772", 245], ["GM0014", 240]]) }),
    check: (get, run) => {
      assert.equal(run.answers.options.level, "municipality");
      const t = get("map.map"), i = t.rows.find((r) => r.includes("GM0363"));
      assert.ok(i.includes(935), "the two rows of Amsterdam are added up");
      assert.equal(get("map.classes").n, 5);
    },
  },
  {
    recipe: "region_map", name: "region_map of countries", ask: ["a map of countries"],
    data: () => ({ eu: table(["country", "rate"], [["NL", 3.5], ["DE", 3.1], ["FR", 7.3], ["ES", 11.9], ["BE", 5.6], ["IT", 7.7]]) }),
    options: { fn: "mean" },
    check: (get, run) => { assert.equal(run.answers.options.level, "country"); assert.equal(get("world_map.map").n, 6); },
  },
  {
    recipe: "region_map", name: "region_map of provinces", ask: ["kaart per provincie"],
    data: () => ({ prov: table(["provincie", "aantal"], [["Utrecht", 3], ["Groningen", 4], ["Fryslân", 5], ["Zeeland", 6]]) }),
    check: (get, run) => { assert.equal(run.answers.options.level, "province"); assert.equal(get("map.map").n, 4); },
  },
  {
    recipe: "reconcile", ask: ["reconcile the ledger with the bank statement", "grootboek en bankafschrift afstemmen"],
    data: () => {
      const ledger = [], bank = [];
      for (let i = 1; i <= 40; i++) { ledger.push([`F${1000 + i}`, 10 * i]); bank.push([` f${1000 + i}`, 10 * i]); }
      ledger[4][1] = 55; // 5 more in the ledger
      ledger.push(["F2000", 70]); bank.push(["F3000", 80]);
      bank[9] = ["F1010", 60]; bank.push(["F1010", 40]); // paid in two parts: the same
      return { ledger: table(["invoice", "amount"], ledger), bank: table(["reference", "amount"], bank) };
    },
    check: (get) => {
      const t = get("open_items.data"), at = (n) => t.names.indexOf(n);
      assert.deepEqual(t.rows.map((r) => [r[at("reference")], r[at("status")], r[at("difference")]]).sort(), [["F1005", "different amount", 5], ["F2000", "only in ledger", 70], ["F3000", "only in bank", -80]]);
      assert.equal(get("compared.data").n, 42);
    },
  },
  {
    recipe: "paid_twice", ask: ["find invoices paid twice", "dubbel betaalde facturen"],
    data: () => {
      const { int, pick } = generator(5), rows = [];
      for (let i = 1; i <= 120; i++) rows.push([`2025-${String(i).padStart(3, "0")}`, pick(["Acme", "Bolt", "Cor"]), 100 + i * 3 + int(0, 2), day("2025-01-01", i)]);
      rows.push(["2025010", rows[9][1], rows[9][2], day(rows[9][3], 60)]); // the same invoice, written differently
      rows.push(["X-77", rows[29][1], rows[29][2], day(rows[29][3], 4)]); // the same amount after 4 days
      rows.push(["X-78", rows[49][1], rows[49][2], day(rows[49][3], 40)]); // after 40 days: fine
      return { payments: table(["invoice_number", "supplier", "amount", "payment_date"], rows) };
    },
    check: (get) => {
      const t = get("screened.flagged");
      assert.deepEqual(t.col("invoice_number"), ["2025010", "X-77"]);
      assert.match(t.col("rule_reasons")[1], /4 days before/);
      assert.equal(get("together_sorted.data").n, 4);
    },
  },
  {
    recipe: "rfm", ask: ["which customers are at risk (rfm)", "klanten indelen in segmenten"],
    data: () => {
      const rows = [];
      // Five kinds of customers, ten of each: how long ago the last order was, how many, how much.
      const kinds = [["BEST", 3, 12, 200], ["NEW", 5, 1, 40], ["RISK", 200, 10, 150], ["LOST", 300, 1, 20], ["MID", 90, 4, 60]];
      for (const [k, ago, n, amount] of kinds) for (let c = 0; c < 10; c++) for (let i = 0; i < n; i++) rows.push([`${k}${c}`, day("2025-06-30", -(ago + c / 2 | 0) - i * 7), amount + c]);
      rows.push(["BEST0", "2025-06-30", 1]);
      return { orders: table(["customer", "order_date", "amount"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.today, "2025-06-30");
      const t = get("segments.data"), at = (n) => t.names.indexOf(n), seg = Object.fromEntries(t.rows.map((r) => [r[0], r[at("segment")]]));
      assert.equal(t.n, 50);
      const share = (k, s) => Object.entries(seg).filter(([c, x]) => c.startsWith(k) && x === s).length;
      assert.equal(share("BEST", "best"), 10); assert.equal(share("NEW", "new"), 10); assert.equal(share("RISK", "at risk"), 10); assert.equal(share("LOST", "lost"), 10);
      assert.equal(t.rows.find((r) => r[0] === "BEST0")[at("spent")], 2401);
    },
  },
  {
    recipe: "returning_customers", ask: ["how many customers come back", "hoeveel terugkerende klanten"],
    data: () => {
      const rows = [];
      // Ten start in November 2024: 5 back a month later, 2 after two months. Four in January 2025, 1 back.
      for (let c = 0; c < 10; c++) { rows.push([`A${c}`, "2024-11-04"]); rows.push([`A${c}`, "2024-11-20"]); if (c < 5) rows.push([`A${c}`, "2024-12-10"]); if (c < 2) rows.push([`A${c}`, "2025-01-10"]); }
      for (let c = 0; c < 4; c++) { rows.push([`B${c}`, "2025-01-31"]); if (c < 1) rows.push([`B${c}`, "2025-02-01"]); }
      return { visits: table(["customer_id", "date"], rows) };
    },
    check: (get) => {
      const t = get("cohorts.data");
      assert.deepEqual(t.names, ["started", "size", "0", "1", "2"]);
      assert.deepEqual(t.rows, [["2024-11", 10, 100, 50, 20], ["2025-01", 4, 100, 25, null]]);
      near(get("curve.data").col("back_pct")[1], 100 * 6 / 14, 1e-6, "average after a month");
    },
  },
  {
    recipe: "returning_customers", name: "returning_customers per quarter", ask: ["retention by cohort"],
    data: () => ({ visits: table(["client", "date"], [["a", "2024-12-31"], ["b", "2024-10-01"], ["a", "2025-01-01"], ["c", "2025-02-01"], ["c", "2025-09-01"]]) }),
    options: { period: "quarter" },
    check: (get) => assert.deepEqual(get("cohorts.data").rows, [["2024Q4", 2, 100, 50, null], ["2025Q1", 1, 100, null, 100]]),
  },
  {
    recipe: "abc_analysis", ask: ["which products make 80/20 of the revenue", "belangrijkste producten abc analyse"],
    data: () => ({ sales: table(["product", "revenue"], [["P1", 30], ["P1", 20], ["P2", 30], ["P3", 10], ["P4", 5], ["P5", 3], ["P6", 2]]) }),
    check: (get) => {
      const t = get("sorted.data");
      assert.deepEqual(t.col("product"), ["P1", "P2", "P3", "P4", "P5", "P6"]);
      assert.deepEqual(t.col("class"), ["A", "A", "B", "B", "C", "C"]);
      near(t.col("running_pct")[5], 100, 1e-9);
    },
  },
  {
    recipe: "overdue_invoices", ask: ["overdue invoices by age", "openstaande facturen per debiteur"],
    options: { today: "2025-12-31" },
    data: () => ({ invoices: table(["invoice", "customer", "due_date", "amount", "paid"], [["1", "Acme", "2025-12-31", 10, 0], ["2", "Acme", "2025-12-30", 20, null], ["3", "Acme", "2025-12-01", 40, 0], ["4", "Bolt", "2025-11-30", 80, 30], ["5", "Bolt", "2025-10-02", 160, 0], ["6", "Bolt", "2025-10-01", 320, 0], ["7", "Bolt", "2025-01-01", 640, 640]]) }),
    check: (get) => {
      const t = get("per_customer.data");
      assert.deepEqual(t.names, ["customer", "0 not due yet", "1-30 days", "31-60 days", "61-90 days", "91+ days", "Total"]);
      assert.deepEqual(t.rows.find((r) => r[0] === "Acme"), ["Acme", 10, 60, null, null, null, 70]);
      assert.deepEqual(t.rows.find((r) => r[0] === "Bolt"), ["Bolt", null, null, 50, 160, 320, 530]);
      assert.deepEqual(get("overdue_sorted.data").col("days_overdue"), [91, 90, 31, 30, 1]);
    },
  },
  {
    recipe: "compare_groups", ask: ["is the difference between groups significant", "groepen vergelijken"],
    data: () => {
      const g = generator(11), rows = [];
      for (let i = 0; i < 60; i++) rows.push([i % 2 ? "new" : "old", two(50 + (i % 2 ? 8 : 0) + 5 * g.normal())]);
      return { test: table(["variant", "score"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.groups, "two");
      const t = get("t_test.result"), p = t.rows.map((r) => r[t.names.indexOf("p")]);
      assert.ok(p.every((x) => x < 0.001), `the planted difference of 8 is found: ${JSON.stringify(t.rows)}`);
      assert.equal(get("described.table").n, 2);
    },
  },
  {
    recipe: "compare_groups", name: "compare_groups of three", ask: ["anova"],
    data: () => {
      const g = generator(12), rows = [];
      for (let i = 0; i < 90; i++) rows.push([["A", "B", "C"][i % 3], two(20 + (i % 3 === 2 ? 6 : 0) + 3 * g.normal())]);
      return { test: table(["treatment", "weight"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.groups, "more");
      const t = get("anova.posthoc"), at = (n) => t.names.indexOf(n), p = Object.fromEntries(t.rows.map((r) => [`${r[at("group_a")]}${r[at("group_b")]}`, r[at("p")]]));
      assert.ok(p.AB > 0.05 && p.AC < 0.001 && p.BC < 0.001, JSON.stringify(p));
    },
  },
  {
    recipe: "compare_groups", name: "compare_groups by rank", ask: ["compare groups"],
    data: () => ({ waits: table(["team", "waiting_time"], [["a", 1], ["a", 2], ["a", 3], ["b", 4], ["b", 5], ["b", 600], ["c", 7000], ["c", 8000], ["c", 9000]]) }),
    options: { test: "ranks" },
    check: (get) => { const t = get("kruskal.result"); near(Number(t.rows.flat().find((x) => typeof x === "number" && Math.abs(x - 7.2) < 0.01)), 7.2, 0.01, "Kruskal-Wallis H by hand"); },
  },
  {
    recipe: "what_drives", ask: ["what drives the price", "wat bepaalt de prijs, welke invloed heeft elke factor"],
    data: () => {
      const g = generator(21), rows = [];
      for (let i = 1; i <= 150; i++) { const m2 = g.int(50, 200), age = g.int(0, 60), town = g.pick(["Ede", "Tiel"]), noise = g.int(1, 9); rows.push([i, m2, age, town, noise, two(100 + 3 * m2 - 1 * age + (town === "Tiel" ? -40 : 0) + 4 * g.normal())]); }
      return { houses: table(["house_id", "floor_area", "age", "town", "door", "price"], rows) };
    },
    check: (get, run) => {
      assert.deepEqual(run.answers.roles["data.features"], ["floor_area", "age", "town", "door"], "the id is not a driver");
      const t = get("regression.coefficients"), b = Object.fromEntries(t.rows.map((r) => [r[0], r[1]]));
      near(b.floor_area, 3, 0.05); near(b.age, -1, 0.08); near(b[Object.keys(b).find((k) => /Tiel/.test(k))], -40, 3);
      assert.equal(get("forest.importance").col("feature")[0], "floor_area");
    },
  },
  {
    recipe: "what_drives", name: "what_drives yes or no", ask: ["what drives churn"],
    data: () => {
      const g = generator(22), rows = [];
      for (let i = 0; i < 300; i++) { const calls = g.int(0, 8), months = g.int(1, 60); rows.push([calls, months, g.rnd() < 1 / (1 + Math.exp(2 - 0.8 * calls + 0.03 * months)) ? "yes" : "no"]); }
      return { clients: table(["calls", "months", "churned"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.options.kind, "yesno"); assert.equal(run.answers.options.event, "yes");
      const t = get("logistic.coefficients"), b = Object.fromEntries(t.rows.map((r) => [r[0], r[1]]));
      near(b.calls, 0.8, 0.25); assert.ok(b.months < 0);
    },
  },
  {
    recipe: "find_segments", ask: ["find groups of customers that are alike", "soortgelijke klanten clusteren"],
    data: () => {
      const g = generator(31), rows = [];
      for (let i = 0; i < 90; i++) { const [a, b] = [[10, 100], [50, 500], [90, 100]][i % 3]; rows.push([`C${i}`, two(a + 3 * g.normal()), two(b + 30 * g.normal())]); }
      return { customers: table(["name", "visits", "spend"], rows) };
    },
    check: (get, run) => {
      assert.equal(run.answers.roles["data.label"], "name");
      assert.deepEqual(get("sizes.data").col("n"), [30, 30, 30]);
      const t = get("clusters.data"), c = t.col("group_number");
      assert.ok(c.every((x, i) => x === c[i % 3]), "every planted group is one cluster");
    },
  },
  {
    recipe: "forecast_series", ask: ["forecast the sales of the coming months", "prognose van de omzet"],
    data: () => {
      const rows = [];
      for (let m = 0; m < 48; m++) rows.push([`${2022 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-15`, 100 + 2 * m + (m % 12 === 11 ? 50 : 0)]);
      rows.push(["2026-01-02", 1]); // a month that has only begun
      return { sales: table(["date", "revenue"], rows) };
    },
    options: { horizon: 12 }, // the proposal leaves out the month that has only begun
    check: (get) => {
      const t = get("coming.data"), v = t.col("revenue");
      assert.deepEqual([t.n, t.col("clean_date")[0], t.col("clean_date")[11]], [12, "2026-01", "2026-12"]);
      near(v[0], 196, 6, "the trend goes on"); near(v[11], 100 + 2 * 59 + 50, 8, "and December peaks");
      near(get("on_line.data").col("year")[1], 2022 + 1 / 12, 1e-9);
      assert.ok(get("backtest.accuracy").n >= 3);
    },
  },
  {
    recipe: "forecast_series", name: "forecast_series of years", ask: ["time series forecast"],
    data: () => ({ people: table(["year", "population"], Array.from({ length: 20 }, (_, i) => [2005 + i, 1000 + 10 * i])) }),
    options: { to: "year", horizon: 3 },
    check: (get) => { const t = get("coming.data"); assert.deepEqual(t.col("clean_date"), ["2025", "2026", "2027"]); near(t.col("population")[2], 1220, 5); },
  },
  {
    recipe: "predict_outcome", ask: ["predict who will leave", "churn voorspellen"],
    data: () => {
      const g = generator(41), rows = [];
      for (let i = 1; i <= 240; i++) { const calls = g.int(0, 9), months = g.int(1, 60), plan = g.pick(["S", "M"]); rows.push([i, calls, months, plan, calls >= 5 && months < 40 ? "yes" : "no"]); }
      rows.push([241, 9, 3, "S", null], [242, 0, 50, "M", null]); // not known yet
      return { clients: table(["client_id", "calls", "months", "plan", "churned"], rows) };
    },
    check: (get) => {
      const t = get("predicted.data");
      assert.deepEqual(t.col("prediction"), ["yes", "no"]);
      const m = get("trained.metrics"), acc = m.rows.find((r) => r[0] === "test" && r[1] === "accuracy")[2];
      assert.ok(acc > 0.93, `accuracy on unseen rows ${acc}`);
      assert.equal(get("trained.predictions").n, 240);
    },
  },
  {
    recipe: "predict_outcome", name: "predict_outcome for new rows", ask: ["machine learning prediction"],
    data: () => {
      const rows = Array.from({ length: 100 }, (_, i) => [i % 25, (i * 7) % 11, 5 * (i % 25)]);
      return { sold: table(["floor_area", "door", "price"], rows), offered: table(["floor_area", "door"], [[4, 3], [20, 3]]) };
    },
    options: { algorithm: "linear" },
    check: (get) => { const p = get("predicted_new.data").col("prediction"); near(p[0], 20, 0.01); near(p[1], 100, 0.01); },
  },
  {
    recipe: "survey_report", ask: ["report the answers of a survey", "enquête rapporteren per vraag"],
    data: () => {
      const rows = [];
      // Women answer yes to q1 in 3 of 4, men in 1 of 4; women weigh 1, men 3.
      for (let i = 0; i < 80; i++) { const w = i % 2 === 0; rows.push([i + 1, w ? "woman" : "man", w ? 1 : 3, (i >> 1) % 4 < (w ? 3 : 1) ? "yes" : "no", i < 40 ? "yes" : "no"]); }
      return { survey: table(["respondent", "gender", "weight", "q1_satisfied", "q2_again"], rows) };
    },
    check: (get, run) => {
      assert.deepEqual(run.answers.roles["data.questions"], ["q1_satisfied", "q2_again"]);
      const t = get("percentages_w.table"), row = t.rows.find((r) => r[0] === "q1_satisfied");
      near(row[t.names.indexOf("yes")], 100 * (30 + 3 * 10) / 160, 1e-6, "weighted % yes");
      const g = get("by_group.data"), w = g.rows.find((r) => r[0] === "q1_satisfied" && r[1] === "woman");
      near(w[g.names.indexOf("yes")], 0.75, 1e-6);
    },
  },
  {
    recipe: "survey_report", name: "survey_report with averages", ambiguous: true, ask: ["survey with a likert scale"],
    data: () => ({ answers: table(["q1", "q2"], Array.from({ length: 40 }, (_, i) => [1 + (i % 5), 1 + (i % 2)])) }),
    options: { scale: true },
    check: (get) => assert.deepEqual(get("averages.data").rows, [["q1", 3], ["q2", 1.5]]),
  },
  {
    recipe: "bought_together", ask: ["which products are bought together", "welke producten worden samen gekocht"],
    data: () => {
      const g = generator(51), rows = [];
      for (let o = 1; o <= 200; o++) {
        const has = new Set([g.pick(["milk", "bread", "eggs", "tea"]), g.pick(["milk", "bread", "eggs", "tea"])]);
        if (o % 5 === 0) { has.add("pasta"); has.add("sauce"); } // always together
        for (const p of has) rows.push([o, p, g.int(1, 3)]);
      }
      return { lines: table(["order_id", "product", "quantity"], rows) };
    },
    check: (get) => {
      const t = get("pairs.rules");
      assert.deepEqual(t.rows.slice(0, 2).map((r) => r.slice(0, 2).sort()), [["pasta", "sauce"], ["pasta", "sauce"]]);
      assert.deepEqual(t.rows[0].slice(2), [40, 0.2, 1, 5]);
      assert.equal(get("strong.data").n, 1, "a pair is listed once");
    },
  },
  {
    recipe: "process_times", ask: ["where does the process wait", "doorlooptijd en bottleneck van een proces"],
    data: () => {
      const rows = [];
      for (let c = 1; c <= 30; c++) { // checking always takes 1 day, approval 10
        const d = c % 28;
        rows.push([`T${c}`, "received", day("2025-01-01", d)], [`T${c}`, "checked", day("2025-01-01", d + 1)], [`T${c}`, "approved", day("2025-01-01", d + 11)], [`T${c}`, "paid", day("2025-01-01", d + 13)]);
      }
      rows.reverse();
      return { tickets: table(["ticket", "status", "date"], rows) };
    },
    check: (get) => {
      const t = get("gaps.steps");
      assert.deepEqual(t.rows[0].slice(0, 5), ["checked", "approved", 30, 30, 300]);
      near(t.col("share_pct")[0], 1000 / 13);
      assert.deepEqual(get("gaps.paths").rows, [["received > checked > approved > paid", 30, 100, 13]]);
    },
  },
  // The first five (2026-12-21), with column names that are not plain words
  // where a rule or a formula reads them.
  {
    recipe: "payment_screening", ask: ["screen these payments for fraud", "fraude in betalingen"],
    data: () => {
      const orders = [], payments = [];
      for (let i = 1; i <= 60; i++) { orders.push([`O${i}`, 50 + (i % 9), "NL"]); payments.push([`P${i}`, `O${i}`, 50 + (i % 9), `card ${i}`, `C${i}`, "NL"]); }
      payments[9][2] = 900; // too much for its order, and unusual
      payments[19][5] = "US"; // a card from another country
      payments.push(["P61", "O5", 55, "card 5", "C5", "NL"], ["P62", "O99", 52, "card 99", "C99", "NL"]); // paid twice; no such order
      return { payments: table(["Payment id", "Order number", "Amount paid", "Card id", "Customer id", "Card country"], payments), orders: table(["Order number", "Order amount", "Delivery country"], orders) };
    },
    check: (get) => {
      const t = get("screened.flagged"), why = Object.fromEntries(t.rows.map((r) => [r[0], r[t.names.indexOf("rule_reasons")]]));
      assert.deepEqual(Object.keys(why).sort(), ["P10", "P20", "P61", "P62"]);
      assert.match(why.P10, /paid 900 for an order of 51; unusual amount 900/);
      assert.equal(why.P20, "card from US, delivery to NL");
      assert.equal(why.P61, "payment 2 for the same order");
      assert.match(why.P62, /order O99 not found/);
    },
  },
  {
    recipe: "join_report", ask: ["combine two files into a report", "twee bestanden koppelen tot een rapport"],
    data: () => ({
      sales: table(["Sale", "Product code", "Region", "Net revenue"], [[1, "A1", "North", 10], [2, "A2", "South", 5], [3, "B1", "North", 7], [4, "A1", "North", 3], [5, "Z9", "South", 1]]),
      products: table(["Product code", "Category"], [["A1", "Fruit"], ["A2", "Fruit"], ["B1", "Bread"]]),
    }),
    roles: { "main.key": "Product code", "main.group": "Region", "main.value": ["Net revenue"], "other.key": "Product code", "other.group": "Category" },
    check: (get) => {
      assert.equal(get("combined.data").n, 5, "the sale without a product stays");
      const t = get("totals.data"), total = Object.fromEntries(t.rows.map((r) => [`${r[0]} ${r[1]}`, [r[2], r[3]]]));
      assert.deepEqual(t.names, ["Region", "Category", "rows", "total_Net revenue"]);
      assert.deepEqual([total["North Fruit"], total["North Bread"], total["South Fruit"]], [[2, 13], [1, 7], [1, 5]]);
    },
  },
  {
    recipe: "dedupe", ask: ["remove duplicate customers", "klanten ontdubbelen"],
    data: () => ({ people: table(["name", "street", "postcode"], [["Jansen BV", "Dorpsstraat 1", "1234AB"], ["JANSEN bv", "Dorpsstraat 1", "1234AB"], ["Janssen BV", "Dorpstraat 1", "1234AB"],
      ["Pietersen", "Kerkweg 4", "5678CD"], ["de Vries", "Laan 7", "1234AB"], ["De Vries", "Laan 7", "1234AB"], ["Bakker", "Markt 2", "9999ZZ"]]) }),
    check: (get) => assert.deepEqual(get("deduped.data").col("name"), ["Jansen BV", "Pietersen", "de Vries", "Bakker"]),
  },
  {
    recipe: "renorm", ask: ["make a new norm table for a test", "hernormeren van een test"],
    data: () => {
      const rows = []; // women score 1 to 50, men 51 to 100, everyone four times
      for (let i = 0; i < 400; i++) rows.push([i + 1, i % 2 ? "m" : "f", (i % 2 ? 51 : 1) + ((i >> 1) % 50)]);
      return { sample: table(["person", "gender", "raw_score"], rows) };
    },
    check: (get) => {
      const g = get("norms.groups");
      assert.deepEqual(g.rows.map((r) => [r[0], r[1], r[3]]), [["f", 200, 25.5], ["m", 200, 75.5]]);
      const t = get("norms.norms"), at = (s, x) => t.rows.find((r) => r[0] === s && r[1] === x);
      assert.equal(t.n, 100);
      for (const [s, x] of [["f", 25], ["m", 75]]) { const r = at(s, x); near(r[t.names.indexOf("percentile")], 49, 1e-6); near(r[t.names.indexOf("T")], 49.749, 0.01); assert.equal(r[t.names.indexOf("stanine")], 5); }
    },
  },
  {
    // On the data itself; the person chooses the rows, the columns and the values.
    recipe: "pivot", ambiguous: true, ask: ["make a pivot table", "draaitabel maken"],
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
  {
    // On the result of a step that adds up, in a pipeline that is already there.
    recipe: "pivot", name: "pivot of a result", ambiguous: true, ask: ["draaitabel"],
    before: { module: "stats.aggregate", data: "sales", params: { group_by: ["Region", "Year"], aggregates: [{ fn: "sum", column: "Net revenue", name: "Net revenue" }] } },
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
  {
    // On a step that works row by row: the run keeps its columns and first rows only.
    recipe: "pivot", name: "pivot of a row step", ambiguous: true, ask: ["cross table"],
    before: { module: "data.select", data: "sales", params: { columns: [{ column: "Region" }, { column: "Year" }, { column: "Net revenue" }] } },
    data: () => ({ sales: table(["Region", "Year", "Net revenue"], SALES) }),
    roles: { "data.rows": ["Region"], "data.key": "Year", "data.values": ["Net revenue"] },
    check: (get) => checkPivot(get("pivot.data")),
  },
];
