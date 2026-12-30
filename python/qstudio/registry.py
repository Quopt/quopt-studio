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
"""Module registry: definitions (SPEC-001 JSON) plus Python implementations.

Each module is a folder in app/steps/: `data_filter/step.json` (the definition) and
`data_filter/step.py` (the code). The Worker mounts them side by side, as data_filter.json
and data_filter.py; both layouts are read here. The definition's `implementation.entry`
names the Python module to import.
"""
import importlib
import json
import pathlib

from . import schema as jsonschema

# Functions each kind must have (SPEC-001 §2-3, extended in step 2).
KIND_FUNCTIONS = {
    "source": ("scan",),
    "transform": ("init", "output_schema", "apply"),
    "streaming": ("init", "update", "finalize"),
    "simulation": ("simulate",),  # step 5: no inputs, simulate(params, ctx) -> {output: Batch}
    "combine": ("combine",),  # 7g: combine(params, ctx, inputs={name: Batch}) -> {output: Batch}, e.g. data.join
    "blocks": ("run",),  # async run(params, ctx, inputs={name: Rows}): block by block, any number of passes (rows.py)
}
REQUIRED_FIELDS = ("schema_version", "id", "version", "title", "kind", "origin", "inputs", "outputs", "params", "implementation")


def _definitions(folder):
    if any(folder.glob("*/step.json")):
        from . import stepfolders
        stepfolders.install(folder)
        return stepfolders.definition_files(folder).values()
    return sorted(folder.glob("*.json"))


class Module:
    def __init__(self, definition, impl):
        self.definition = definition
        self.impl = impl
        self.id = definition["id"]
        self.version = definition["version"]
        self.kind = definition["kind"]
        self.inputs = {i["name"]: i for i in definition["inputs"]}
        self.outputs = {o["name"]: o for o in definition["outputs"]}
        self.params_schema = definition["params"]

    def check_params(self, params):
        return jsonschema.check(params if params is not None else {}, self.params_schema)

    def params_with_defaults(self, params):
        return jsonschema.with_defaults(params, self.params_schema)


class Registry:
    def __init__(self):
        self.modules = {}

    @classmethod
    def from_dir(cls, path, *more):
        """Modules of one or more folders (tests add test/reference/sim_world3)."""
        reg = cls()
        for f in [f for p in (path, *more) for f in _definitions(pathlib.Path(p))]:
            d = json.loads(f.read_text(encoding="utf-8"))
            d.pop("app", None)  # what the page knows about the step type; a run does not need it
            if d.get("kind") in KIND_FUNCTIONS:  # other kinds are ignored
                reg.add(d)
        return reg

    def add(self, definition):
        missing = [k for k in REQUIRED_FIELDS if k not in definition]
        if missing:
            raise ValueError(f"module definition {definition.get('id')!r} lacks {missing}")
        kind = definition["kind"]
        if kind not in KIND_FUNCTIONS:
            raise ValueError(f"{definition['id']}: kind {kind!r} is not supported by the step 2 pipeline")
        impl = importlib.import_module(definition["implementation"]["entry"])
        need = list(KIND_FUNCTIONS[kind]) + (["merge"] if definition.get("mergeable") else [])
        lacking = [fn for fn in need if not callable(getattr(impl, fn, None))]
        if lacking:
            raise ValueError(f"{definition['id']}: implementation lacks {lacking}")
        self.modules[(definition["id"], definition["version"])] = Module(definition, impl)

    def get(self, module_id, version=None):
        if version is not None:
            return self.modules.get((module_id, version))
        found = [m for (i, _), m in self.modules.items() if i == module_id]
        return found[-1] if found else None

    def versions(self, module_id):
        return sorted(v for (i, v) in self.modules if i == module_id)

    def catalog(self):
        return [m.definition for m in self.modules.values()]
