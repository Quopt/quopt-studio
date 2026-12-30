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
"""code.generated — a Python step the assistant wrote for a need no form
covers (ADR-0013).

Kind combine, like code.python and with the same fence: it runs only code
the person approved on this computer (the page sets `approved` from the
SHA-256 of the code; a model file or an assistant cannot), with a short
list of allowed imports and without file, network or system access. The
description says in a sentence what the step does, so the person can check
the code against it.
"""
import code_python


def combine(params, ctx, inputs=None):
    if not str(params.get("description") or "").strip():
        raise ValueError("description: the step needs a sentence that says what it does")
    return code_python.combine(params, ctx, inputs)
