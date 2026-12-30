<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Read OData source

*Module `io.odata_source`. Open data services that speak OData.*

## What this step does

It reads the answer of an OData service into a table. Many governments publish their data this way: municipalities, provinces, water boards, CBS and services abroad. Add the service address on the Data page; an address with `/odata/` in it is read page by page (the page adds `#odata`), and all pages are kept as one file on this computer. For CBS tables the CBS search on the Data page is easier: it also gives the names of the codes.

## The theory

### OData basics

OData is a standard way to offer tables over the web (OASIS). A service has **entity sets** (tables); the address of an entity set returns its records as JSON, in OData v4 under `value`, in the older v2 under `d.results`. Each record can carry annotations such as `@odata.etag` or `__metadata`; the step leaves them out.

### $filter and $select

The address can ask the service for less: `$filter=Perioden eq '2024JJ00'` keeps matching records, `$select=Perioden,Waarde` keeps fields, `$top=1000` limits the count. Filtering at the service is faster than fetching everything and filtering afterwards, and some services refuse very large answers. The step's *select* keeps fields after reading, for services that do not support `$select`.

### Paging

A service sends a page of records and a next link (`@odata.nextLink` in v4, `__next` in v2). The page follows it until the last page, on the same host only, up to 500 pages.

## Worked example

The v4 answer `{"value": [{"@odata.etag": "W/1", "Id": 1, "Perioden": "2024JJ00", "Waarde": 17.5}, {"Id": 2, "Perioden": "2025JJ00", "Waarde": null}]}` gives two rows with Id, Perioden and Waarde; Waarde is 17.5 and empty; the etag is left out. The v2 answer `{"d": {"results": [{"__metadata": {"uri": "…"}, "Code": "GM0363", "Inwoners": 931298}]}}` gives one row with Code and Inwoners.

## How to read the output

- One row per record, one column per field; nested objects become columns such as `Adres.Plaats`.
- Codes stay codes (GM0363, 2024JJ00): join a code list to get names.

## Large files

The records are read one by one. What does not fit in memory goes to temporary storage in the browser, which is emptied after the run. The page fetches at most 500 pages of a service.

## Pitfalls

- Without `$filter` a large service can mean many pages; narrow the address first.
- Field names are case-sensitive in `$filter` and `$select`.
- The host must be a trusted data host (Settings → Data hosts) and must allow web pages to read it (CORS).

## References

- OASIS (2020). *OData Version 4.01. Part 1: Protocol* and *Part 2: URL Conventions*. https://www.odata.org/documentation/
- OASIS (2020). *OData JSON Format Version 4.01*.
- CBS. *CBS open data: OData v4*. https://www.cbs.nl/nl-nl/onze-diensten/open-data
