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
// Fingerprints (ADR-0007) in JavaScript: the same rules as
// python/qstudio/fingerprint.py, so the worker pool on the main thread and
// the Python pipeline agree on every cache key. tests/fingerprint.test.mjs
// checks both against the shared vectors in tests/fingerprint_vectors.json.
//
//   fingerprint(value)   = "sha256:" + sha256(canonicalJson(value))
//   step fingerprint     = fingerprint({module, version, params with defaults, inputs})
//   workflow fingerprint = fingerprint({core, steps: [step fingerprints]})
//
// Canonical JSON: keys sorted, no whitespace, JSON.stringify's own string and
// number forms (shortest round trip, 1.0 is 1). NaN and Infinity are refused.

export function canonicalJson(value) {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      if (!Number.isFinite(value)) throw new Error("NaN and Infinity have no canonical JSON form");
      return JSON.stringify(value); // -0 becomes "0", as in Python
    case "string":
      return JSON.stringify(value);
    case "object":
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
      return `{${Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
        .join(",")}}`;
    default:
      throw new Error(`cannot fingerprint a ${typeof value}`);
  }
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export async function fingerprint(value) {
  return `sha256:${await sha256Hex(canonicalJson(value))}`;
}

export const stepFingerprint = (module, version, params, inputs) => fingerprint({ module, version, params, inputs });

export const workflowFingerprint = (core, steps) => fingerprint({ core, steps });

// Top-level defaults from a module's params schema (qstudio/schema.py with_defaults).
export function withDefaults(params, schema) {
  const out = { ...(params ?? {}) };
  for (const [name, prop] of Object.entries(schema?.properties ?? {})) {
    if (!(name in out) && "default" in prop) out[name] = structuredClone(prop.default);
  }
  return out;
}

// Where a data file's content fingerprint is recorded (fingerprint.py dataset_candidates).
export function datasetCandidates(path) {
  const i = path.lastIndexOf("/");
  const dir = i >= 0 ? path.slice(0, i) : "";
  const name = path.slice(i + 1);
  const stem = name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : name;
  const join = (f) => (dir ? `${dir}/${f}` : f);
  return [
    { meta: join("meta.json"), rule: "files", name },
    { meta: join(`${stem}.meta.json`), rule: "whole", name },
  ];
}

// datasetFingerprint(path, {readJson, fileSize}): readJson(path) -> object or
// null when missing; fileSize(path) -> bytes. Same order of rules as Python.
export async function datasetFingerprint(path, { readJson, fileSize }) {
  for (const c of datasetCandidates(path)) {
    const meta = await readJson(c.meta);
    if (meta == null) continue;
    if (c.rule === "files") {
      const sha = meta?.files?.[c.name]?.sha256;
      if (sha) return `sha256:${sha}`;
    } else {
      return fingerprint(meta);
    }
  }
  return `unversioned:${path}:${Math.trunc(await fileSize(path))}`;
}

// Per step id its fingerprint, and the workflow fingerprint.
// registry: the module definitions (ComputeWorker info.registry).
export async function workflowFingerprints(workflow, registry, core, datasetFp) {
  const defs = new Map(registry.map((d) => [`${d.id}@${d.version}`, d]));
  const fps = {};
  for (const step of workflow.steps) {
    const def = defs.get(`${step.module}@${step.version}`);
    if (!def) throw new Error(`unknown module ${step.module} ${step.version}`);
    const params = withDefaults(step.params, def.params);
    let inputs;
    if (def.kind === "source") {
      // Data in the params (io.embedded_source, 7b) needs no file fingerprint.
      // A referenced dataset (ADR-0022): its fingerprint travels in workflow.refs.
      const ref = params.path !== undefined ? workflow.refs?.[params.path] : undefined;
      inputs = params.path === undefined ? [] : ref ? [ref.fingerprint] : [await datasetFp(params.path)];
    } else {
      inputs = Object.keys(step.inputs ?? {}).sort().map((k) => {
        const ref = step.inputs[k];
        const dot = ref.indexOf(".");
        return `${fps[ref.slice(0, dot)]}#${ref.slice(dot + 1)}`;
      });
    }
    fps[step.id] = await stepFingerprint(def.id, def.version, params, inputs);
  }
  return { steps: fps, workflow: await workflowFingerprint(core, workflow.steps.map((s) => fps[s.id])) };
}

// A dataset fingerprint resolver over HTTP, for the browser: metadata files
// are fetched from the same server; results are kept for the page's life
// (datasets are immutable, ADR-0009; a re-converted file gets a new meta.json
// and is seen after a reload).
export function httpDatasetResolver(baseURL) {
  const memo = new Map();
  const readJson = async (p) => {
    const r = await fetch(new URL(p, baseURL), { cache: "no-cache" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${p}`);
    return r.json();
  };
  const fileSize = async (p) => {
    const r = await fetch(new URL(p, baseURL), { method: "HEAD", cache: "no-cache" });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${p}`);
    return Number(r.headers.get("Content-Length"));
  };
  return (path) => {
    if (!memo.has(path)) {
      const p = datasetFingerprint(path, { readJson, fileSize });
      memo.set(path, p);
      p.catch(() => memo.delete(path));
    }
    return memo.get(path);
  };
}
