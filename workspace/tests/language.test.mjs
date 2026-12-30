// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
//
// node app/workspace/tests/language.test.mjs — code is language-neutral
// (ADR-0035): no Dutch words in .js or .py files outside the phrase packs
// (app/locales) and the reader of data saved before A6c (legacy-0.1.js).
// Tests may hold Dutch questions: they test the nl pack.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
// Words that are Dutch and not English, also not as part of a name we use.
export const DUTCH = ["waarom", "rijen", "eerste", "bovenste", "voorbeeld", "bekijk", "gegevens", "samenvat\\w*", "overzicht", "beschrijf", "kolommen",
  "variabelen?", "verklaa?r\\w*", "uitleg", "toon", "teken", "grafiek\\w*", "staaf", "staven", "verwijder", "antwoord\\w*", "vragen", "herstel",
  "exporteer", "resultaat", "bestand", "donker", "tekstmodus", "logboek", "draai\\w*", "lussen", "oorzaken", "stap", "stappen", "tekst",
  "hoeveel", "welke", "gemiddelde", "hetzelfde", "dezelfde", "voeg", "zoals", "deze", "niet", "wat", "het", "een", "waar", "jaar", "plaats",
  "groep", "voor", "naar", "alle", "maak", "geef", "laat", "ook", "lus", "naam", "dus", "zijn", "wordt", "worden", "omdat", "maar"];
const RE = new RegExp(`(?<![\\w-])(?:${DUTCH.join("|")})(?![\\w-])`, "i");
const SKIP = new Set(["vendor", "node_modules", "locales", "tests", "_retired", "__pycache__"]);
const PACK = new Set(["app/steps/words.js"]); // made from steps/*/words.<language>.json: part of the phrase packs
const ALLOW = new Set(["app/llm/legacy-0.1.js"]);

function* files(dir, exts) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (!SKIP.has(n)) yield* files(p, exts); }
    else if (exts.some((e) => n.endsWith(e))) yield p;
  }
}
const hits = [];
for (const [dir, exts] of [["app", [".js"]], ["app/python/qstudio", [".py"]]]) {
  for (const f of files(join(root, dir), exts)) {
    const rel = relative(root, f).split(sep).join("/");
    if (ALLOW.has(rel) || PACK.has(rel)) continue;
    readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      const m = RE.exec(line);
      if (m) hits.push(`${rel}:${i + 1}: "${m[0]}" in ${line.trim().slice(0, 110)}`);
    });
  }
}
assert.deepEqual(hits, [], `Dutch words in code; move them to a phrase pack (app/locales):\n${hits.join("\n")}`);
console.log("language: no Dutch words in app/*.js or python/qstudio/*.py outside the phrase packs");
