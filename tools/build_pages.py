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
"""Build Quopt Studio as a website for GitHub Pages: without the language models, which the
visitor's browser then gets from Hugging Face (ADR-0045; owner, 2026-12-26).

    python3 tools/build_pages.py --out DIR

Run it in a full clone of this repository; .github/workflows/pages.yml does. The newest versions
(git tags v1.0.0, v1.1.0, ...) each get a folder of their own, so a website can choose one:
<q-studio version="1.0.0">. The top of the site is the newest version, or, before the first tag,
the clone as it is. versions.json says what there is. The opening page is tools/pages. The example
models come from quopt-studio-examples, as they were when a version was tagged.

Who runs the site comes from the environment:
OPERATOR, SUPPORT_EMAIL, COMPANY_ADDRESS, KVK, VAT, SOURCE_URL, EMBED_BLOCKED. Standard library only.
"""
import argparse
import html
import importlib.util
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
GIT = os.environ.get("QS_GIT", "https://github.com/Quopt")
MOST_VERSIONS = 20    # about 25 MB each, besides what they share
MOST_BYTES = 1000**3  # GitHub Pages: a site of at most 1 GB
NOT_SERVED = {"tests", "tools", "__pycache__", "node_modules"}  # nor names that start with a dot


def git(repo, *args, binary=False):
    out = subprocess.run(["git", "-C", str(repo), *args], check=True, stdout=subprocess.PIPE).stdout
    return out if binary else out.decode("utf-8").strip()


def export(repo, commit, dest):
    """The files of one commit, without its history."""
    dest.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(git(repo, "archive", "--format=tar", commit, binary=True))) as tar:
        tar.extractall(dest, filter="data")


def tagged(repo):
    """[(version, tag)] of the tags that name a version, the newest first."""
    found = []
    for tag in git(repo, "tag", "--list", "v*").splitlines():
        if re.fullmatch(r"v\d+(\.\d+){0,3}", tag):
            found.append((tuple(int(x) for x in tag[1:].split(".")), tag))
    return [(tag[1:], tag) for _, tag in sorted(found, reverse=True)][:MOST_VERSIONS]


def blocked(text):
    """The host names of EMBED_BLOCKED; what is not one is left out."""
    hosts = [re.sub(r"^https?://|/.*$", "", h).removeprefix("*.") for h in re.split(r"[\s,]+", text.lower())]
    return [h for h in hosts if re.fullmatch(r"[a-z0-9]([a-z0-9.-]*[a-z0-9])?", h)]


def site_json(env):
    facts = {"weights": "huggingface", "host": "github", "embedBlocked": blocked(env.get("EMBED_BLOCKED", "")),
             "support": env.get("SUPPORT_EMAIL", ""), "address": env.get("COMPANY_ADDRESS", ""), "kvk": env.get("KVK", "")}
    if env.get("OPERATOR"):
        facts |= {"owner": env["OPERATOR"], "vat": env.get("VAT", "")}
    if re.match(r"https?://", env.get("SOURCE_URL", "")):
        facts["source"] = env["SOURCE_URL"]
    return json.dumps(facts, indent=2) + "\n"


def examples(models):
    """(how many, the list) of every example model, by field, as in the app's own window."""
    index, out = json.loads((models / "index.json").read_text(encoding="utf-8")), []
    for f in index["fields"]:
        mine = [m for m in index["models"] if m["field"] == f["id"]]
        if not mine:
            continue
        out.append(f'<section class="g" id="{html.escape(f["id"])}"><h3>{html.escape(f["title"])}</h3><ul>')
        for m in mine:
            live = ' <span class="live">live data</span>' if m["kind"] == "live" else ""
            out.append(f'<li><a href="app/workspace.html?model={html.escape(m["file"])}">{html.escape(m["title"])}</a>{live}<p>{html.escape(m["about"])}</p></li>')
        out.append("</ul></section>")
    return len(index["models"]), "\n".join(out)


def opening_page(root, out, env):
    """tools/pages of this version, with every example and who runs the site filled in."""
    page = out / "index.html"
    for f in (root / "app" / "tools" / "pages").iterdir():
        shutil.copy2(f, out / f.name)
    count, listing = examples(root / "models")
    page.write_text(page.read_text(encoding="utf-8").replace("<!-- COUNT -->", str(count)).replace("<!-- EXAMPLES -->", listing), encoding="utf-8", newline="\n")
    if env.get("OPERATOR"):
        mail = html.escape(env.get("SUPPORT_EMAIL", ""))
        line = f"  <p>This site is run by {html.escape(env['OPERATOR'])}." + (f' Questions: <a href="mailto:{mail}">{mail}</a>.' if mail else "") + "</p>"
        page.write_text(page.read_text(encoding="utf-8").replace("<!-- OPERATOR -->", line), encoding="utf-8", newline="\n")


def put_together(root, out):
    """What the site serves of the app, the examples and vendor/, and the licences at the top."""
    def left_out(folder, names):
        return [n for n in names if n.startswith(".") or (n in NOT_SERVED and Path(folder, n).is_dir())]
    for folder in ("app", "models", "vendor"):
        shutil.copytree(root / folder, out / folder, ignore=left_out)
    for name in ("LICENSE", "LICENSING.md", "THIRD_PARTY_NOTICES.md"):
        shutil.copy2(root / "app" / name, out / name)
    # python/step-types.json: every step type in one file, which makes the app start faster.
    spec = importlib.util.spec_from_file_location("bundle_step_types", root / "app" / "tools" / "bundle_step_types.py")
    tool = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(tool)
    tool.APP = out / "app"
    tool.main()


def stage(work, name, commit, models, out, env, vendor):
    """One version of the site into out."""
    root = work / name
    export(APP, commit, root / "app")
    when = git(APP, "log", "-1", "--format=%cI", commit)
    at = git(models, "rev-list", "-1", f"--before={when}", "HEAD") if name != "latest" else ""
    export(models, at or "HEAD", root / "models")
    if vendor.is_dir():
        shutil.copytree(vendor, root / "vendor", ignore=lambda d, _: ["models"] if Path(d) == vendor else [])  # what another version fetched: only the rest is downloaded
    subprocess.run([sys.executable, str(root / "app" / "tools" / "fetch_vendor.py"), "--no-models"], check=True)
    put_together(root, out)
    (out / "app" / "site.json").write_text(site_json(env), encoding="utf-8", newline="\n")
    opening_page(root, out, env)
    return root / "vendor"


OWN_VENDOR, SHARED_VENDOR = 'new URL("../vendor/", import.meta.url)', 'new URL("../../vendor/", import.meta.url)'


def share_vendor(top, version):
    """Python and the code that runs the language models are 180 MB: the versions share one vendor/,
    in which each release of a library has its own folder. A version with other files under the
    same name keeps its own."""
    mine, config = version / "vendor", version / "app" / "config.js"
    files = [f.relative_to(mine) for f in mine.rglob("*") if f.is_file() and len(f.relative_to(mine).parts) > 1]
    text = config.read_text(encoding="utf-8")
    if text.count(OWN_VENDOR) != 1 or any((top / f).exists() and (top / f).read_bytes() != (mine / f).read_bytes() for f in files):
        return
    for f in files:
        if not (top / f).exists():
            (top / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(mine / f, top / f)
    shutil.rmtree(mine)
    config.write_text(text.replace(OWN_VENDOR, SHARED_VENDOR), encoding="utf-8", newline="\n")


def build(out, models, env, vendor):
    """models: a clone of quopt-studio-examples."""
    versions = tagged(APP)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        vendor = stage(work, "latest", versions[0][1] if versions else "HEAD", models, out, env, vendor)
        for version, tag in versions:
            vendor = stage(work, version, tag, models, out / version, env, vendor)
            share_vendor(out / "vendor", out / version)
    for here in ["", *(v for v, _ in versions)]:
        paths = {v: "./" if v == here else f"../{v}/" if here else f"{v}/" for v, _ in versions}
        (out / here / "versions.json").write_text(json.dumps({"versions": paths}, indent=1) + "\n", encoding="utf-8", newline="\n")
    size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    if size > MOST_BYTES:
        raise SystemExit(f"the site is {size / 1e6:.0f} MB; GitHub Pages takes 1000 MB. Lower MOST_VERSIONS.")
    print(f"{out}: {size / 1e6:.0f} MB, versions: {', '.join(v for v, _ in versions) or 'none tagged, only the newest'}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", required=True, type=Path, help="a folder that does not exist yet")
    ap.add_argument("--models", type=Path, help="a clone of quopt-studio-examples (default: fetched)")
    ap.add_argument("--vendor", type=Path, default=Path("vendor-not-given"), help="a vendor folder, to download less; its language models are left out")
    a = ap.parse_args()
    if a.out.exists():
        raise SystemExit(f"{a.out} exists already")
    with tempfile.TemporaryDirectory() as tmp:
        models = a.models or Path(tmp) / "models"
        if a.models is None:
            subprocess.run(["git", "clone", "-q", f"{GIT}/quopt-studio-examples.git", str(models)], check=True)
        build(a.out.resolve(), models, os.environ, a.vendor)


if __name__ == "__main__":
    main()
