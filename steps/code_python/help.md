<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Run Python code

*Module `code.python`. A step of your own: tables in, one table out, after your approval.*

## What this step does

When no form step does what you need, this step runs a short piece of Python. The connected tables come in as `data`, `data2` … `data5`: each a dict from column name to a NumPy array. Whatever you put in `result` goes out as the step's table: a dict of equally long columns, or a list of dicts, one per row. Number columns stay numbers; anything else becomes text. `print` writes to the step's notes.

```python
import numpy as np
share = data["income"] / data["income"].sum()
result = {"region": data["region"], "share": share}
```

## The theory

### Pipelines and pure functions

A good step is a pure function: the same tables in give the same table out, and nothing else changes. Then the pipeline can cache it, run it again, and show where a number came from. So a code step reads only its inputs, writes only `result`, and does not depend on the clock or on random numbers without a fixed seed (`np.random.default_rng(42)`).

### Why code steps need approval and a fence

A workflow made of form steps can only call steps that exist. Code can do anything the language allows, so it runs only after you have read it and pressed **Approve code** (ADR-0013). The approval is kept on this computer as a fingerprint (SHA-256) of the exact code; a changed character asks again. A model file that you receive cannot approve its own code, and the assistant cannot approve it for you.

The code runs in the compute Worker with a fence around it: `import` is limited to calculation packages (math, statistics, random, re, json, datetime, collections, itertools, functools, NumPy, SciPy, statsmodels, scikit-learn and a few more), and `open`, `eval`, `exec` and similar built-ins are gone. This stops mistakes, not code that is meant to do harm: such code may still reach files that the browser keeps for this site, or the network. Your own reading is the protection, so approve only code that you understand.

### Testing your own step

Start with a small input (*Keep first rows* before the step), print intermediate values, and compare the output with a hand calculation. Errors name the line of your code.

### Going through the code line by line

After the approval, *Go through the code line by line* runs the steps above and this one, and shows for every line which variables it made or changed, with the table that goes in and the one that comes out. When the code fails, it opens at the line that went wrong. *Back* and *Next line* walk through it. A line in a loop is shown its first twenty times. It changes nothing in what the code computes.

### The licence rule for packages

Only the packages that ship with the app can be imported; every one of them is on the licence list of the project (MIT, BSD, Apache-2.0 and similar).

## Worked example

Input: region North, South, North with income 100, 300, 100. The code above gives share 0.2, 0.6, 0.2: income 100 is 100 / 500 of the total. `result = [{"n": len(data["income"])}]` gives a table of one row with n = 3.

## How to read the output

- The output table is what the code put in `result`.
- Text written with `print` is in the step's notes (read_step shows them).
- "not approved on this computer" means: read the code in the step pane and press Approve code.

## Large files

**This step does not support large files in blocks.** The code gets its tables whole, because it may do anything with them: look at the last row first, or compare every row with all others. The app cannot know in advance that a block at a time would give the same answer. There is no fixed limit: it tries until the memory of the browser is full (4 GB for one Python Worker) and then stops with a message. Make the table smaller before this step, with *Filter rows and columns*, *Group and aggregate* or *Select and rename columns*, or use an ordinary step: those do read in blocks.

## Pitfalls

- A changed code needs a new approval, also after an undo or a merge.
- Columns of different lengths cannot form a table.
- Missing numbers are NaN in the arrays: use `np.nanmean` and friends.
- Very long loops run in the browser: prefer NumPy's whole-column operations.

## References

- Wilson, G., et al. (2017). Good enough practices in scientific computing. *PLOS Computational Biology*, 13(6), e1005510.
- Harris, C. R., et al. (2020). Array programming with NumPy. *Nature*, 585, 357–362.
- Quopt Studio. ADR-0013: code steps run only after approval.
