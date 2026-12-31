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
"""Make the lists that follow from the folders of the step types, the recipes and the data sources.

    python3 app/tools/catalogue.py            # write them
    python3 app/tools/catalogue.py --check    # only say what is out of date (exit code 1)
    python3 app/tools/catalogue.py --new data.my_step "My step"   # a folder to start from

Nobody edits these files by hand; after a merge conflict in one of them, run this again:
  python/manifest.json   what the compute Worker mounts
  steps/info.js          the part "app" of every step.json, for the page (workspace/step-info.js)
  steps/words.js         the words of every step type, for the phrase packs (locales/)
  data/sources.json      the catalogue of data sources, from sources/*/source.json
  sources/info.js        what the connected sources need, and the terms of their publishers
  connectors/index.js    the kinds of interface a source can have
  recipes/index.json     the build recipes, in the order of "order"
  steps/README.md        the step types for people, by subject; also for a language model that writes code
Standard library only.
"""
import argparse
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
LANGUAGES = ("en", "nl")
COPYRIGHT = "Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md."
# The categories in display order, as in workspace/catalog.js (tests/step-info.test.mjs compares them).
CATEGORIES = {"get": "Get data", "prepare": "Clean and prepare", "combine": "Combine and reshape", "harmonise": "Compare and harmonise sources",
              "describe": "Describe and count", "test": "Test differences and relations", "regression": "Regression and causal effects",
              "time": "Time series and forecasts", "ml": "Machine learning", "psy": "Tests and questionnaires", "politics": "Elections and politics",
              "simulate": "Simulation and optimisation", "places": "Places and networks", "show": "Charts, reports and export", "code": "Your own code"}
# The step types that steps/README.md names first, for who is new here.
STARTERS = ("io.csv_source", "data.filter", "data.compute", "data.join", "stats.aggregate", "stats.describe", "stats.t_test", "stats.linear_regression", "sim.system_dynamics", "viz.chart")
USES = {
    "calculates_by_itself": "a story may calculate this step by itself, without the person pressing Run. Only after its code was read for this: no Python, SQL or script from the file, no address, no file",
    "refresh": "may be part of the steps that fetch newer figures for a table",
    "reads_a_source": "reads a file or an address",
    "picture": "draws something that a story can show",
    "spread": "runs a model many times and gives the spread",
    "keeps_texts": "changes no text in the columns it hands on",
    "reshapes": "moves or picks values, but calculates none",
}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def dumps(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":"))


def folders():
    """In the order of app.order; a step type without it comes after the others, by name."""
    found = [(read(p).get("app", {}).get("order", 10 ** 6), p.parent.name, p.parent) for p in (APP / "steps").glob("*/step.json")]
    return [d for *_, d in sorted(found)]


def js(comment, lines):
    head = "\n".join(f"// {t}" if t else "//" for t in (*COPYRIGHT.split(" SPDX", 1)[:1], "SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial", "", *comment))
    return head + "\n" + "\n".join(lines) + "\n"


def manifest():
    mounts = []
    for p in sorted((APP / "python" / "qstudio").glob("*.py")):
        mounts.append({"dest": f"core/qstudio/{p.name}", "src": f"python/qstudio/{p.name}"})
    for p in sorted((APP / "steps" / "_shared").glob("*.py")):
        mounts.append({"dest": f"modules/{p.name}", "src": f"steps/_shared/{p.name}"})
    for d in folders():
        mounts += [{"dest": f"modules/{d.name}.{e}", "src": f"steps/{d.name}/step.{e}"} for e in ("json", "py")]
    return json.dumps({"_copyright": COPYRIGHT, "comment": "Written by app/tools/catalogue.py; do not edit. Python sources the compute Worker mounts into Pyodide: src is relative to the app folder, dest to /qstudio in the Worker.",
                       "path": ["core", "modules"], "mounts": mounts}, indent=2) + "\n"


def info():
    steps = [(d.name, read(d / "step.json")) for d in folders()]
    coded = [(n, s["id"]) for n, s in steps if (APP / "steps" / n / "columns.js").is_file()]
    return js(["Written by app/tools/catalogue.py from steps/*/step.json; do not edit."],
              [f'import * as {n} from "./{n}/columns.js";' for n, _ in coded]
              + ["export const INFO = {"] + [f'  {dumps(s["id"])}: {dumps(s.get("app", {}))},' for _, s in steps] + ["};"]
              + ["// The step types that explain their formulas (explain.json).", f'export const EXPLAINED = {dumps([s["id"] for n, s in steps if (APP / "steps" / n / "explain.json").is_file()])};']
              + ["// The columns of a step type that needs code for them.", f'export const COLUMNS = {{ {", ".join(f"{dumps(i)}: {n}" for n, i in coded)} }};'])


def words():
    out = []
    for lang in LANGUAGES:
        parts = {"step_words": {}, "add_words": {}, "step_options": {}}
        for d in folders():
            step, w = read(d / "step.json")["id"], read(d / f"words.{lang}.json")
            for key, name in (("names", "step_words"), ("add", "add_words")):
                if w.get(key):
                    parts[name][step] = w[key]
            for setting, choices in w.get("choices", {}).items():
                parts["step_options"][f"{step}.{setting}"] = choices
        out.append(f"  {lang}: {{")
        for name, items in parts.items():
            out += [f"    {name}: {{", *(f"      {dumps(k)}: {dumps(v)}," for k, v in items.items()), "    },"]
        out.append("  },")
    return js(["Written by app/tools/catalogue.py from steps/*/words.<language>.json; do not edit."], ["export const STEP_WORDS = {", *out, "};"])


def used_by():
    """{step type: [recipe]}"""
    out = {}
    for p in sorted((APP / "recipes").glob("*/recipe.qbuild")):
        r = read(p)
        for m in dict.fromkeys(re.findall(r'"module": ?"([a-z0-9_.]+)"', json.dumps(r))):
            out.setdefault(m, []).append(r["id"])
    return out


def category_texts():
    """What is in each category, in the words of the app (workspace/catalog.js)."""
    text = (APP / "workspace" / "catalog.js").read_text(encoding="utf-8")
    return dict(re.findall(r'\{ id: "(\w+)", title: "[^"]*", text: "([^"]*)"', text))


def readme():
    """The page for people who look for a step type; steps/GUIDE.md is for who makes one."""
    recipes, texts, by, all_steps = used_by(), category_texts(), {}, {}
    for d in folders():
        s = read(d / "step.json")
        by.setdefault(s["app"]["category"], []).append((s["title"], d.name, s))
        all_steps[s["id"]] = (s["title"], d.name, s)
    link = lambda t, name: f"[{t}]({name}/help.md)"
    does = lambda s: s.get("summary") or s["description"].split(". ")[0]
    anchor = lambda title: re.sub(r"[^a-z0-9 -]", "", title.lower()).replace(" ", "-")
    out = [f"<!-- {COPYRIGHT} -->", "<!-- Written by app/tools/catalogue.py; do not edit. -->", "# The step types", "",
           "A model in Quopt Studio is a row of steps. Each step does one thing with a table: read it, change it, calculate with it or draw it. "
           f"There are {len(all_steps)} types of step. You do not have to know them all.", "",
           "**In the app** you find the same list under *New step* on the *Pipeline* page, with a search box. The ⓘ of a step opens its page. "
           "Click a name below to read that page here: what the step does, the theory in plain words, an example and the pitfalls.", "",
           "## Start with these", "", "Many models need no more than these.", "", "| Step type | What it does |", "|---|---|"]
    for i in STARTERS:
        t, name, s = all_steps[i]
        out.append(f"| {link(t, name)} | {does(s)} |")
    out += ["", "## Find a step type", "", "| I am looking for | What is in it | Types |", "|---|---|---|"]
    out += [f"| [{title}](#{anchor(title)}) | {texts[cat]} | {len(by[cat])} |" for cat, title in CATEGORIES.items() if by.get(cat)]
    for cat, title in CATEGORIES.items():
        if not by.get(cat):
            continue
        out += ["", f"### {title}", "", "| Step type | What it does | Name in a model file |", "|---|---|---|"]
        out += [f"| {link(t, name)} | {does(s)} | `{s['id']}` |" for t, name, s in sorted(by[cat], key=lambda x: x[0].lower())]
        out += ["", "[Back to the list](#find-a-step-type)"]
    out += ["", "## For developers", "", "Every step type is one folder here. [GUIDE.md](GUIDE.md) says what is in it and how to add one.", "",
            "**What `uses` in `step.json` can hold:**", "", *(f"- `{k}`: {v}." for k, v in USES.items()), "",
            "**The step types that the build recipes use:**", "", "| Step type | Recipes |", "|---|---|"]
    out += [f"| `{i}` | {', '.join(recipes[i])} |" for i in sorted(all_steps) if recipes.get(i)]
    return "\n".join(out) + "\n"


def recipe_index():
    files = sorted((read(p).get("order", 10 ** 6), p.parent.name) for p in (APP / "recipes").glob("*/recipe.qbuild"))
    return json.dumps({"_copyright": COPYRIGHT, "comment": "Written by app/tools/catalogue.py; do not edit.", "recipes": [f"{n}/recipe.qbuild" for _, n in files]}, ensure_ascii=False, indent=2) + "\n"


def sources():
    return sorted((read(p) for p in (APP / "sources").glob("*/source.json")), key=lambda s: (s.get("order", 10 ** 6), s["id"]))


def source_list():
    """The catalogue of the Add data wizard, as one file."""
    top = read(APP / "sources" / "_catalogue.json")
    lines = [dumps({k: v for k, v in s.items() if k not in ("_copyright", "order", "connector", "terms")}) for s in sources()]
    comment = "Written by app/tools/catalogue.py from sources/*/source.json; do not edit. " + top["comment"]
    head = ",\n".join(f"{dumps(k)}:{dumps(v)}" for k, v in {**top, "comment": comment}.items())
    return "{" + head + ',\n"sources":[\n' + ",\n".join(lines) + "\n]}\n"


def source_info():
    kinds, rules, terms = {}, [], {}
    for s in sorted((s for s in sources() if "connector" in s), key=lambda s: s["connector"].get("order", 10 ** 6)):
        c = {k: v for k, v in s["connector"].items() if k not in ("type", "code", "order", "why")}
        kinds.setdefault(s["connector"]["type"], []).append((s["connector"]["code"], c))
        if (APP / "sources" / s["id"] / "rules.js").is_file():
            rules.append((s["id"], s["connector"]["code"]))
    for s in sources():
        if "terms" in s:
            terms[s["adapter"]] = s["terms"]
    out = [f'import * as {i} from "./{i}/rules.js";' for i, _ in rules] + ["// {type of connector: {code: what it needs}}", "export const CONNECTED = {"]
    for t, items in sorted(kinds.items()):
        out += [f"  {t}: {{", *(f"    {code}: {dumps(c)}," for code, c in items), "  },"]
    out += ["};", "// What a source does in its own way, as code.", f"export const RULES = {{ {', '.join(f'{c}: {i}' for i, c in rules)} }};",
            "// Terms of the publisher, by adapter.", "export const TERMS = {", *(f"  {dumps(a)}: {dumps(t)}," for a, t in terms.items()), "};"]
    return js(["Written by app/tools/catalogue.py from sources/*/source.json; do not edit."], out)


def connectors():
    names = [p.stem for p in sorted((APP / "connectors").glob("*.js")) if p.stem not in ("index", "common")]
    return js(["Written by app/tools/catalogue.py; do not edit. One connector per kind of interface."],
              [f'import {{ {n} }} from "./{n}.js";' for n in names] + [f"export const KINDS = {{ {', '.join(names)} }};"])


FILES = {"python/manifest.json": manifest, "data/sources.json": source_list, "sources/info.js": source_info, "connectors/index.js": connectors, "recipes/index.json": recipe_index, "steps/info.js": info, "steps/words.js": words, "steps/README.md": readme}


def new(step, title):
    """A folder with every file a step type needs; the tests say what is still to be filled in."""
    if not re.fullmatch(r"[a-z]+\.[a-z][a-z0-9_]*", step):
        raise SystemExit("a step type is named like data.my_step: a group, a dot and small letters")
    name = step.replace(".", "_")
    d = APP / "steps" / name
    if d.exists():
        raise SystemExit(f"{d} exists already")
    d.mkdir()
    definition = {"_copyright": COPYRIGHT, "schema_version": "0.1", "id": step, "version": "1.0.0", "title": title, "summary": "TODO", "description": "TODO", "aliases": [], "kind": "blocks",
                  "mergeable": False, "origin": "builtin", "inputs": [{"name": "data", "type": "dataset"}], "outputs": [{"name": "data", "type": "dataset", "description": "TODO"}],
                  "params": {"type": "object", "properties": {}, "additionalProperties": False}, "implementation": {"language": "python", "entry": name},
                  "app": {"category": "TODO", "main": [], "names": {}, "columns": {"keeps": True}}}
    (d / "step.json").write_text(json.dumps(definition, indent=2) + "\n", encoding="utf-8", newline="\n")
    licence = "".join(line for line in (APP / "tools" / "catalogue.py").read_text(encoding="utf-8").splitlines(True)[:13])
    (d / "step.py").write_text(licence + f'"""{title}: TODO (blocks, see qstudio/rows.py)."""\n\n\nasync def run(params, ctx, inputs):\n    async for b in inputs["data"]:\n        yield "data", b\n', encoding="utf-8", newline="\n")
    (d / "help.md").write_text(f"<!-- {COPYRIGHT} -->\n# {title}\n\nTODO\n", encoding="utf-8", newline="\n")
    for lang in LANGUAGES:
        (d / f"words.{lang}.json").write_text(json.dumps({"_copyright": COPYRIGHT, "add": [], "try": ["TODO"]}, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"{d}: fill in every TODO, then run this tool and the tests")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--check", action="store_true", help="write nothing; exit code 1 when a file is out of date")
    ap.add_argument("--new", nargs=2, metavar=("TYPE", "TITLE"), help="make the folder of a new step type")
    a = ap.parse_args()
    if a.new:
        return new(*a.new)
    old = []
    for name, make in FILES.items():
        path, text = APP / name, make()
        if path.is_file() and path.read_text(encoding="utf-8") == text:
            continue
        old.append(name)
        if not a.check:
            path.write_text(text, encoding="utf-8", newline="\n")
    print(f"{'out of date' if a.check else 'written'}: {', '.join(old)}" if old else "up to date")
    if a.check and old:
        print("run python3 app/tools/catalogue.py")
        return 1


if __name__ == "__main__":
    sys.exit(main())
