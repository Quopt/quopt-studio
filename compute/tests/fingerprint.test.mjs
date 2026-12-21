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
// fingerprint.js must give exactly the fingerprints Python gives
// (python/qstudio/fingerprint.py): canonical JSON, workflows, scenario sets.
// The vectors are written by python/tests/test_step5_parallel.py.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { canonicalJson, fingerprint, workflowFingerprints, withDefaults, datasetFingerprint } from "../fingerprint.js";
import { expandScenarioSet, rng } from "../scenario-set.js";

const V = JSON.parse(fs.readFileSync(new URL("./fingerprint_vectors.json", import.meta.url), "utf8"));

test("canonical JSON and fingerprints equal Python's", async () => {
  for (const { value, json, fingerprint: fp } of V.canonical) {
    assert.equal(canonicalJson(value), json, `canonical JSON of ${JSON.stringify(value)}`);
    assert.equal(await fingerprint(value), fp);
  }
});

test("NaN and Infinity are refused", () => {
  assert.throws(() => canonicalJson(NaN));
  assert.throws(() => canonicalJson({ a: Infinity }));
});

test("workflow fingerprints equal Python's", async () => {
  for (const [name, w] of Object.entries(V.workflows)) {
    const got = await workflowFingerprints(w.workflow, V.registry, V.core, async (p) => `sha256:${p}`);
    assert.deepEqual(got.steps, w.steps, name);
    assert.equal(got.workflow, w.fingerprint, name);
  }
});

test("scenario set expansion equals Python's, bit for bit", async () => {
  const dir = new URL("../../../workflows/scenario-sets/", import.meta.url);
  for (const [name, want] of Object.entries(V.sets)) {
    const set = JSON.parse(fs.readFileSync(new URL(name, dir), "utf8"));
    const tasks = expandScenarioSet(set);
    assert.equal(tasks.length, want.n, name);
    assert.equal(await fingerprint(tasks.map((t) => [t.id, t.label, t.workflow])), want.fingerprint, name);
  }
});

test("seeded generator equals Python's", () => {
  const u = rng(42);
  assert.deepEqual([u(), u(), u()], V.rng42);
});

test("defaults are filled in from the schema", () => {
  const schema = { properties: { a: { default: [1] }, b: { default: 2 }, c: {} } };
  const out = withDefaults({ b: 5 }, schema);
  assert.deepEqual(out, { a: [1], b: 5 });
  out.a.push(9);
  assert.deepEqual(schema.properties.a.default, [1]);
});

test("dataset fingerprint: meta.json, then <name>.meta.json, then size", async () => {
  const files = {
    "data/parquet/x/meta.json": { files: { "data.parquet": { sha256: "ab" } } },
    "data/derived/y/y.meta.json": { rows: 3 },
  };
  const io = { readJson: async (p) => files[p] ?? null, fileSize: async () => 1234 };
  assert.equal(await datasetFingerprint("data/parquet/x/data.parquet", io), "sha256:ab");
  assert.equal(await datasetFingerprint("data/derived/y/y.csv", io), await fingerprint({ rows: 3 }));
  assert.equal(await datasetFingerprint("z.csv", io), "unversioned:z.csv:1234");
});
