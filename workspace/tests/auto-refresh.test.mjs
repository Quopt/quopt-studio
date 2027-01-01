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
// The clock of a model that refreshes itself, and what a dashboard shows (ADR-0050).
import assert from "node:assert/strict";
import * as A from "../auto-refresh.js";
import { calcRefusal, checkStory, dashText, isTile, setView, startDashboard, viewOf } from "../story.js";
import { isOld } from "../source-version.js";

assert.deepEqual([5, 1, 1440, 0, 1441, 2.5, "5", null].map(A.minutesOf), [5, 1, 1440, 0, 0, 0, 0, 0]);
assert.deepEqual(["15", 15, "", "never", 0, false].map(A.asMinutes), [15, 15, 0, 0, 0, 0]);
for (const v of ["0.5", -1, 1441, "often"]) assert.throws(() => A.asMinutes(v), /1 to 1440/);

const base = { minutes: 5, now: 1e9, last: 1e9 - 60000, shown: true, mayStart: true, page: true }, st = (o) => A.refreshState({ ...base, ...o });
assert.deepEqual(st({}), { state: "waiting", due: 1e9 + 240000, wait: 240000 });
assert.equal(st({ minutes: 0 }).state, "off");
assert.equal(st({ off: true }).state, "off");
assert.equal(st({ running: true, last: 0 }).state, "running");
assert.equal(st({ paused: true, last: 0 }).state, "paused");
assert.equal(st({ mayStart: false, last: 0 }).state, "first", "never on its own for a model that may not start without a click");
assert.equal(st({ last: 0 }).held, null);
for (const [o, why] of [[{ hidden: true }, /not in view/], [{ page: false }, /another page/], [{ editing: true }, /using/], [{ touched: 1e9 - 5000 }, /using/]]) assert.match(st({ last: 0, ...o }).held, why);
assert.equal(A.countdown(61000), "1:01"); assert.equal(A.countdown(3723000), "1:02:03");
assert.match(A.refreshLine(5, st({}), { at: 1e9 }).text, /^Updated \d\d:\d\d · refreshes every 5 minutes · next in 4:00$/);
assert.ok(A.refreshLine(1, st({}), { at: 1e9, failed: { at: 1e9, why: "down." } }).warn);
assert.match(A.refreshLine(1, st({}), { at: 1e9, stale: [{ name: "Prices" }] }).text, /not renewed: Prices/);

// A copy counts as old just before the next refresh, and after six hours without one.
assert.ok(isOld({ storedAt: 0 }, 5 * 60000, A.maxAge(5)) && !isOld({ storedAt: 0 }, 5 * 60000, A.maxAge(0)));

// A live model may calculate when it opens only when it refreshes and every host is allowed.
const live = () => ({ id: "m", title: "M", data: { q: { source: "https://example.org/q.csv" } }, pipeline: { steps: [{ id: "r", module: "io.csv_source", params: { data: "q" } }, { id: "s", module: "data.sql", inputs: { data: "r.data" }, params: { query: "SELECT 1" } }, { id: "c", module: "viz.chart", inputs: { data: "s.data" }, params: { x: "a" } }] } });
const m = live();
assert.ok(calcRefusal(m, () => true));
assert.throws(() => setView(m, { calculate: true }), /cannot calculate/);
setView(m, { calculate: true, refresh: 10, dashboard: true });
assert.deepEqual(m.notebook.view, { calculate: true, refresh: 10, dashboard: true });
assert.equal(calcRefusal(m, () => true), null);
assert.match(calcRefusal(m, () => false), /not allowed in this browser/);
assert.ok(calcRefusal(m), "not on another website");
m.pipeline.steps[0].params.path = "https://elsewhere.org/x.csv"; assert.ok(calcRefusal(m, () => true), "an address in a step is refused"); delete m.pipeline.steps[0].params.path;
m.pipeline.steps.push({ id: "p", module: "code.python", params: { script: "1" } }); assert.ok(calcRefusal(m, () => true), "Python is refused"); m.pipeline.steps.pop();
setView(m, { refresh: 0 }); assert.deepEqual(viewOf(m), { open: false, calculate: false, refresh: 0, dashboard: true, ask: false, hide: [] });
assert.equal(startDashboard(m), 1); assert.equal(startDashboard(m), 0); assert.deepEqual(m.notebook.story, [{ type: "chart", step: "c" }]);
assert.throws(() => startDashboard({ pipeline: { steps: [] } }), /chart step first/);
m.notebook.view = { refresh: "5", dashboard: 1 }; assert.equal(checkStory(m).filter((e) => /refresh|dashboard/.test(e)).length, 2);

assert.equal(dashText("# Title\n\nWords only."), "");
assert.equal(dashText("## Now\n\n**{{s.x}}** people\n\nA long story."), "## Now\n\n**{{s.x}}** people");
assert.ok(isTile("## Now\n\n**{{s.x | row = last | decimals 1}}** people") && !isTile(`{{s.x}} ${"word ".repeat(60)}`) && !isTile("Words"));
console.log("auto-refresh: the clock, its line, live models and the texts of a dashboard ok");
