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
"""Quopt Studio pipeline core (MVP step 2).

- table:    Batch and Schema, the unit of data that flows between modules
- schema:   a small JSON Schema checker for module parameters
- registry: module definitions (SPEC-001) and their Python implementations
- pipeline: validation and execution of workflows (SPEC-002)
- fingerprint: canonical JSON and SHA-256 fingerprints (ADR-0007, step 5)

Runs unchanged in Pyodide (compute Worker) and in CPython (tests).
"""
CORE_VERSION = "0.3.0"
