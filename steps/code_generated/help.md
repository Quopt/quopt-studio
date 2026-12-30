<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Build step with assistant

*Module `code.generated`. A step the assistant writes for a need no form covers.*

## What this step does

Sometimes no step does what you need: a special recoding, an indicator with its own formula. Ask the assistant; it writes a short Python step with a sentence that says what it does, and adds it to the pipeline. The step does not run yet. You read the code in the step pane, check it against the description, and press **Approve code**. Only then does it run, and only on this computer.

## The theory

### How generated code is checked

The assistant writes code with the tool write_code_step. The page adds it as this step, unapproved. When the pipeline runs, an unapproved step stops the run with a message. As with *Run Python code*, the step can import only a short list of calculation packages. This stops mistakes, not code that is meant to do harm: such code may still reach files that the browser keeps for this site, or the network. Your own reading is the protection, so approve only code that you understand. `print` goes to the step's notes. The input tables arrive as `data` (and `data2` … `data5`), dicts of columns; the code sets `result` to a dict of columns or a list of rows.

### Why approval is required

Code can do more than calculate, and a wrong calculation can look right. A person must read it before it runs (ADR-0013). The page stores the approval as the SHA-256 fingerprint of the exact code in this browser: any change needs a new approval, a model file cannot carry an approval, and an assistant cannot approve for you.

### When to turn a generated step into a built-in one

A generated step is fine for one model. When the same need comes back, or others need it too, it deserves a built-in step with a form, tests against a reference and an explanation page: ask the developers.

## Worked example

Asked for "the income in thousands, rounded to one decimal", the assistant writes the description "income divided by 1,000, one decimal" and the code `result = {'region': data['region'], 'income_k': np.round(data['income'] / 1000, 1)}`. The first run stops: the step is not approved. After reading the code and pressing Approve code, the run gives the new column. Code that imports `os` is refused by the fence even when approved.

## How to read the output

- **data**: the table the code put in `result`.
- The step's notes hold anything the code printed and the run's messages.
- read_step shows the result to the assistant after the run.

## Large files

**This step does not support large files in blocks.** The code gets its tables whole, because it may do anything with them: look at the last row first, or compare every row with all others. The app cannot know in advance that a block at a time would give the same answer. There is no fixed limit: it tries until the memory of the browser is full (4 GB for one Python Worker) and then stops with a message. Make the table smaller before this step, with *Filter rows and columns*, *Group and aggregate* or *Select and rename columns*, or use an ordinary step: those do read in blocks.

## Pitfalls

- Approve only code you understand; ask the assistant to explain any line you do not.
- The description is the assistant's claim, not a check: compare it with the code.
- A generated step has no tests: check its output on a few rows by hand.
- Changing the code (by you or the assistant) withdraws the approval.

## References

- Quopt Studio ADR-0013: code steps run only after approval.
- Pyodide (2025). *Pyodide documentation*. https://pyodide.org/
- Chen, M., et al. (2021). Evaluating large language models trained on code. *arXiv*, 2107.03374.
