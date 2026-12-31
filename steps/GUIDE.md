<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# The step types

Every step type is one folder here, and everything about it is in that folder. No other file keeps a list of step types.

| File | What it holds |
|---|---|
| `step.json` | The definition: title, description, inputs, outputs and settings (SPEC-001). The part `app` says how the app shows and uses it |
| `step.py` | The calculation |
| `help.md` | The page behind the ⓘ button |
| `words.en.json`, `words.nl.json` | What people call it: `names` for a step that is there, `add` for a new one, `choices` per setting, and `try`: sentences the app must understand |
| `tests/example.json` | A small input with the result it must give, for a step type that gives the same result every time. `"close": 0.001` allows a larger difference (normally 0.000001) for a step that searches until it is near enough |
| `columns.js` | Only when needed: the columns that come out, where `step.json` cannot say it |

`_shared/` holds Python that several step types use.

## Change or add a step type

1. First see whether a setting of an existing step type, a recipe or a formula does it. A new step type is for what those cannot do.
2. `python3 app/tools/catalogue.py --new data.my_step "My step"` makes the folder. Fill in every `TODO`.
3. `python3 app/tools/catalogue.py` writes the lists that follow from the folders: this page, `info.js`, `words.js` and `python/manifest.json`. Never edit those by hand. After a merge conflict in one of them, run the command again.
4. Run the tests. `app/workspace/tests/step-info.test.mjs` names what is missing. `python/tests/test_step_examples.py` calculates every `tests/example.json`.

When the results of a step type change, raise its `version` and keep existing models working (SPEC-001).

## The part `app` of `step.json`

| Field | Meaning |
|---|---|
| `order` | Which step type is taken when a question fits two of them equally well: the lower number. A new step type leaves it out and comes last |
| `category` | Where the catalogue shows it, one of the headings below |
| `main` | The settings that come first in the form |
| `names` | Settings in plain words, where the general name in `workspace/step-options.js` does not fit |
| `choices` | Choices of a setting in plain words |
| `columns` | What comes out. `keeps`: every column of the table it reads. `adds`: new columns, `{name, type}`. `needs`: settings that must be filled in before the columns are known. `more_after_a_run`: it adds more than the settings tell |
| `seconds_per_million_rows` | Only for a slow step type: the first estimate of the time a run takes |
| `uses` | What it may be used for, see below |

In `adds` a name may hold settings: `{into}|{method=rank}_{column}` is the setting `into`, or else the method (`rank` when it is not set) and the column.

`columns.js` may have these functions. `out({p, s, c, cols, own, plus, find})` gives the columns after the step, from its settings `p` and the columns `c` it reads, or null when only a run can tell. `made(p)` names the columns it makes when it hands on the others. `from({p, s, column, back, has, input, out})` says where one column comes from.
