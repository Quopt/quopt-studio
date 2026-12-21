# Copyright (C) 2026 Quopt IT Services B.V.
# SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
#
# This file is part of Quopt Studio. It is dual licensed. You may use it
# under the terms of:
#   - the GNU Affero General Public License, version 3, as published by the
#     Free Software Foundation (see the LICENSE file), or
#   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
#
# This program is distributed in the hope that it will be useful, but WITHOUT
# ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
# FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
#
"""Fingerprints (ADR-0007): one function for every cache key.

    fingerprint(value)  = "sha256:" + sha256(canonical_json(value))
    dataset fingerprint = the content hash recorded when the dataset was made
    step fingerprint    = fingerprint({module, version, params with defaults,
                                       fingerprints of the inputs in order})
    workflow fingerprint= fingerprint({core version, step fingerprints in order})

`app/compute/fingerprint.js` implements exactly the same rules in JavaScript,
so the worker pool (main thread) and Python agree; a shared set of test
vectors checks that (python/tests/test_step5_parallel.py writes them,
app/compute/tests/fingerprint.test.mjs reads them).

Canonical JSON: keys sorted, no whitespace, strings escaped as JavaScript's
JSON.stringify does, numbers written as JavaScript writes them (shortest
round-trip form; integral values without ".0"; exponent from 1e21 and below
1e-6, as "1e+21" / "1e-7"). So 1 and 1.0 hash the same, as they must when a
parameter has passed through JavaScript. NaN and infinity are refused.
Key order follows code points; for keys outside the Basic Multilingual Plane
JavaScript would sort differently (not used in Quopt Studio).
"""
import hashlib
import json
import posixpath
from decimal import Decimal

from . import CORE_VERSION


def _js_number(x):
    if isinstance(x, bool):
        raise TypeError("bool is not a number")
    if isinstance(x, int):
        if abs(x) < 10**21:
            return str(x)
        x = float(x)
    if x != x or x in (float("inf"), float("-inf")):
        raise ValueError("NaN and infinity have no canonical JSON form")
    if x == 0:
        return "0"
    if x.is_integer() and abs(x) < 1e21:
        return str(int(x))
    sign = "-" if x < 0 else ""
    t = Decimal(repr(abs(x))).as_tuple()
    digits = "".join(map(str, t.digits)).rstrip("0") or "0"
    # value = 0.d1d2...dk * 10^n  (ECMAScript Number::toString)
    n = len(t.digits) + t.exponent
    k = len(digits)
    if k <= n <= 21:
        s = digits + "0" * (n - k)
    elif 0 < n <= 21:
        s = digits[:n] + "." + digits[n:]
    elif -6 < n <= 0:
        s = "0." + "0" * (-n) + digits
    else:
        e = n - 1
        es = ("+" if e >= 0 else "-") + str(abs(e))
        s = (digits if k == 1 else digits[0] + "." + digits[1:]) + "e" + es
    return sign + s


def canonical_json(value):
    """Deterministic JSON text, identical to app/compute/fingerprint.js."""
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, (int, float)):
        return _js_number(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, (list, tuple)):
        return "[" + ",".join(canonical_json(v) for v in value) + "]"
    if isinstance(value, dict):
        for k in value:
            if not isinstance(k, str):
                raise TypeError(f"object keys must be strings, got {k!r}")
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical_json(value[k])
                              for k in sorted(value)) + "}"
    if hasattr(value, "tolist"):  # NumPy scalars and arrays
        return canonical_json(value.tolist())
    raise TypeError(f"cannot fingerprint a {type(value).__name__}")


def fingerprint(value):
    return "sha256:" + hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def step_fingerprint(module_id, version, params, input_fingerprints):
    return fingerprint({"module": module_id, "version": version, "params": params,
                        "inputs": list(input_fingerprints)})


def workflow_fingerprint(step_fingerprints):
    return fingerprint({"core": CORE_VERSION, "steps": list(step_fingerprints)})


# ---------------------------------------------------------------- datasets
def dataset_candidates(path):
    """Where the content fingerprint of a data file is recorded, in order:
    1. <dir>/meta.json with files[<name>].sha256  (Parquet, csv_to_parquet.py)
    2. <path without extension>.meta.json          (CSV, prepare_*.py): the
       fingerprint of that whole metadata file
    Returns [(meta_path, rule)]."""
    d, name = posixpath.split(path)
    stem = name.rsplit(".", 1)[0]
    return [(posixpath.join(d, "meta.json"), "files"), (posixpath.join(d, stem + ".meta.json"), "whole")]


def dataset_fingerprint_from_meta(path, meta, rule):
    """None if this metadata file does not describe `path`."""
    name = posixpath.basename(path)
    if rule == "files":
        sha = ((meta or {}).get("files") or {}).get(name, {}).get("sha256")
        return f"sha256:{sha}" if sha else None
    return fingerprint(meta)


def unversioned_fingerprint(path, size):
    """Last resort for a file without metadata: path and size only. Weak (an
    edit that keeps the size goes unnoticed), so metadata should exist."""
    return f"unversioned:{path}:{int(size)}"


def workflow_step_fingerprints(workflow, registry, dataset_fp):
    """Per step id its fingerprint. dataset_fp(path) -> fingerprint of a data
    file. Source steps take the dataset of params["path"] as their input;
    a path listed in workflow["refs"] takes the fingerprint recorded there."""
    fps = {}
    refs = workflow.get("refs") or {}
    for step in workflow["steps"]:
        mod = registry.get(step["module"], step["version"])
        params = mod.params_with_defaults(step.get("params"))
        if mod.kind == "source":
            # A source with a file: the file's fingerprint. A source whose data
            # sits in its params (io.embedded_source, 7b): the params say it all.
            # A referenced dataset (SPEC-004 §2b, ADR-0022): the page checked its
            # version and passes the fingerprint along in workflow["refs"].
            if "path" not in params:
                inputs = []
            elif params["path"] in refs:
                inputs = [refs[params["path"]]["fingerprint"]]
            else:
                inputs = [dataset_fp(params["path"])]
        else:
            inputs = [fps[ref.split(".")[0]] + "#" + ref.split(".", 1)[1]
                      for _, ref in sorted(step.get("inputs", {}).items())]
        fps[step["id"]] = step_fingerprint(mod.id, mod.version, params, inputs)
    return fps


def dataset_resolver(read_json, file_size):
    """Build dataset_fp(path) for pipeline.Context from two file functions:
    read_json(path) -> dict, or None if the file does not exist;
    file_size(path) -> bytes. The same rules as datasetFingerprint() in
    app/compute/fingerprint.js. Results are remembered per resolver."""
    memo = {}

    def dataset_fp(path):
        if path not in memo:
            fp = None
            for meta_path, rule in dataset_candidates(path):
                meta = read_json(meta_path)
                if meta is not None:
                    fp = dataset_fingerprint_from_meta(path, meta, rule)
                    if fp:
                        break
            memo[path] = fp or unversioned_fingerprint(path, file_size(path))
        return memo[path]

    return dataset_fp
