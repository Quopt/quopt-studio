<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Build report

*Module `out.report`. A written-up analysis as one HTML file (or a PDF) or Markdown.*

## What this step does

It writes the analysis up as a document you can send: the title, the question, the data with their licences and attribution, the method (the steps of the pipeline), the results you choose (tables, and charts and maps with their text line), your conclusions, the caveats and how to reproduce it. You choose the results in *items*: a step, which of its outputs, and a caption. The file is made in your browser from the last run; open the HTML file and print it to get a PDF. The *plain* template leaves out data, method, caveats and reproduction.

## The theory

### Writing up an analysis

A good write-up answers, in this order: what was the **question**; which **data** were used, from whom, for which period; what was **done** (the method); what came out (the **results**, with numbers and uncertainty); what it **means** (conclusions); and what it does **not** show (caveats: the limits of the data and the method). Readers who only read the question and the conclusions should not be misled.

### Reproducibility

Another person should get the same numbers from the same data. The report names the model, its version, the date and the fingerprint of the result: opening the model file and running it gives the same fingerprint when nothing changed. Data that change (a new StatLine release) give a different fingerprint, which is a reason to say which version you used.

### Citing sources

Data under CC BY require attribution: the report lists every data source the pipeline reads with its licence and the attribution text from the model's data entries. Cite the methods too: each step's ⓘ page ends with its references.

### Charts in a report

Every chart and map in the report comes with its text line ("Box plot. 80 values from…"), which serves readers who cannot see it and makes the main point explicit. Keep tables short: the report shows the first 50 rows.

## Worked example

A pipeline reads a survey, runs a linear regression of income on age and draws the distribution of income per region. A report step with the question "Do older people earn more?", the items *ols* (coefficients, caption "Model") and *dist* (its chart), the conclusion "Yes, about 8 euros per year of age" and the caveat "80 respondents, not weighted" gives a document with seven sections, the coefficient table and the box plots with their description.

## How to read the output

*outline*: per section and item what the report will contain. On the step's page: the outline and a button that downloads the file. The assistant reads the full text with the tool read_report.

## Pitfalls

- The report is built from the last run: run again after changing the pipeline.
- An item names a step id; when the step is renamed or removed, the report says so in its place.

## References

- American Psychological Association (2020). *Publication Manual of the APA* (7th ed.), chapter 3: Journal article reporting standards.
- Peng, R. D. (2011). Reproducible research in computational science. *Science*, 334(6060), 1226–1227.
- Creative Commons. *Recommended practices for attribution*. https://wiki.creativecommons.org/wiki/Recommended_practices_for_attribution
