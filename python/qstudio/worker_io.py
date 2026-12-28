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
"""File access for modules inside the compute Worker (Pyodide only).

A source module asks the pipeline Context for a file; in the Worker that
file is read from the web server in blocks with HTTP Range requests, so a
file of any size is never loaded whole. The requests are synchronous XHR,
which browsers allow inside Web Workers. `serve.py` answers Range requests;
`python -m http.server` does not.

The JavaScript side (`qsReadRange` in pyodide-worker.js) does the XHR.
"""


class RangeFile:
    def __init__(self, url):
        import js  # Pyodide only

        self._read_range = js.qsReadRange
        self.url = url
        self.pos = 0
        self.size = None
        head = self._fetch(0, 0)
        self.size = head["total"]

    def _fetch(self, start, end):
        r = self._read_range(self.url, start, end)
        return {"total": int(r.total), "data": r.data.to_bytes()}

    def read(self, n=-1):
        if self.size is not None and self.pos >= self.size:
            return b""
        end = self.size - 1 if n is None or n < 0 else min(self.pos + n, self.size) - 1
        data = self._fetch(self.pos, end)["data"]
        self.pos += len(data)
        return data

    def close(self):
        pass


class TempFile:
    """The temporary file of this Worker (app/compute/temp-file.js), with the calls store.py makes."""

    def __init__(self):
        import js  # Pyodide only

        self._file = js.qsTemp
        self.pos = 0

    def _do(self, call, view):
        from pyodide.ffi import JsException

        try:
            n = int(call(view, self.pos))
        except JsException as e:
            if "quota" in str(e).lower():
                raise OSError("the browser gives no more temporary storage: free disk space on this computer, or use fewer rows") from None
            raise OSError(f"the temporary storage: {e}") from None
        self.pos += n
        return n

    def seek(self, at):
        self.pos = at

    def write(self, view):
        return self._do(self._file.write, view)

    def readinto(self, view):
        return self._do(self._file.read, view)

    def truncate(self, size):
        self._file.empty()

    def close(self):
        pass


def _check(path):
    if path.startswith(("/", "\\")) or ".." in path.replace("\\", "/").split("/") or "://" in path:
        raise ValueError(f"path must be relative to the workspace root, without '..': {path!r}")


def mounter(base_url):
    """Return local_path(path) for pipeline.Context (step 4): the file appears in
    the Pyodide file system; every read there becomes an HTTP Range request
    (qsMount in pyodide-worker.js, app/compute/remote-file.js), with a
    small block cache, so DuckDB can read a Parquet file of any size."""
    import js  # Pyodide only

    def local_path(path):
        _check(path)
        return str(js.qsMount(base_url + path))

    return local_path


def opener(base_url):
    """Return open_file(path) for pipeline.Context; path is relative to the workspace root."""

    def open_file(path):
        _check(path)
        return RangeFile(base_url + path)

    return open_file


def dataset_fp(base_url):
    """pipeline.Context.dataset_fp in the Worker: metadata files are read from
    the web server (fingerprint.py rules, same as app/compute/fingerprint.js)."""
    import json

    from .fingerprint import dataset_resolver

    def read_json(path):
        _check(path)
        try:
            f = RangeFile(base_url + path)
        except Exception as e:  # noqa: BLE001
            if "not found" in str(e):
                return None
            raise
        return json.loads(f.read().decode("utf-8")) if f.size else None

    def size(path):
        _check(path)
        return RangeFile(base_url + path).size

    return dataset_resolver(read_json, size)
