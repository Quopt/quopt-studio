<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# The data sources

Every public data source is one folder here. The catalogue of **Add data** shows them all. A source with a `connector` can be searched and read by the app; the others are links to a website.

| File | What it holds |
|---|---|
| `<id>/source.json` | The facts: name, maintainer, themes, licence, coverage, how often it changes, where to find it |
| `<id>/rules.js` | Only when needed: what the source does in its own way, as code |
| `_catalogue.json` | The themes, the kinds of maintainer, and the sources that are left out with the reason |

The other parts of `source.json`:

| Part | Meaning |
|---|---|
| `order` | The place in the catalogue; a new source leaves it out and comes last |
| `connector` | `type` and `code` make the `adapter` (`opendata:PSA`), which stands in saved models: never change it. `base` is the address the figures come from; it also stands in saved models. `kind` says which file in `app/connectors/` reads it. `why` is for the people who read this file; the app does not use it |
| `terms` | `own`: the terms of the publisher in plain words (`summary`, `must`, `not`, `url`), when it has no standard licence. `some`: a warning that a part of the data has other terms. `page`: where the publisher explains its licence |

## Connectors: `app/connectors/<kind>.js`

A connector reads one kind of interface, so several sources can share it: `ckan` serves the open data of Israel, Chile and Tunisia. It exports an object with the name of the file:

| Function | Gives |
|---|---|
| `search(o, words, io)` | the tables that fit the words: `[{id, label, updated?}]`. Or `list`, a fixed list, or neither: then the local index is searched |
| `table(o, id, io)` | `{title, updated?, licence?, vars, rows?}`: what a person can choose in a table |
| `rows(o, ref, io)` | `{columns, rows, version, titles?}`: the figures |
| `version(o, ref, io)` | what changes when the figures change; leave it out when the source does not say |

`o` is the `connector` part of `source.json`. `io` asks: `json(url)`, `text(url)`, `once(url)` for a long list, and `index()`. `common.js` holds what connectors share.

CBS, the World Bank, Our World in Data, SDMX (Eurostat, OECD, ECB, UNICEF, UAE) and JSON-stat (Norway, Sweden, Ireland) have code of their own in `app/workspace/`.

## Add a source

1. Check the licence: free to use, also commercially, at most with the source named (ADR-0025). Check that the browser may read it (CORS).
2. Make the folder with `source.json`. For a kind of interface that is there already, that is all the code there is.
3. Put its host in `data/trusted_hosts.json`, and its answers, shortened, in `workspace/tests/open-data-answers.mjs`.
4. `python3 app/tools/catalogue.py` writes `sources/info.js`, `data/sources.json` and `connectors/index.js`. Never edit those by hand.
5. Run the tests, and `node test/sources/offices.mjs` against the real source.
