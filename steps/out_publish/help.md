<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Publish model page

*Module `out.publish`. The model's results as a page for others.*

## What this step does

It builds a page with the results you choose (charts and tables), the main message, a word on uncertainty, the model's guided tour and the sources with their licences. You choose the audience: the public, colleagues or experts. The page is one HTML file: download it from the step pane and put it on a website, or send it round. With *include data* the tables are added in full as CSV downloads inside the page.

## The theory

### Communicating model results

Readers take away one message, so put it at the top in plain words (*summary*). Show few results, each with a caption that says what to see. For the public leave out method details; for colleagues add how it was computed and the sources; for experts add the steps and the result fingerprint, so they can reproduce the numbers.

### Uncertainty in public communication

A number without its uncertainty invites false precision. Say how certain the results are in words and ranges: "between 3 and 5 %, most likely 4 %", what was assumed, and what could change the picture (Spiegelhalter 2017; van der Bles et al. 2019). Readers do not trust results less when uncertainty is stated honestly; they trust them less when results later turn out wrong.

### Licences of published data

Publishing results is publishing derived data. Open data under CC BY may be republished with attribution: the page lists every source with its licence and attribution. Data without a named licence should not be included as downloads; the step tells which included data has no licence. Personal data never belongs on a public page.

## Worked example

A labour market model with a chart of unemployment and a table per region, audience colleagues, summary "Unemployment rises to 4.1 % in 2026 under the central scenario", uncertainty "between 3.7 and 4.6 % across the scenarios". The page shows the message, the chart and the table (first 20 rows), the uncertainty section, the tour, how it was computed, the sources with CBS's CC BY licence, and the note that Quopt Studio is experimental software.

## How to read the output

- **outline**: what the page will contain: title, audience, the items, tour, data and uncertainty text.
- In the step pane: the outline and the download button.
- The assistant reads the page with read_publication and downloads it with download_publication.

## Pitfalls

- The page shows the last run: run the pipeline again after changes.
- Check the licence of every source before you include data.
- A page is a snapshot: put the date and the model version in it (the page does this) and keep the model file.
- Charts lose their interaction in the file; describe what matters in the caption.

## References

- Spiegelhalter, D. (2017). Risk and uncertainty communication. *Annual Review of Statistics and Its Application*, 4, 31–60.
- van der Bles, A. M., van der Linden, S., Freeman, A. L. J., et al. (2019). Communicating uncertainty about facts, numbers and science. *Royal Society Open Science*, 6, 181870.
- Creative Commons (2013). *Attribution 4.0 International (CC BY 4.0)*. https://creativecommons.org/licenses/by/4.0/
