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
"""Write python/step-types.json: every step type definition in one file.

The page reads this one file at the start instead of one request per step type
(owner, 2026-12-24). Nobody has to run this, and the file is not in git (owner, 2026-12-27):
the local server (serve.py) builds it at each request, and whatever publishes the site
(build_pages.py for GitHub Pages) writes it into the published copy. Where it is missing,
the page reads the definitions one by one.
"""
import json
import re
from pathlib import Path

APP = Path(__file__).resolve().parents[1]


def dumps(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def bundle():
    """The text of the file and the number of step types in it."""
    man = json.loads((APP / "python" / "manifest.json").read_text(encoding="utf-8"))
    files = [m["src"] for m in man["mounts"] if re.match(r"^steps/[^/]+/step\.json$", m["src"])]

    def definition(f):
        d = json.loads((APP / f).read_text(encoding="utf-8"))
        d.pop("app", None)  # what the page knows about the step type is in steps/info.js
        return d
    lines = [f'{dumps(Path(f).parent.name + ".json")}:{dumps(definition(f))}' for f in files]
    comment = "Written by app/tools/bundle_step_types.py from steps/*/step.json; do not edit."
    return f'{{"_copyright":{dumps(man["_copyright"])},\n"comment":{dumps(comment)},\n"files":{{\n' + ",\n".join(lines) + "\n}}\n", len(files)


def main():
    text, count = bundle()
    out = APP / "python" / "step-types.json"
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"{out}: {count} step types, {len(text.encode('utf-8')) // 1024} KB")


if __name__ == "__main__":
    main()
