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
"""File access for ordinary CPython (tests, tools): the counterpart of worker_io.

`context()` gives a pipeline.Context whose paths are relative to the
workspace root, exactly as in the browser Worker.
"""
import hashlib
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]  # the folder that holds app/ (app/python/qstudio/local_io.py), as the site root in the browser


def resolve(path, root=ROOT):
    root = pathlib.Path(root).resolve()
    p = (root / path).resolve()
    if root not in p.parents:
        raise ValueError(f"path outside the workspace: {path}")
    return p


class LocalFile:
    """A file read front to back in blocks. With hash=True it also computes the
    SHA-256 of what was read, so a converter hashes its input in the same pass."""

    def __init__(self, path, root=ROOT, hash=False):
        p = resolve(path, root)
        self.size = p.stat().st_size
        self._f = open(p, "rb")
        self._h = hashlib.sha256() if hash else None
        self.bytes_read = 0

    def read(self, n=-1):
        data = self._f.read(n)
        self.bytes_read += len(data)
        if self._h is not None:
            self._h.update(data)
        return data

    def sha256(self):
        return self._h.hexdigest() if self._h else None

    def close(self):
        self._f.close()


def dataset_fp(root=ROOT):
    """pipeline.Context.dataset_fp for files under root (fingerprint.py rules)."""
    import json

    from .fingerprint import dataset_resolver

    def read_json(path):
        p = resolve(path, root)
        return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None

    return dataset_resolver(read_json, lambda path: resolve(path, root).stat().st_size)


def context(on_progress=None, root=ROOT):
    from .pipeline import Context

    return Context(lambda p: LocalFile(p, root), on_progress, local_path=lambda p: str(resolve(p, root)),
                   dataset_fp=dataset_fp(root))
