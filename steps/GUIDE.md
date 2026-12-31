<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Make a step type

For developers. Looking for a step to use in a model? See [the step types](README.md).

Every step type is one folder here, and everything about it is in that folder. No other file keeps a list of step types.

| File | What it holds |
|---|---|
| `step.json` | The definition: title, description, inputs, outputs and settings (SPEC-001). The part `app` says how the app shows and uses it |
| `step.py` | The calculation |
| `help.md` | The page behind the ⓘ button |
| `words.en.json`, `words.nl.json` | What people call it: `names` for a step that is there, `add` for a new one, `choices` per setting, and `try`: sentences the app must understand |
| `explain.json` | Only for a step type whose formulas are written out for `/formula`, see below |
| `tests/example.json` | A small input with the result it must give, for a step type that gives the same result every time. `"close": 0.001` allows a larger difference (normally 0.000001) for a step that searches until it is near enough |
| `columns.js` | Only when needed: the columns that come out, where `step.json` cannot say it |

`_shared/` holds Python that several step types use.

## Change or add a step type

1. First see whether a setting of an existing step type, a recipe or a formula does it. A new step type is for what those cannot do.
2. `python3 app/tools/catalogue.py --new data.my_step "My step"` makes the folder. Fill in every `TODO`.
3. `python3 app/tools/catalogue.py` writes the lists that follow from the folders: `README.md`, `info.js`, `words.js` and `python/manifest.json`. Never edit those by hand. After a merge conflict in one of them, run the command again.
4. Run the tests. `app/workspace/tests/step-info.test.mjs` names what is missing. `python/tests/test_step_examples.py` calculates every `tests/example.json`.

When the results of a step type change, raise its `version` and keep existing models working (SPEC-001).

## The part `app` of `step.json`

| Field | Meaning |
|---|---|
| `order` | Which step type is taken when a question fits two of them equally well: the lower number. A new step type leaves it out and comes last |
| `category` | Where the catalogue shows it, one of the headings of [README.md](README.md) |
| `main` | The settings that come first in the form |
| `names` | Settings in plain words, where the general name in `workspace/step-options.js` does not fit |
| `choices` | Choices of a setting in plain words |
| `columns` | What comes out. `keeps`: every column of the table it reads. `adds`: new columns, `{name, type}`. `needs`: settings that must be filled in before the columns are known. `more_after_a_run`: it adds more than the settings tell |
| `seconds_per_million_rows` | Only for a slow step type: the first estimate of the time a run takes |
| `uses` | What it may be used for, see the end of [README.md](README.md#for-developers) |

In `adds` a name may hold settings: `{into}|{method=rank}_{column}` is the setting `into`, or else the method (`rank` when it is not set) and the column.

`columns.js` may have these functions. `out({p, s, c, cols, own, plus, find})` gives the columns after the step, from its settings `p` and the columns `c` it reads, or null when only a run can tell. `made(p)` names the columns it makes when it hands on the others. `from({p, s, column, back, has, input, out})` says where one column comes from.

## The formulas of a step type: `explain.json`

`/formula` shows how a model is calculated (ADR-0049). A step type takes part in two ways.

1. `step.py` writes down the totals its formulas start from: `write_down(ctx, lambda: {...})` in a step that reads its table at once, or a function `explain(state)` in a step that reads block by block. See `python/qstudio/calclog.py` and `stats_describe`. The log holds `parts`, each with a `name`, `at` (output and row of the result), `values` and perhaps `rows` (`FirstRows`: all rows up to 30, else the first 5). It must not grow with the number of rows.
2. `explain.json` holds the words and the formulas.

| Field | Meaning |
|---|---|
| `what`, `why` | What the step does and why in that way, for a reader who does not know the method |
| `one` | What a part is, such as `pair of columns` |
| `symbols` | Every name in the formulas: `text` says what it is, `show` how it is written (`mean_x` as `x̄`, `S_xy` with a subscript). Names that differ only in capitals are the same name |
| `given` | Values of the log that must equal a column of the result |
| `formulas` | In the order of the calculation: `title`, `say` (before the formula, in plain words), `math` (one or more, `name = formula`), `check` (the column of the result it must equal), `rows` (a table of rows worked out: heading, formula, total), `look` (a figure the computer looks up, such as a p-value), `note` |
| `reading` | The outcome in one or two sentences |
| `assumptions` | What the method takes for granted, and what it does not say |

Texts may hold `{setting}`, `{value}` and `{value percent}`. `when` picks a formula or a text by a setting or a value of the log. `python/tests/test_calculation_log.py` calculates every formula again and compares it with the result: add your step type to `STEPS`, with every setting that changes a formula.
