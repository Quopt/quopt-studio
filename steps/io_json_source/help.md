<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read JSON or web API

*Module `io.json_source`. JSON files and web APIs into a table.*

## What this step does

It reads a JSON document and makes a table with one row per record. The document can be a file in the workspace, a file added from your computer, or the address of a web API. Add it on the Data page like any other source; an address ending in `.json` is read with this step. For an API that sends its answer in pages, end the address with `#json-pages`: the page then follows the next links and keeps all pages as one file.

## The theory

### JSON structure

JSON has objects (`{"name": "Utrecht", "inhabitants": 361966}`), lists (`[1, 2, 3]`), text, numbers, true/false and null, nested as deep as the author likes. A table needs one list of records with the same fields. The step looks for that list: a top-level list, or the one list under a usual key such as `value`, `data`, `results`, `items` or `records`. If it guesses wrong, give the **record path**, for example `data.items`.

### Nested data and flattening

A field that holds an object becomes several columns: `{"geo": {"lat": 52.1, "lon": 5.1}}` gives `geo.lat` and `geo.lon`. A list of plain values becomes text joined with "; ". Deeper structures (lists of objects) stay as JSON text; read them with a second JSON source or a code step if you need them. A column whose values are all numbers is a number column; true/false become the text "true"/"false". JSON lines (one object per line) are read too.

### APIs, paging and rate limits

Web APIs answer a request with a page of records and a link to the next page (`next`, `links.next`, `next_page_url`, `paging.next` …). The page follows those links, on the same host only, up to 500 pages. Many APIs limit how often you may ask; a source is fetched once and kept on this computer until you refresh it.

### Trusted hosts

The browser may only contact hosts on the list of trusted data hosts, plus hosts you add under Settings → Data hosts (ADR-0022). An API that does not allow web pages to read it (no CORS) cannot be read directly: download the answer and drop the file on the Data page.

## Worked example

The answer `{"meta": {"count": 2}, "data": [{"id": 1, "name": "Ams", "geo": {"lat": 52.37, "lon": 4.9}, "tags": ["a", "b"]}, {"id": 2, "name": "Rdm", "geo": {"lat": 51.92, "lon": 4.48}, "tags": []}]}` gives two rows with the columns id, name, geo.lat, geo.lon and tags; tags is "a; b" in the first row and empty in the second. With record path `meta` the table is one row with count = 2.

## How to read the output

- One row per record; the columns in the order the fields first appear.
- A field missing in some records is empty there.
- The row count is in the step's report.

## Large files

A list of records is read record by record, and only the found columns are kept. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. There is no limit on the number of records or columns. A file with an unusual structure, where the list cannot be recognised while reading, is read whole.

## Pitfalls

- An API can change its answer at any time: note the date you fetched it.
- More than 500 different fields usually means the record path points too high in the document.
- Numbers sent as text ("12.5") stay text: change the type with *Change column types*.
- Keys, tokens and passwords do not belong in an address stored in a model file.

## References

- Bray, T. (Ed.) (2017). *The JavaScript Object Notation (JSON) data interchange format* (RFC 8259). IETF.
- Nottingham, M. (2017). *Web linking* (RFC 8288). IETF.
- JSON Lines. https://jsonlines.org/
