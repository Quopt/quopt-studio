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
"""Make the published copy of the app faster to download (owner, 2026-12-24 and 2026-12-30).

Whatever publishes the site calls main() on its own copy: build_pages.py for GitHub Pages and
stage_site.py for a server. In the repository nothing changes and nobody has to run this. It makes:
  python/step-types.json   every step type definition in one file, for the page
  python/worker-files.json every Python file of the compute Worker in one file; python/manifest.json
                           of the copy names it (bundle), so the Worker asks for one file, not 330
  recipes/index.json       with the text of every build recipe
  workspace.html, embed.html  with a line per script that the start needs, so the browser asks for all
                           of them at once and not one layer of imports after the other
Where esbuild is there (a tool for publishing, MIT, not part of the app), the scripts of the page also become a few
small files instead of 160.
The local server (serve.py) builds step-types.json at each request; without the other files the app
reads everything one by one.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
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


def worker_files():
    """The Python of the Worker in one file; the manifest names it."""
    path = APP / "python" / "manifest.json"
    man = json.loads(path.read_text(encoding="utf-8"))
    files = {}
    for m in man["mounts"]:
        text = (APP / m["src"]).read_text(encoding="utf-8")
        if m["src"].startswith("steps/") and m["src"].endswith(".json"):
            d = json.loads(text)
            d.pop("app", None)
            text = dumps(d)
        files[m["dest"]] = text
    out = APP / "python" / "worker-files.json"
    out.write_text(dumps({"_copyright": man["_copyright"], "files": files}) + "\n", encoding="utf-8", newline="\n")
    path.write_text(dumps({**man, "bundle": "python/worker-files.json"}) + "\n", encoding="utf-8", newline="\n")
    return len(files)


def recipe_texts():
    path = APP / "recipes" / "index.json"
    index = json.loads(path.read_text(encoding="utf-8"))
    index["texts"] = {f: dumps(json.loads((APP / "recipes" / f).read_text(encoding="utf-8"))) for f in index["recipes"]}
    path.write_text(dumps(index) + "\n", encoding="utf-8", newline="\n")
    return len(index["recipes"])


IMPORT = re.compile(r"""^\s*(?:import|export)\b[^'"`;()]*?(?:\bfrom\s*)?["'](\.[^"']+\.js)["']""", re.M)


def needed(script):
    """The scripts that a script imports at once, with what those import, without itself."""
    start = (APP / script).resolve()
    found, todo = [], [start]
    while todo:
        f = todo.pop(0)
        for name in IMPORT.findall(f.read_text(encoding="utf-8")):
            to = (f.parent / name).resolve()
            if to not in found and to != start:
                found.append(to)
                todo.append(to)
    return [f.relative_to(APP.resolve()).as_posix() for f in found]


def preload(page, files):
    """A line per script in the page; what was there from an earlier time goes."""
    path = APP / page
    text = re.sub(r'<link rel="modulepreload"[^>]*>\n', "", path.read_text(encoding="utf-8"))
    at = text.index('<link rel="stylesheet"')
    path.write_text(text[:at] + "".join(f'<link rel="modulepreload" href="{f}">\n' for f in files) + text[at:], encoding="utf-8", newline="\n")
    return len(files)


BANNER = "/*! Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Put together for publishing; the source: https://github.com/Quopt/quopt-studio */"
PAGES = {"workspace.html": "workspace/ws.js", "embed.html": "workspace/embed-page.js"}
ALONE = ("config.js", "workspace/start-progress.js")  # people change config.js; start-progress.js runs before the rest (bench.js: only in the repository, with the tests)


def one_script(esbuild):
    """The scripts of the app in a few files, and every script and style smaller. Nothing changes unless all of it
    works. The parts stand in workspace/: a script finds other files from its own place (import.meta.url), and
    every folder of the app with such a script is one level deep, so ../llm/x.js stays right."""
    old = [f.relative_to(APP).as_posix() for f in sorted([*APP.rglob("*.js"), *APP.rglob("*.css")]) if "tests" not in f.parts]
    before = sum((APP / f).stat().st_size for f in old)
    with tempfile.TemporaryDirectory() as tmp:
        def run(files, out, *more):
            subprocess.run([esbuild, *files, "--minify", "--charset=utf8", "--log-level=warning", f"--outdir={out}", "--outbase=.", f"--banner:js={BANNER}", f"--banner:css={BANNER}", *more], cwd=APP, check=True)
        apart, together = Path(tmp, "apart"), Path(tmp, "together")
        run([f for f in old if f not in ALONE[:1]], apart)
        run(PAGES.values(), together, "--bundle", "--splitting", "--format=esm", "--chunk-names=workspace/part-[hash]", f"--metafile={tmp}/meta.json", *(f"--external:*/{Path(f).name}" for f in (*ALONE, "workspace/bench.js")))
        meta = json.loads(Path(tmp, "meta.json").read_text(encoding="utf-8"))["outputs"]
        parts = {}
        for name, x in meta.items():
            f = name[name.index("together/") + 9:]
            parts[f] = [i["path"][i["path"].index("together/") + 9:] for i in x["imports"] if i["kind"] == "import-statement" and "together/" in i["path"]]
        for page, script in PAGES.items():
            todo, need = [script], []
            while todo:
                f = todo.pop()
                need += [f]
                todo += [x for x in parts[f] if x not in need and x not in todo]
            parts[page] = need[1:]
        for folder in (apart, together):
            shutil.copytree(folder, APP, dirs_exist_ok=True)
    for page in PAGES:
        if (APP / page).is_file():
            preload(page, parts[page])
    return before, sum(1 for f in parts if f.startswith("workspace/")), sum((APP / f).stat().st_size for f in parts if f.startswith("workspace/"))


def main():
    text, count = bundle()
    out = APP / "python" / "step-types.json"
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"{out}: {count} step types, {len(text.encode('utf-8')) // 1024} KB")
    if (APP / "python" / "qstudio").is_dir():
        print(f"  {worker_files()} Python files in one")
    if (APP / "recipes" / "index.json").is_file():
        print(f"  {recipe_texts()} build recipes in one")
    esbuild = os.environ.get("QS_ESBUILD") or shutil.which("esbuild")
    if esbuild:
        smaller(esbuild)
    else:
        for page, script in PAGES.items():
            if (APP / page).is_file():
                print(f"  {page}: {preload(page, needed(script))} scripts asked for at once")


def smaller(esbuild):
    try:
        before, count, size = one_script(esbuild)
        print(f"  the scripts of the page in {count} files: {size // 1024} KB; it was {before // 1024} KB")
    except (OSError, subprocess.CalledProcessError, KeyError, ValueError) as e:
        print(f"  the scripts stay as they are: {type(e).__name__}: {str(e)[:200]}")


if __name__ == "__main__":
    # Dockerfile of quopt-studio-deploy: the copy that stage_site.py made, now with esbuild there
    if len(sys.argv) != 3 or sys.argv[1] != "--smaller":
        raise SystemExit("This changes the published copy of the app, never the repository: build_pages.py and stage_site.py call main().")
    APP = Path(sys.argv[2]).resolve()
    if not (APP / "python" / "step-types.json").is_file():
        raise SystemExit(f"{APP} is no published copy")
    smaller(shutil.which("esbuild") or "esbuild")
