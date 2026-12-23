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
"""Workflow validation and execution (SPEC-002, ADR-0004, ADR-0005).

Execution model, COBOL style:
- Steps run in the order of the workflow.
- A `source` step produces a *stream* of batches. It is not read yet.
- A `transform` step on a stream extends the stream (per batch: batch in,
  batch out). On a table it runs at once.
- A `streaming` step (accumulator) on a stream is registered on that
  stream's source. All accumulators registered on one source share **one
  pass** over the data: every batch goes through the transforms and into
  every accumulator, then each accumulator's `finalize` produces its
  outputs as small tables.
- A pass runs when a later step needs an accumulator's result, or at the end.
- A stream that nothing consumes gets a preview (first rows, row count).

Nothing ever holds the whole source in memory (ADR-0003). Step 4 adds
`io.parquet_source`, whose batches come from DuckDB (ADR-0002).

Step 5 adds the kind `simulation` (`simulate(params, ctx)` returns small
tables at once, e.g. `sim.world3`; since 7c it may also read small tables as
inputs, `simulate(params, ctx, inputs={name: Batch})`). The kind `combine`
(7g, `data.join`) reads its inputs whole the same way and returns tables:
`combine(params, ctx, inputs={name: Batch})`. Fingerprints are in the run report
(SPEC-002 §5, ADR-0007) when the context can fingerprint datasets. Running
several workflows in parallel and the cache live in the worker pool
(app/compute/worker-pool.js): one workflow is one task.
"""
import random
import time

from .table import Batch

PREVIEW_ROWS = 20
TABLE_ROWS_OUT = 1000
SIM_INPUT_ROWS = 1_000_000


class WorkflowError(Exception):
    def __init__(self, errors):
        self.errors = list(errors) if isinstance(errors, (list, tuple)) else [str(errors)]
        super().__init__("; ".join(self.errors))


class StepError(Exception):
    def __init__(self, step, message):
        self.step_id = step["id"]
        super().__init__(f"step '{step['id']}' ({step['module']}): {message}")


# ---------------------------------------------------------------- validation
def validate(workflow, registry):
    """Static checks of SPEC-002 §3 (1-4). Returns a list of errors."""
    errors = []
    if not isinstance(workflow, dict):
        return ["workflow must be a JSON object"]
    # 1.0 since the model file format 1.0 (ROADMAP A29); 0.1 is the same format.
    if workflow.get("schema_version") not in ("1.0", "0.1"):
        errors.append(f"schema_version must be \"1.0\", got {workflow.get('schema_version')!r}")
    steps = workflow.get("steps")
    if not isinstance(steps, list) or not steps:
        return errors + ["workflow needs a non-empty list 'steps'"]
    allowed_top = {"_copyright", "schema_version", "id", "title", "description", "steps", "refs"}
    for k in set(workflow) - allowed_top:
        errors.append(f"unknown top-level field '{k}'")
    # refs (SPEC-002 §11, ADR-0022): data files that are not on this server.
    # The page fills it in from a model's data references; the Worker reads
    # them from the local cache or through serve.py's remote route.
    refs = workflow.get("refs", {})
    if not isinstance(refs, dict):
        errors.append("'refs' must be an object of path -> {url, fingerprint}")
    else:
        for path, r in refs.items():
            if not (isinstance(path, str) and path.startswith("remote/") and ".." not in path.split("/")):
                errors.append(f"refs: path {path!r} must start with 'remote/'")
            # upload: a file the person added from their computer, kept in the browser (A9c)
            if not (isinstance(r, dict) and isinstance(r.get("url"), str) and r["url"].startswith(("https://", "upload:"))
                    and isinstance(r.get("fingerprint"), str) and r["fingerprint"]):
                errors.append(f"refs '{path}': needs an https:// or upload: url and a fingerprint")
    outputs = {}  # "step.output" -> type
    for i, step in enumerate(steps):
        where = f"steps[{i}]"
        if not isinstance(step, dict):
            errors.append(f"{where}: must be an object")
            continue
        sid = step.get("id")
        if not isinstance(sid, str) or not sid or "." in sid:
            errors.append(f"{where}: 'id' must be a non-empty string without dots")
            continue
        where = f"step '{sid}'"
        if any(k.startswith(f"{sid}.") for k in outputs):
            errors.append(f"{where}: id is used twice")
        for k in set(step) - {"id", "module", "version", "inputs", "params", "title", "show", "group"}:
            errors.append(f"{where}: unknown field '{k}'")
        # SPEC-002 §12: steps with the same group are shown as one collapsible
        # block (World3's sectors and solver). Display only; not in the fingerprint.
        if "group" in step and not (isinstance(step["group"], str) and step["group"]):
            errors.append(f"{where}: 'group' must be a non-empty string")
        # SPEC-002 §10: runbook setting; changes what is shown, not what is computed.
        if "show" in step:
            sh = step["show"]
            if not isinstance(sh, dict) or sh.get("what", "off") not in ("off", "input", "output") \
                    or not (isinstance(sh.get("rows", 5), int) and 1 <= sh.get("rows", 5) <= 1000) \
                    or not (sh.get("sample", "first") == "first" or (isinstance(sh.get("sample"), dict) and isinstance(sh["sample"].get("random"), int))) \
                    or set(sh) - {"what", "rows", "sample"}:
                errors.append(f"{where}: 'show' must be {{what: off|input|output, rows: 1-1000, sample: first|{{random: seed}}}}")
        mod_id, ver = step.get("module"), step.get("version")
        mod = registry.get(mod_id, ver) if isinstance(mod_id, str) and isinstance(ver, str) else None
        if mod is None:
            known = registry.versions(mod_id) if isinstance(mod_id, str) else []
            hint = f" (available versions: {known})" if known else f" (known modules: {sorted({m for m, _ in registry.modules})})"
            errors.append(f"{where}: module {mod_id!r} version {ver!r} does not exist{hint}")
            continue
        inputs = step.get("inputs", {})
        if not isinstance(inputs, dict):
            errors.append(f"{where}: 'inputs' must be an object")
            inputs = {}
        for name in set(mod.inputs) - set(inputs):
            if not mod.inputs[name].get("optional"):  # SPEC-001: "optional": true may stay unconnected
                errors.append(f"{where}: input '{name}' is not connected")
        for name, ref in inputs.items():
            if name not in mod.inputs:
                errors.append(f"{where}: module has no input '{name}' (inputs: {sorted(mod.inputs)})")
            elif not isinstance(ref, str) or ref not in outputs:
                errors.append(f"{where}: input '{name}' refers to {ref!r}, which is not an output of an earlier step")
            elif outputs[ref] != mod.inputs[name]["type"]:
                errors.append(f"{where}: input '{name}' needs a {mod.inputs[name]['type']}, {ref!r} is a {outputs[ref]}")
        params = step.get("params", {})
        errors.extend(f"{where}: {e}" for e in mod.check_params(params))
        for out in mod.outputs.values():
            outputs[f"{sid}.{out['name']}"] = out["type"]
    return errors


# ---------------------------------------------------------------- execution
class Context:
    """What a module may use from the outside world. Modules get no network or
    file access of their own (SPEC-001 §5); a source asks the context."""

    def __init__(self, open_file, on_progress=None, local_path=None, dataset_fp=None):
        self._open_file = open_file
        self._local_path = local_path
        self._on_progress = on_progress or (lambda info: None)
        self.dataset_fp = dataset_fp  # path -> fingerprint (step 5), or None
        self.step_id = None
        self.notes = {}
        self.follow = None  # id of the code step to follow line by line (steptrace.py), and what came of it
        self.trace = None

    def open_file(self, path):
        """A file object with read(n) and, if known, `size`; read front to back."""
        return self._open_file(path)

    def local_path(self, path):
        """A path DuckDB can open with random access (step 4). In CPython the
        file itself; in the Worker a file in the Pyodide file system whose
        reads become HTTP Range requests (worker_io.py, remote-file.js)."""
        if self._local_path is None:
            raise ValueError("this context cannot give random access to files")
        return self._local_path(path)

    def report(self, **info):
        self._on_progress({"step": self.step_id, **info})

    def note(self, **info):
        """Facts about how a step ran (e.g. resumed from a checkpoint); they
        go into the run report under the step's "info"."""
        self.notes.setdefault(self.step_id, {}).update(info)


class _Stream:
    def __init__(self, root, schema, chain):
        self.root, self.schema, self.chain = root, schema, chain


class _Table:
    def __init__(self, batch):
        self.batch, self.schema = batch, batch.schema


def run(workflow, registry, ctx):
    errors = validate(workflow, registry)
    if errors:
        raise WorkflowError(errors)
    t_start = time.perf_counter()
    steps = workflow["steps"]
    order = {s["id"]: i for i, s in enumerate(steps)}
    stats = {s["id"]: {"id": s["id"], "module": s["module"], "version": s["version"], "seconds": 0.0,
                       "rows_in": 0, "rows_out": 0} for s in steps}
    values = {}  # "step.output" -> _Stream | _Table
    roots = {}  # source step id -> {"step", "mod", "params", "ops": [...]}
    pending = {}  # output key of an accumulator not finalized yet -> root id
    consumed = set()
    passes = []
    samples = {}  # step id -> sampler (ADR-0021: statistics + a small sample per step result)

    def sampler(step):
        sh = step.get("show") or {}
        n = sh.get("rows", 5) if sh.get("what", "off") != "off" else 5
        smp = sh.get("sample", "first")
        seed = smp.get("random") if isinstance(smp, dict) else None
        return {"n": n, "seed": seed, "rng": random.Random(seed) if seed is not None else None,
                "seen": 0, "head": [], "rows": [], "schema": None}

    def sample(step, batch):
        sid = step["id"]
        sm = samples.get(sid)
        if sm is None:
            sm = samples[sid] = sampler(step)
        sm["schema"] = batch.schema
        if sm["rng"] is None:
            if len(sm["rows"]) < sm["n"]:
                sm["rows"].extend(batch.head(sm["n"] - len(sm["rows"])).to_json()["rows"])
        else:  # reservoir sampling with a fixed seed: reproducible
            for r in batch.to_json()["rows"]:
                sm["seen"] += 1
                if len(sm["rows"]) < sm["n"]:
                    sm["rows"].append(r)
                else:
                    j = sm["rng"].randrange(sm["seen"])
                    if j < sm["n"]:
                        sm["rows"][j] = r

    def timed(step_id, fn, *args, **kw):
        t = time.perf_counter()
        try:
            return fn(*args, **kw)
        finally:
            stats[step_id]["seconds"] += time.perf_counter() - t

    def register(stream, op):
        ops = roots[stream.root]["ops"]
        for t in stream.chain:
            if t not in ops:
                ops.append(t)
        ops.append(op)
        ops.sort(key=lambda o: order[o["step"]["id"]])

    def flush():
        for root_id, root in roots.items():
            if root["ops"]:
                one_pass(root_id, root)
                root["ops"] = []
        pending.clear()

    def one_pass(root_id, root):
        step, mod, params = root["step"], root["mod"], root["params"]
        out_key = f"{root_id}.{next(iter(mod.outputs))}"
        ctx.step_id = root_id
        try:
            _, it = mod.impl.scan(params, ctx)
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e
        t_pass = time.perf_counter()
        n_batches = 0
        # a transform already counted by materialize (a simulation read it whole) is not counted twice
        fresh = {op["step"]["id"] for op in root["ops"] if op["type"] == "transform" and op["step"]["id"] not in counted_ops}
        while True:
            ctx.step_id = root_id
            try:
                batch = timed(root_id, next, it, None)
            except Exception as e:  # noqa: BLE001
                raise StepError(step, e) from e
            if batch is None:
                break
            n_batches += 1
            stats[root_id]["rows_out"] += batch.num_rows
            sample(step, batch)
            cur = {out_key: batch}
            for op in root["ops"]:
                s = op["step"]
                inp = cur[op["in"]]
                if op["type"] != "transform" or s["id"] in fresh:
                    stats[s["id"]]["rows_in"] += inp.num_rows
                try:
                    if op["type"] == "transform":
                        res = timed(s["id"], op["mod"].impl.apply, op["state"], inp)
                        cur[op["out"]] = res
                        if s["id"] in fresh:
                            stats[s["id"]]["rows_out"] += res.num_rows
                            sample(s, res)
                    elif op["type"] == "streaming":
                        op["state"] = timed(s["id"], op["mod"].impl.update, op["state"], inp)
                    else:  # preview
                        op["state"]["n"] += inp.num_rows
                        if op["state"]["rows"] < PREVIEW_ROWS:
                            op["state"]["head"].append(inp.head(PREVIEW_ROWS - op["state"]["rows"]))
                            op["state"]["rows"] += op["state"]["head"][-1].num_rows
                except StepError:
                    raise
                except Exception as e:  # noqa: BLE001
                    raise StepError(s, e) from e
        counted_ops.update(fresh)
        for op in root["ops"]:
            s = op["step"]
            if op["type"] == "streaming":
                try:
                    outs = timed(s["id"], op["mod"].impl.finalize, op["state"])
                except Exception as e:  # noqa: BLE001
                    raise StepError(s, e) from e
                for name, b in outs.items():
                    values[f"{s['id']}.{name}"] = _Table(b)
                    stats[s["id"]]["rows_out"] += b.num_rows
                    sample(s, b)
            elif op["type"] == "preview":
                st = op["state"]
                b = Batch.concat(st["head"]) if st["head"] else Batch.from_rows(op["schema"], [])
                previews[op["in"]] = {**b.to_json(), "num_rows": st["n"]}
        passes.append({"source": root_id, "batches": n_batches, "seconds": time.perf_counter() - t_pass,
                       "steps": [op["step"]["id"] for op in root["ops"] if op["type"] != "preview"]})

    def step_kind(step):
        return registry.get(step["module"], step["version"]).kind

    def materialize(step, ref):
        """A whole input as one table, for a simulation or a combine step. Only small tables:
        a stream is read once more from its source, through its transforms."""
        v = values[ref]
        if isinstance(v, _Table):
            return v.batch
        root = roots[v.root]
        # The transforms on the way get their row counts and sample once, as in a pass (ADR-0021):
        # a step between a source and a simulation or combine step has a result to show too.
        fresh = {op["step"]["id"] for op in v.chain if op["step"]["id"] not in counted_ops}
        try:
            _, it = root["mod"].impl.scan(root["params"], ctx)
            parts, n = [], 0
            for b in it:
                for op in v.chain:
                    sid = op["step"]["id"]
                    rows_in = b.num_rows
                    b = op["mod"].impl.apply(op["state"], b)
                    if sid in fresh:
                        stats[sid]["rows_in"] += rows_in
                        stats[sid]["rows_out"] += b.num_rows
                        sample(op["step"], b)
                parts.append(b)
                n += b.num_rows
                if n > SIM_INPUT_ROWS:
                    raise ValueError(f"input {ref!r} has more than {SIM_INPUT_ROWS:,} rows; a {step_kind(step)} step reads its inputs whole, at most that many rows")
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e
        out = Batch.concat(parts) if parts else Batch.from_rows(v.schema, [])
        if v.root not in materialized:  # count the source's rows once, like a pass would
            materialized.add(v.root)
            stats[v.root]["rows_out"] += sum(b.num_rows for b in parts)
            for b in parts:
                sample(root["step"], b)
        counted_ops.update(fresh)
        return out

    materialized = set()
    counted_ops = set()
    previews = {}
    models = {}  # simulation step id -> (module, params, inputs): for ctx.rerun (A18)

    def rerun(step_id, params=None, inputs=None):
        """Run an earlier simulation step again, with params and input tables
        replaced (Monte Carlo, replications, scenario comparison: A18)."""
        if step_id not in models:
            raise ValueError(f"step '{step_id}' is no simulation step before this one")
        mod, p0, i0 = models[step_id]
        return mod.impl.simulate({**p0, **(params or {})}, ctx, inputs={**i0, **(inputs or {})})

    def model_of(step_id):
        if step_id not in models:
            raise ValueError(f"step '{step_id}' is no simulation step before this one")
        mod, p0, i0 = models[step_id]
        return {"module": mod.id, "params": dict(p0), "inputs": dict(i0)}

    ctx.rerun, ctx.model_of = rerun, model_of
    for step in steps:
        sid = step["id"]
        mod = registry.get(step["module"], step["version"])
        params = mod.params_with_defaults(step.get("params"))
        stats[sid]["kind"] = mod.kind
        refs = step.get("inputs", {})
        if any(r in pending for r in refs.values()):
            flush()
        consumed.update(refs.values())
        ctx.step_id = sid
        try:
            if mod.kind == "source":
                schema, _ = timed(sid, mod.impl.scan, params, ctx)  # opens and reads the header only
                roots[sid] = {"step": step, "mod": mod, "params": params, "ops": []}
                values[f"{sid}.{next(iter(mod.outputs))}"] = _Stream(sid, schema, [])
                continue
            if mod.kind in ("simulation", "combine"):
                # These run here and now (a streamed step runs later, in flush, and a source
                # reports the bytes it reads): the run bar shows "Step k of n" from this (owner, 2026-12-21).
                ctx.report(started=True)
                extra = {}
                if refs:  # 7c: a simulation may read small tables (constants, lookup tables); 7g: combine
                    extra["inputs"] = {name: materialize(step, ref) for name, ref in refs.items()}
                    stats[sid]["rows_in"] = sum(b.num_rows for b in extra["inputs"].values())
                fn = mod.impl.simulate if mod.kind == "simulation" else mod.impl.combine
                if mod.kind == "simulation":  # A18: a later step may run this model again with changes
                    models[sid] = (mod, params, dict(extra.get("inputs", {})))
                ctx.refs = dict(refs)
                for name, b in timed(sid, fn, params, ctx, **extra).items():
                    values[f"{sid}.{name}"] = _Table(b)
                    stats[sid]["rows_out"] += b.num_rows
                    sample(step, b)
                continue
            (in_name, ref), = refs.items()  # step 2 modules have exactly one input
            inp = values[ref]
            state = timed(sid, mod.impl.init, params, inp.schema)
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e
        out_name = next(iter(mod.outputs))  # a transform has one output; a streaming step may have several
        out_key = f"{sid}.{out_name}"
        try:
            if mod.kind == "transform":
                out_schema = mod.impl.output_schema(state)
                if isinstance(inp, _Stream):
                    op = {"type": "transform", "step": step, "mod": mod, "state": state, "in": ref, "out": out_key}
                    values[out_key] = _Stream(inp.root, out_schema, inp.chain + [op])
                else:
                    stats[sid]["rows_in"] += inp.batch.num_rows
                    values[out_key] = _Table(timed(sid, mod.impl.apply, state, inp.batch))
                    stats[sid]["rows_out"] += values[out_key].batch.num_rows
                    sample(step, values[out_key].batch)
            else:  # streaming
                if isinstance(inp, _Stream):
                    register(inp, {"type": "streaming", "step": step, "mod": mod, "state": state, "in": ref})
                    for o in mod.outputs:
                        pending[f"{sid}.{o}"] = inp.root
                else:
                    stats[sid]["rows_in"] += inp.batch.num_rows
                    state = timed(sid, mod.impl.update, state, inp.batch)
                    for name, b in timed(sid, mod.impl.finalize, state).items():
                        values[f"{sid}.{name}"] = _Table(b)
                        stats[sid]["rows_out"] += b.num_rows
                        sample(step, b)
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e

    # Streams nobody consumes: preview them in the same final pass.
    for key, v in values.items():
        if isinstance(v, _Stream) and key not in consumed:
            fake = {"id": key.split(".")[0], "module": "(preview)"}
            op = {"type": "preview", "step": fake, "in": key, "schema": v.schema,
                  "state": {"n": 0, "rows": 0, "head": []}}
            ops = roots[v.root]["ops"]
            for t in v.chain:
                if t not in ops:
                    ops.append(t)
            ops.append(op)
            ops.sort(key=lambda o: order[o["step"]["id"]])
    flush()

    tables = {k: v.batch for k, v in values.items() if isinstance(v, _Table)}
    for sid, info in ctx.notes.items():
        if sid in stats:
            stats[sid]["info"] = info
    report = {
        "workflow_id": workflow.get("id"),
        "seconds": time.perf_counter() - t_start,
        "steps": [stats[s["id"]] for s in steps],
        "passes": passes,
    }
    if ctx.dataset_fp is not None:
        from .fingerprint import workflow_fingerprint, workflow_step_fingerprints

        fps = workflow_step_fingerprints(workflow, registry, ctx.dataset_fp)
        for s in steps:
            stats[s["id"]]["fingerprint"] = fps[s["id"]]
        report["fingerprint"] = workflow_fingerprint([fps[s["id"]] for s in steps])
    out_samples = {}
    for sid, sm in samples.items():
        names = list(sm["schema"].names) if sm["schema"] is not None else []
        out_samples[sid] = {"columns": names, "types": [f.type for f in sm["schema"].fields] if names else [], "rows": sm["rows"], "num_rows": stats[sid]["rows_out"],
                            "sample": "first" if sm["seed"] is None else {"random": sm["seed"]}}
    return {"tables": tables, "previews": previews, "report": report, "samples": out_samples}


def run_to_json(workflow, registry, ctx, max_rows=TABLE_ROWS_OUT):
    """run() with every table converted for JSON (NaN -> null)."""
    res = run(workflow, registry, ctx)
    return {
        "tables": {k: b.to_json(max_rows=max_rows) for k, b in res["tables"].items()},
        "previews": res["previews"],
        "report": res["report"],
        "samples": res["samples"],
    }


# ---------------------------------------------------------------- Worker entry points
def worker_catalog(modules_dir):
    import json

    return json.dumps(Registry_from(modules_dir).catalog())


def worker_validate(workflow_json, modules_dir):
    import json

    try:
        wf = json.loads(workflow_json)
    except ValueError as e:
        return json.dumps({"errors": [f"not valid JSON: {e}"]})
    return json.dumps({"errors": validate(wf, Registry_from(modules_dir))})


def worker_run(workflow_json, modules_dir, base_url, progress):
    """Called by pyodide-worker.js. Returns a JSON string: result or errors."""
    import json

    from .worker_io import dataset_fp, mounter, opener

    try:
        wf = json.loads(workflow_json)
    except ValueError as e:
        return json.dumps({"errors": [f"not valid JSON: {e}"]})
    # The page may ask for more rows of a table than a run normally returns (the rows of a dataset, page by page).
    max_rows = wf.pop("table_rows", TABLE_ROWS_OUT) if isinstance(wf, dict) else TABLE_ROWS_OUT
    ctx = Context(opener(base_url), lambda info: progress(json.dumps(info)), local_path=mounter(base_url),
                  dataset_fp=dataset_fp(base_url))
    view = wf.pop("rows_view", None) if isinstance(wf, dict) else None
    ctx.follow = wf.pop("follow_code", None) if isinstance(wf, dict) else None
    try:
        if view is not None:  # the Data page: rows of one source, nothing is computed (rowview.py)
            return json.dumps({"rows_view": worker_rows(wf, view, Registry_from(modules_dir), ctx)}, allow_nan=False)
        res = run_to_json(wf, Registry_from(modules_dir), ctx, max_rows=max_rows)
    except WorkflowError as e:
        return json.dumps({"errors": e.errors})
    except StepError as e:
        return json.dumps({"errors": [str(e)], "step": e.step_id, **({"trace": ctx.trace} if ctx.trace else {})})
    if ctx.trace:
        res["trace"] = ctx.trace
    return json.dumps(res, allow_nan=False)


def worker_rows(wf, view, registry, ctx):
    from . import rowview

    errors = validate(wf, registry)
    if errors:
        raise WorkflowError(errors)
    try:
        return rowview.read(wf, view, registry, ctx)
    except Exception as e:  # noqa: BLE001
        raise StepError(wf["steps"][0], e) from e


_registries = {}


def Registry_from(modules_dir):  # noqa: N802
    from .registry import Registry

    if modules_dir not in _registries:
        _registries[modules_dir] = Registry.from_dir(modules_dir)
    return _registries[modules_dir]
