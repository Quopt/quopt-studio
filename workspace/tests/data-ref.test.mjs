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
// node app/workspace/tests/data-ref.test.mjs
import assert from "node:assert/strict";
import { versionOf, compareRef, planEviction, dataStatus, isTrusted, hostOf, fmtBytes, HEADROOM_BYTES } from "../data-ref.js";
import { runnable, modelDatasets, refPath, refFingerprint, checkModel } from "../model-file.js";

// versions from HTTP headers
assert.equal(versionOf(new Map([["ETag", 'W/"abc"']])), 'etag:"abc"');
assert.equal(versionOf({ "last-modified": "Tue, 01 Dec 2026 10:00:00 GMT" }), "modified:Tue, 01 Dec 2026 10:00:00 GMT");
assert.equal(versionOf({}), "");

// compare: new, same, changed (fingerprint or size), host without a version
assert.equal(compareRef("a", {}, { fingerprint: "etag:1", bytes: 5 }).state, "new");
assert.equal(compareRef("a", { fingerprint: "etag:1", bytes: 5 }, { fingerprint: "etag:1", bytes: 5 }).state, "same");
const ch = compareRef("a", { fingerprint: "etag:1", bytes: 5 }, { fingerprint: "etag:2", bytes: 5 });
assert.equal(ch.state, "changed");
assert.match(ch.message, /new version is used/);
assert.equal(compareRef("a", { fingerprint: "etag:1", bytes: 5 }, { fingerprint: "etag:1", bytes: 6 }).state, "changed");
assert.equal(compareRef("a", { fingerprint: "etag:1", bytes: 5 }, { fingerprint: "", bytes: 5 }).state, "same", "a host that stops giving a version: only the size counts");

// eviction: LRU first, never pinned, never kept (in use), stops as soon as it fits
const MB = 2 ** 20;
const E = [
  { key: "old", bytes: 100 * MB, lastUsed: 1, stored: true },
  { key: "pinned", bytes: 500 * MB, lastUsed: 0, stored: true, pinned: true },
  { key: "inuse", bytes: 500 * MB, lastUsed: 0, stored: true },
  { key: "mid", bytes: 100 * MB, lastUsed: 2, stored: true },
  { key: "new", bytes: 100 * MB, lastUsed: 3, stored: true },
  { key: "gone", bytes: 900 * MB, lastUsed: 0, stored: false, evicted: true },
];
assert.deepEqual(planEviction(E, 10 * MB, 1000 * MB, new Set(["inuse"])), { evict: [], ok: true });
assert.deepEqual(planEviction(E, 150 * MB, HEADROOM_BYTES, new Set(["inuse"])), { evict: ["old", "mid"], ok: true });
assert.deepEqual(planEviction(E, 1000 * MB, HEADROOM_BYTES, new Set(["inuse"])), { evict: ["old", "mid", "new"], ok: false });

// status
assert.equal(dataStatus({ embedded: { columns: [], rows: [] } }), "embedded");
assert.equal(dataStatus({ source: "data/x.csv" }), "local");
assert.equal(dataStatus({ source: "data/x.csv" }, { missing: true }), "missing");
const r = { source: "https://h.org/x.parquet", fingerprint: "etag:1", bytes: 9 };
assert.equal(dataStatus(r), "remote");
assert.equal(dataStatus(r, { entry: { stored: true, fingerprint: "etag:1", bytes: 9 } }), "local");
assert.equal(dataStatus(r, { entry: { stored: true, fingerprint: "etag:0", bytes: 9 } }), "remote", "an old version in the cache does not count");
assert.equal(dataStatus(r, { entry: { stored: false, evicted: true } }), "evicted");

// trust
assert.equal(hostOf("https://Data.Example.org/a"), "data.example.org");
assert.ok(isTrusted("data/x.csv", []));
assert.ok(isTrusted("https://data.example.org/a", ["data.example.org"]));
assert.ok(!isTrusted("https://evil.example/a", ["data.example.org"]));
assert.equal(fmtBytes(270785178), "258 MB");

// model file: references become remote/ paths plus workflow.refs
assert.equal(refPath("grid", "https://h.org/d/data.parquet?x=1"), "remote/grid.parquet");
assert.equal(refPath("t", "https://h.org/api/table"), "remote/t");
const model = { qs_model: "1.0", id: "m", title: "M", version: 1,
  data: { grid: r, local: { source: "data/x.csv", bytes: 3, fingerprint: "sha256:aa" } },
  pipeline: { schema_version: "0.1", id: "p", steps: [{ id: "a", module: "io.parquet_source", version: "1.0.0", params: { data: "grid" } }, { id: "b", module: "io.csv_source", version: "1.0.1", params: { data: "local" } }] } };
assert.deepEqual(checkModel(model), []);
const wf = runnable(model.pipeline, model);
assert.deepEqual(wf.steps.map((s) => s.params.path), ["remote/grid.parquet", "data/x.csv"]);
assert.deepEqual(wf.refs, { "remote/grid.parquet": { url: r.source, fingerprint: refFingerprint(r) } });
assert.equal(refFingerprint(r), "remote:https://h.org/x.parquet#etag:1:9");
assert.ok(!("refs" in runnable({ steps: [model.pipeline.steps[1]] }, model)), "no refs for workspace files");
const ds = modelDatasets(model);
assert.deepEqual(ds.map((d) => [d.name, d.path, d.url ?? null]), [["grid", "remote/grid.parquet", r.source], ["local", "data/x.csv", null]]);
const bad = JSON.parse(JSON.stringify(model));
bad.data.grid.bytes = -1;
bad.data.local.fingerprint = 3;
assert.equal(checkModel(bad).length, 2);
console.log("data-ref: all tests passed");
