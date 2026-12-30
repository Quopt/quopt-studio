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
"""The folders of the step types, app/steps/<name>/, for ordinary CPython (tests and tools).

In the browser the Worker mounts every step.py under its own name (python/manifest.json), so
`import data_filter` works there by itself. Here a finder does the same: `data_filter` is
steps/data_filter/step.py, and a shared part such as `block_common` is steps/_shared/block_common.py.
"""
import importlib.abc
import importlib.util
import pathlib
import sys

FOLDER = pathlib.Path(__file__).resolve().parents[2] / "steps"


class _Finder(importlib.abc.MetaPathFinder):
    def __init__(self, folder):
        self.folder = pathlib.Path(folder)

    def find_spec(self, name, path=None, target=None):
        if path is not None or "." in name:
            return None
        for f in (self.folder / name / "step.py", self.folder / "_shared" / f"{name}.py"):
            if f.is_file():
                return importlib.util.spec_from_file_location(name, f)
        return None


def install(folder=FOLDER):
    """Make the step types of a folder importable by name; twice does no harm."""
    folder = pathlib.Path(folder)
    if not any(isinstance(f, _Finder) and f.folder == folder for f in sys.meta_path):
        sys.meta_path.insert(0, _Finder(folder))


def definition_files(folder=FOLDER):
    """{name: path of step.json}, in the order of the names."""
    return {p.parent.name: p for p in sorted(pathlib.Path(folder).glob("*/step.json"))}
