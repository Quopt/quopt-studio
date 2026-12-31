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
import sys
import time

from .calclog import written
from .rows import END, Chain, Mapped, Rows, apply_each, blocks_of
from .store import Kept, Store, batch_bytes, empty
from .table import Batch

PREVIEW_ROWS = 20
TABLE_ROWS_OUT = 1000


class WorkflowError(Exception):
    def __init__(self, errors):
        self.errors = list(errors) if isinstance(errors, (list, tuple)) else [str(errors)]
        super().__init__("; ".join(self.errors))


class StepError(Exception):
    def __init__(self, step, message):
        self.step_id = step["id"]
        if isinstance(message, MemoryError):
            message = (
                "out of memory: this calculation needs more than the browser gives one Python Worker (4 GB). The information of the "
                "step type says which part of it must fit in memory. Fewer rows or columns, or smaller texts, make it fit."
            )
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
        self.calc = {}  # step id -> its calculation log (calclog.py)
        self.quiet = False  # True while a step runs a model again: only its own run is written down
        self.explain_at = None  # {"step", "time"}: the moment of a simulation the page asks to write down
        self.store = None  # temporary storage of this run (store.py); run() makes one when there is none
        self.table_rows = TABLE_ROWS_OUT  # how many rows of a result the page gets
        self.preview_rows = PREVIEW_ROWS  # the same for a table that nothing reads and no step holds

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

    def explain(self, fn):
        """The figures behind the result of this step: fn gives the log (calclog.py)."""
        if not self.quiet:
            log = written(fn)
            if log:
                self.calc[self.step_id] = log


class _Stream:
    def __init__(self, root, schema, chain):
        self.root, self.schema, self.chain = root, schema, chain


class _Root:
    """Where a stream starts: a source, or an output of a `blocks` step that is
    not held as a table (rows of an input changed on the way, or kept rows)."""

    def __init__(self, key, step, schema, scan, made=False):
        self.key, self.step, self.schema, self.scan, self.made = key, step, schema, scan, made
        self.ops = []
        self.rows = None  # how many rows, known after the first whole read
        self.cache = None  # its blocks, when they are small enough to keep for a next pass
        self.head = []  # the first rows of a made stream, for its result table


class Head(Batch):
    """The first rows of a result that is too large to hold, with the number of rows of the whole."""

    def to_json(self, max_rows=None):
        return {**super().to_json(max_rows), "num_rows": self.total}


class _Table:
    def __init__(self, batch):
        self.batch, self.schema = batch, batch.schema


def run(workflow, registry, ctx):
    errors = validate(workflow, registry)
    if errors:
        raise WorkflowError(errors)
    if getattr(ctx, "store", None) is None:
        ctx.store = Store()
    try:
        return _run(workflow, registry, ctx)
    finally:
        ctx.store.close()
        ctx.store = None


def _run(workflow, registry, ctx):
    t_start = time.perf_counter()
    steps = workflow["steps"]
    order = {s["id"]: i for i, s in enumerate(steps)}
    stats = {s["id"]: {"id": s["id"], "module": s["module"], "version": s["version"], "seconds": 0.0,
                       "rows_in": 0, "rows_out": 0} for s in steps}
    values = {}  # "step.output" -> _Stream | _Table
    roots = {}  # output key -> _Root
    pending = set()  # output keys of accumulators and `blocks` steps that are not ready yet
    store = ctx.store
    table_rows = getattr(ctx, "table_rows", TABLE_ROWS_OUT)
    preview_rows = getattr(ctx, "preview_rows", PREVIEW_ROWS)
    table_rows = sys.maxsize if table_rows is None else table_rows  # None: every row
    cached = [0]  # bytes of blocks kept for a next pass over the same rows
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

    def read(root):
        """The blocks of a root, front to back. The first time it counts and samples the rows and
        keeps the blocks when they are small, so a next pass does not read the source again."""
        if root.cache is not None:
            yield from root.cache
            return
        sid, step = root.step["id"], root.step
        first = root.rows is None
        ctx.step_id = sid
        try:
            it = root.scan()
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e
        keep, size, n, shown = [] if first else None, 0, 0, 0
        while True:
            ctx.step_id = sid
            try:
                b = next(it, None) if root.made else timed(sid, next, it, None)
            except StepError:
                raise
            except Exception as e:  # noqa: BLE001
                raise StepError(step, e) from e
            if b is None:
                break
            if first:
                n += b.num_rows
                stats[sid]["rows_out"] += b.num_rows
                if not root.made or root.key == main_output[sid]:
                    sample(step, b)
                if root.made and shown < table_rows:
                    h = b.head(table_rows - shown)
                    root.head.append(Batch(h.schema, {k: a.copy() for k, a in h.columns.items()}))
                    shown += h.num_rows
                if keep is not None:
                    size += batch_bytes(b)
                    if cached[0] + size > store.budget // 4 or store.used + size > store.budget // 2:
                        keep = None
                    else:
                        keep.append(b)
            yield b
        if first:
            root.rows = n
            if keep is not None:
                root.cache = keep
                cached[0] += size
                store.used += size

    shown = {}  # output of a transform on rows a step made -> its first rows, for its result table

    def show(key, b):
        parts = shown.setdefault(key, [])
        room = table_rows - sum(p.num_rows for p in parts)
        if room > 0 or not parts:
            h = b.head(max(room, 0))
            parts.append(Batch(h.schema, {k: a.copy() for k, a in h.columns.items()}))

    def through(v):
        """The blocks of a stream, after the transforms between its root and here."""
        fresh = {op["step"]["id"] for op in v.chain if op["step"]["id"] not in counted_ops}
        for b in read(v.root):
            for op in v.chain:
                sid, rows_in = op["step"]["id"], b.num_rows
                try:
                    b = timed(sid, op["mod"].impl.apply, op["state"], b)
                except Exception as e:  # noqa: BLE001
                    raise StepError(op["step"], e) from e
                if sid in fresh:
                    stats[sid]["rows_in"] += rows_in
                    stats[sid]["rows_out"] += b.num_rows
                    sample(op["step"], b)
                    if v.root.made:
                        show(op["out"], b)
            yield b
        counted_ops.update(fresh)

    def register(stream, op):
        ops = stream.root.ops
        for t in stream.chain:
            if t not in ops:
                ops.append(t)
        ops.append(op)
        ops.sort(key=lambda o: order[o["step"]["id"]])

    def flush():
        while any(r.ops for r in roots.values()):
            for root in list(roots.values()):
                if root.ops:
                    one_pass(root)
        pending.clear()

    def one_pass(root):
        ops, root.ops = root.ops, []
        t_pass = time.perf_counter()
        n_batches = seen = 0
        whole = root.rows is None  # the first time every row is read, for the row counts
        # a transform already counted by another read of the same rows is not counted twice
        fresh = {op["step"]["id"] for op in ops if op["type"] == "transform" and op["step"]["id"] not in counted_ops}
        for batch in read(root):
            n_batches += 1
            cur = {root.key: batch}
            for op in ops:
                if op.get("left"):
                    continue
                s = op["step"]
                inp = cur[op["in"]]
                if op["type"] != "transform" and op.get("count", True) or s["id"] in fresh:
                    stats[s["id"]]["rows_in"] += inp.num_rows
                try:
                    if op["type"] == "transform":
                        res = timed(s["id"], op["mod"].impl.apply, op["state"], inp)
                        cur[op["out"]] = res
                        if s["id"] in fresh:
                            stats[s["id"]]["rows_out"] += res.num_rows
                            sample(s, res)
                            if root.made:
                                show(op["out"], res)
                    elif op["type"] == "streaming":
                        op["state"] = timed(s["id"], op["mod"].impl.update, op["state"], inp)
                    elif op["type"] == "reader":
                        resume(op["run"], inp)
                        op["left"] = op["run"]["waiting"] is not op["reader"]
                    else:  # preview
                        op["state"]["n"] += inp.num_rows
                        if op["state"]["rows"] < preview_rows:
                            op["state"]["head"].append(inp.head(preview_rows - op["state"]["rows"]))
                            op["state"]["rows"] += op["state"]["head"][-1].num_rows
                except StepError:
                    raise
                except Exception as e:  # noqa: BLE001
                    raise StepError(s, e) from e
            seen += batch.num_rows
            for op in ops:
                if op["type"] == "reader" and not op.get("left") and root.rows:  # a step that reads the rows again: how far it is
                    ctx.step_id = op["step"]["id"]
                    ctx.report(rows=seen, steps_done=seen, steps_total=root.rows, round=op["run"]["round"])
            if not whole and all(op.get("left") or op["type"] == "transform" for op in ops):
                break  # every step that reads here has seen enough
        else:
            counted_ops.update(fresh)
        for op in ops:
            s = op["step"]
            if op["type"] == "reader":
                if not op.get("left"):
                    ctx.step_id = s["id"]
                    ctx.report(started=True)
                    resume(op["run"], END)
            elif op["type"] == "streaming":
                try:
                    outs = timed(s["id"], op["mod"].impl.finalize, op["state"])
                except Exception as e:  # noqa: BLE001
                    raise StepError(s, e) from e
                explained(s["id"], op["mod"], op["state"])
                for name, b in outs.items():
                    values[f"{s['id']}.{name}"] = _Table(b)
                    stats[s["id"]]["rows_out"] += b.num_rows
                    sample(s, b)
            elif op["type"] == "preview":
                st = op["state"]
                b = Batch.concat(st["head"]) if st["head"] else Batch.from_rows(op["schema"], [])
                previews[op["in"]] = {**b.to_json(), "num_rows": st["n"]}
        passes.append({"source": root.step["id"], "batches": n_batches, "seconds": time.perf_counter() - t_pass,
                       "steps": [op["step"]["id"] for op in ops if op["type"] != "preview"]})

    # ---- steps that read block by block (rows.py)
    def resume(st, value=None):
        """Let a `blocks` step go on with a block (or the end of a pass), until it waits for the next one."""
        step = st["step"]
        sid = step["id"]
        while True:
            ctx.step_id = sid
            ctx.refs = dict(step.get("inputs", {}))
            try:
                reader = timed(sid, st["co"].send, value)
            except StopIteration as e:
                st["waiting"] = None
                finish(st, e.value)
                return
            except StepError:
                raise
            except Exception as e:  # noqa: BLE001
                raise StepError(step, e) from e
            if reader is st["waiting"]:
                if st["feed"] is None:
                    return
            else:
                st["waiting"], st["feed"] = reader, None
                v = reader.rows.value
                count = id(v) not in st["seen"]  # an input is counted once, however often it is read
                st["seen"].add(id(v))
                st["round"] = st.get("round", 0) + 1
                if isinstance(v, _Stream):
                    ref = st["refs"][id(v)]
                    register(v, {"type": "reader", "step": step, "in": ref, "run": st, "reader": reader, "count": count})
                    return
                if count:
                    stats[sid]["rows_in"] += v.batch.num_rows
                st["feed"] = blocks_of(v.batch)
            value = next(st["feed"], END)

    def finish(st, outs):
        step = st["step"]
        sid = step["id"]
        read_by[sid] = st["seen"]
        for name, b in outs.items():
            key = f"{sid}.{name}"
            pending.discard(key)
            if isinstance(b, Rows):
                b = b.map(b.schema, lambda: (lambda batch: batch))
            if isinstance(b, Kept) and b.in_memory and b.held <= store.budget // 4:
                b = b.table()
            if at_hand(b):
                parts = list(made_blocks(sid, b))
                b = parts[0] if len(parts) == 1 else Batch.concat(parts) if parts else empty(b.schema)
            if isinstance(b, Batch):
                values[key] = _Table(b)
                stats[sid]["rows_out"] += b.num_rows
                if key == main_output[sid]:
                    sample(step, b)
                continue
            root = roots[key] = _Root(key, step, b.schema, lambda sid=sid, b=b: made_blocks(sid, b), made=True)
            values[key] = _Stream(root, b.schema, [])

    def at_hand(b):
        """Rows made from a small table that is in memory: made at once, and a table again."""
        if isinstance(b, Chain):
            return all(isinstance(p, Batch) or at_hand(p) for p in b.parts)
        return isinstance(b, Mapped) and isinstance(b.rows, Rows) and isinstance(b.rows.value, _Table)

    read_by = {}  # step -> the inputs of which the rows are counted in its report

    def counted(sid, v, blocks):
        n = 0
        for b in blocks:
            n += b.num_rows
            yield b
        if id(v) not in read_by[sid]:
            read_by[sid].add(id(v))
            stats[sid]["rows_in"] += n

    def made_blocks(sid, b):
        if isinstance(b, Batch):
            yield b
        elif isinstance(b, Kept):
            yield from b
        elif isinstance(b, Chain):
            for p in b.parts:
                yield from made_blocks(sid, p)
        else:
            fn = timed(sid, b.start)
            src = b.rows if isinstance(b.rows, Kept) else blocks_of(b.rows.value.batch) if isinstance(b.rows.value, _Table) else through(b.rows.value)
            if isinstance(b.rows, Rows) and b.rows.names is not None:
                src = (x.select(b.rows.names) for x in src)
            v = getattr(b.rows, "value", None)
            if isinstance(v, (_Stream, _Table)) and id(v) not in read_by[sid]:  # an input the step only hands on
                src = counted(sid, v, src)
            it = apply_each(lambda x: timed(sid, fn, x), src)
            while True:
                got = next(it, None)
                ctx.step_id = sid
                if got is None:
                    return
                yield got

    def materialize(step, ref):
        """A whole input as one table, for a simulation or a step that needs all its rows at once."""
        v = values[ref]
        if isinstance(v, _Table):
            return v.batch
        parts = []
        try:
            for b in through(v):
                parts.append(b)
            return Batch.concat(parts) if parts else empty(v.schema)
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e

    counted_ops = set()
    main_output = {}  # `blocks` step id -> key of its first output, which its sample shows
    previews = {}
    models = {}  # simulation step id -> (module, params, inputs): for ctx.rerun (A18)

    def explained(sid, mod, state):
        """The calculation log of a streaming step, when it has one."""
        fn = getattr(mod.impl, "explain", None)
        if fn:
            ctx.step_id = sid
            ctx.explain(lambda: fn(state))

    def rerun(step_id, params=None, inputs=None):
        """Run an earlier simulation step again, with params and input tables
        replaced (Monte Carlo, replications, scenario comparison: A18)."""
        if step_id not in models:
            raise ValueError(f"step '{step_id}' is no simulation step before this one")
        mod, p0, i0 = models[step_id]
        was, ctx.quiet = ctx.quiet, True
        try:
            return mod.impl.simulate({**p0, **(params or {})}, ctx, inputs={**i0, **(inputs or {})})
        finally:
            ctx.quiet = was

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
                key = f"{sid}.{next(iter(mod.outputs))}"
                roots[key] = _Root(key, step, schema, lambda mod=mod, params=params: mod.impl.scan(params, ctx)[1])
                values[key] = _Stream(roots[key], schema, [])
                continue
            if mod.kind == "blocks":
                main_output[sid] = f"{sid}.{next(iter(mod.outputs))}"
                pending.update(f"{sid}.{o}" for o in mod.outputs)
                inputs = {name: Rows(values[ref], values[ref].schema, store) for name, ref in refs.items()}
                resume({"step": step, "co": mod.impl.run(params, ctx, inputs), "waiting": None, "feed": None, "seen": set(),
                        "refs": {id(values[ref]): ref for ref in refs.values()}})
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
                ctx.refs, ctx.step_id = dict(refs), sid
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
                        pending.add(f"{sid}.{o}")
                else:
                    stats[sid]["rows_in"] += inp.batch.num_rows
                    state = timed(sid, mod.impl.update, state, inp.batch)
                    for name, b in timed(sid, mod.impl.finalize, state).items():
                        values[f"{sid}.{name}"] = _Table(b)
                        stats[sid]["rows_out"] += b.num_rows
                        sample(step, b)
                    explained(sid, mod, state)
        except StepError:
            raise
        except Exception as e:  # noqa: BLE001
            raise StepError(step, e) from e

    # Streams nobody consumes: preview them in the same final pass.
    for key, v in list(values.items()):
        if isinstance(v, _Stream) and key not in consumed and (v.chain or not v.root.made):
            fake = {"id": key.split(".")[0], "module": "(preview)"}
            op = {"type": "preview", "step": fake, "in": key, "schema": v.schema,
                  "state": {"n": 0, "rows": 0, "head": []}}
            register(v, op)
    flush()

    tables = {}
    for k, v in values.items():
        if isinstance(v, _Table):
            tables[k] = v.batch
        elif v.root.made and not v.chain:
            root = v.root
            if root.rows is None:  # nothing read it: read it once for its first rows and its length
                for _ in read(root):
                    pass
            parts = root.cache if root.cache is not None else root.head
            b = Batch.concat(parts) if parts else empty(v.schema)
            if root.cache is None:
                b = Head(b.schema, b.columns)
                b.total = root.rows
            tables[k] = b
        elif v.root.made and k in shown:
            b, n = Batch.concat(shown[k]), stats[k.split(".")[0]]["rows_out"]
            if b.num_rows < n:
                b = Head(b.schema, b.columns)
                b.total = n
            tables[k] = b
            previews.pop(k, None)
    for sid, info in ctx.notes.items():
        if sid in stats:
            stats[sid]["info"] = info
    for sid, log in ctx.calc.items():
        if sid in stats:
            stats[sid]["calc"] = log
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
    ctx.table_rows = max_rows
    res = run(workflow, registry, ctx)
    # "whole" on an output in a module's definition: the page draws a picture from it, so it gets every row
    whole = {f"{s['id']}.{n}" for s in workflow["steps"] for n, o in registry.get(s["module"], s["version"]).outputs.items() if o.get("whole")}
    return {
        "tables": {k: b.to_json(max_rows=None if k in whole else max_rows) for k, b in res["tables"].items()},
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


def worker_run(workflow_json, modules_dir, base_url, progress, memory_mb=0):
    """Called by pyodide-worker.js. Returns a JSON string: result or errors. memory_mb: how much the
    steps may hold in memory before they use the temporary file; 0: there is no such file here."""
    import json

    from .worker_io import TempFile, dataset_fp, mounter, opener

    try:
        wf = json.loads(workflow_json)
    except ValueError as e:
        return json.dumps({"errors": [f"not valid JSON: {e}"]})
    # The page may ask for more rows of a table than a run normally returns (the rows of a dataset, page by page).
    max_rows = wf.pop("table_rows", TABLE_ROWS_OUT) if isinstance(wf, dict) else TABLE_ROWS_OUT
    ctx = Context(opener(base_url), lambda info: progress(json.dumps(info)), local_path=mounter(base_url),
                  dataset_fp=dataset_fp(base_url))
    ctx.store = Store(TempFile, memory_mb << 20) if memory_mb else Store(budget=1 << 40)
    view = wf.pop("rows_view", None) if isinstance(wf, dict) else None
    ctx.follow = wf.pop("follow_code", None) if isinstance(wf, dict) else None
    ctx.explain_at = wf.pop("explain_at", None) if isinstance(wf, dict) else None
    ctx.preview_rows = wf.pop("preview_rows", PREVIEW_ROWS) if isinstance(wf, dict) else PREVIEW_ROWS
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
