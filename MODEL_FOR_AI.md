<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Make your model easy for the AI assistant

The assistant in Quopt Studio answers questions about your model. It does not know what you meant; it reads the names you gave. Clear names and a tidy model give it a better chance, and they help people too. We have measured little of this advice yet; most of it follows from what the app shows the language model.

This page is for people who make a model by hand. Should an AI agent make the `.qs` file? Then use the [quopt-studio-agent-kit](https://github.com/Quopt/quopt-studio-agent-kit), and this page for the names.

**Short on time? Do these five things:**

1. Give every step a title that says what is in its table.
2. Start the title of a table that only feeds a chart with *Chart only:*.
3. Give columns names in plain words, with the unit.
4. Give each important figure a table of its own.
5. Ask your model ten questions of which you know the answer.

## What the assistant reads

For a question such as *What is the mean of y in set I?* the app gives the language model a short list of tables. The language model picks a table, a column and a calculation, and the app calculates. This is what such a list looks like. We wrote it for this page, with three tables of the example *Anscombe's quartet*; the real list of that example is much longer.

```
Table 1: “Anscombe's quartet” (44 rows)
  - set (text: I, II, III, IV)
  - x (number, 4 to 19)
  - y (number, 3.1 to 12.74)
Table 2: “Only set I” (98 rows)
  - set (text: I)
  - x (number, 3 to 20)
  - y (number, 4.26 to 13.002)
  - size (number, 1 to 100)
Table 3: “Mean and spread per set” (4 rows)
  - set (text: I, II, III, IV)
  - mean_x (number, 9 to 9)
  - mean_y (number, 7.5 to 7.5009)
  - n (number, 11 to 11)
```

So the language model sees titles, column names, the range of the numbers and a few values. It does not see your intention, the chart, or the description of the data.

Table 2 is a trap. It holds the eleven points of set I together with the small dots that draw the line in a chart. In our test the assistant calculated with that table and answered 8.61. The right answer is 7.50.

Two things went wrong. The title did not say that the table was for a chart. And the example has many such tables: they filled the list, so the column `y` of the real data was not in it. The remedy is a title that starts with *Chart only:*, see [below](#tables-and-steps).

The list has limits:

| What | Limit |
|---|---|
| Columns for one question, all tables together | 40; those whose name, title or values fit the words of the question come first |
| Title of a table | the first 70 characters |
| Readable name of a column | the first 60 characters |
| Values of a text column | at most 8, each cut at 28 characters |

Put the words that matter at the start of a title. With many tables, a column that you need can fall off the list.

## Tables and steps

**Say what is in the table, not what the step does.** The title of a step is the name of its table. Click a step in *Pipeline* to change it.

| Instead of | Write |
|---|---|
| Filter 2 | Orders above 100 euro |
| Group | Mean income per province |
| Join | Orders with their customer |

**Mark tables that only feed a chart.** Think of points and a line stacked together, invisible rows that set a scale, or a column with the size of the dots. Start their title with *Chart only:*, in English, also when your model is in another language.

| Instead of | Write |
|---|---|
| Only set I | Chart only: points and line of set I |
| Points and lines together | Chart only: points and lines of all sets |

From version 1.1.0 the app leaves these tables out when the assistant looks for a figure, unless the question gives the name of the table. The chart stays as it is. Only these words at the start work: with another new title the assistant still chose the wrong table in our test. With them, size S gave the right answer, 7.50. That was one question about one model, so test your own model too.

Do this for every step on the way to the chart, not only for the last one. Do not use it for a table with figures that people may ask about.

**Keep the number of tables small.** Every table with a column `y` competes for a place in the list. Remove steps that nothing uses, and do not make a copy of a table for each chart when one table will do. Use the words of a likely question in the title of the real data too.

**Give each important figure a table of its own.** For the mean per group, add a step that calculates it. You can then read and check the figure yourself, and use it in the story. It is no guarantee that the assistant uses it: the example above had such a table, *Mean and spread per set*, when the answer was wrong.

**Give two tables two different titles.** With *Result* and *Result (2)* the language model has to guess.

**Keep one kind of row in a table.** Do not put totals between the parts, or months between years. If you need both, make two tables. The app recognises a simple total row, but not every one.

**For questions about one thing, make one row per thing.** *What is the rent in Utrecht?* is easiest with a table that has one row per town and the name in a text column. Use the name that people use, not only a code.

## Columns

**Use plain words and the unit:** `rent_eur_per_month`, not `val1` or `RNT_M`. Without a unit nobody can see whether 12 is a number, a percentage or a thousand people.

**You cannot change the name? Add a readable name.** On the *Data* page, open the definition of the data and fill in *Readable name*, for example "Sunshine per day (kWh/m²)". *✦ Propose names* lets the assistant suggest some; you accept or refuse each one. Steps and formulas keep using the column's own name.

**A column that a step makes has no readable name.** Choose a good name in the step itself.

**Write values in words.** `female` and `male` can be found by a question; `1` and `2` cannot. The step *Recode values* changes codes into words.

**Name the unit of time as well:** `minute` or `time_min`, not only `time`. In our test a question with "at minute 10" went wrong because no column had that word in its name or label.

**Say which way a difference goes:** `female_minus_male`, not `difference`. The answer takes the sign of your step: when women earn 805 less, it says -805.

**Leave empty what is unknown.** A 0 or 999 for "not known" counts in every mean.

## The model as a whole

**Description** (*Model* page): start with what the model does. Without a language model, the app answers *What does this model do?* with the first two sentences. Notes about the maker or the licence come last.

**Description of the data:** say what one row is, which period it covers, the unit and what is missing. "One row per order in 2025. amount: euro, without VAT." The assistant reads the first 400 characters when it looks a table up. It does not stand in the short list above, so the title and the columns must be clear without it.

**Figures in the story:** write them as `{{means.mean_y | set = I | decimals 2}}` and not as typed numbers. Then they stay right after a new run. The app also uses the words around such a figure to find the table when somebody asks about it.

**Questions with answers:** the first three that you prepare for the notebook stand on *Home*, before those of the app. Use them for what a reader will want to know, and for what the figures do not show.

**Main result or main chart:** say which one counts.
- A model that calculates a table: name the table in the `.qs` file with `"assistant": { "main_result": "means.data" }`. The app uses it for questions such as *Which region has the highest income?*
- A simulation: choose *Main chart* on the *Model* page.

## Simulations

- Fill in `doc` and `units` for every variable in the table with equations. The app shows `doc` as the name of the variable, so keep it short: "World population". Only `pop` is a guess.
- Add other names that people use. Type `/review`, or put them in the file: `"assistant": { "aliases": { "inhabitants": "pop" } }`. Do this for other languages too.
- Give feedback loops a name, such as "more people, more births". The assistant uses it to explain why something grows.
- Give scenarios a title that says what is different: "Half the pollution after 1975", not "Scenario 2".

## Test it

1. Run the model.
2. Type `SHOW TABLES` in the command bar. You see the first tables with their title and columns, and then the names of the others. `DESCRIBE means` shows one table in full. Do you know from the title and the columns what is in it?
3. Ask ten questions of which you know the answer. Use the words of a reader, not the names of your columns. Include a figure of one row, a mean of a group, the highest and the lowest, and a why-question.
4. Ask one thing that the model does not know. The assistant should say so.
5. When the app calculated the figure, read the line under the answer: it names the table, the filter and the number of rows. Is it the wrong table? If it only feeds a chart, start its title with *Chart only:*. Otherwise make its title clearer or remove tables you do not need. Then ask again.

The size of the assistant matters too: a small language model needs clear names more than a large one. So test with the size that your readers will use.

## What names cannot do

Good names help, but they do not guarantee a right answer. The app checks that a figure comes from your tables, but a real figure can still be the answer to another question. Check every number that matters.
