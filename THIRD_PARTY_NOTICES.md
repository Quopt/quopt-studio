<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. This list is Quopt's; each part named below keeps its own licence. -->
# Third-party notices

Quopt Studio is dual licensed (see [LICENSING.md](LICENSING.md)). The parts below are made by others. They keep their own licences and are **not** relicensed by Quopt. The full licence texts are in [licenses/](licenses/). The machine-readable list is [licenses/third_party.json](licenses/third_party.json); `python python/tools/check_licenses.py` checks it against the policy in [ADR-0025](Docs/02-adr/ADR-0025_dependency_license_policy.md).

Pyodide, WebLLM, the model libraries and the language models are not in the source repository. `python app/tools/fetch_vendor.py` downloads them into `vendor/`. Whoever distributes a build that includes `vendor/` must ship this file and the `licenses/` folder with it.

## Software in the browser app

| Component | Version | Licence | Source | Licence text |
|---|---|---|---|---|
| Pyodide | 314.0.8 | MPL-2.0 | https://github.com/pyodide/pyodide | [MPL-2.0.txt](licenses/MPL-2.0.txt) |
| CPython standard library (in Pyodide) | 3.14 | PSF-2.0 | https://www.python.org | [Python-PSF-2.0.txt](licenses/Python-PSF-2.0.txt) |
| NumPy | 2.4.6 | BSD-3-Clause | https://numpy.org | [numpy-LICENSE.txt](licenses/numpy-LICENSE.txt) |
| DuckDB | 1.5.1 | MIT | https://duckdb.org | [duckdb-LICENSE.txt](licenses/duckdb-LICENSE.txt) |
| SciPy | 1.18.0 | BSD-3-Clause | https://scipy.org | [scipy-LICENSE.txt](licenses/scipy-LICENSE.txt) |
| statsmodels | 0.14.6 | BSD-3-Clause | https://www.statsmodels.org | [statsmodels-LICENSE.txt](licenses/statsmodels-LICENSE.txt) |
| pandas | 3.0.2 | BSD-3-Clause | https://pandas.pydata.org | [pandas-LICENSE.txt](licenses/pandas-LICENSE.txt) |
| patsy | 1.0.2 | BSD-2-Clause | https://github.com/pydata/patsy | [patsy-LICENSE.txt](licenses/patsy-LICENSE.txt) |
| packaging | 26.1 | BSD-2-Clause | https://github.com/pypa/packaging | [packaging-LICENSE.txt](licenses/packaging-LICENSE.txt) |
| scikit-learn | 1.8.0 | BSD-3-Clause (bundles array-api-compat and array-api-extra, MIT) | https://scikit-learn.org | [scikit-learn-LICENSE.txt](licenses/scikit-learn-LICENSE.txt) |
| joblib | 1.5.3 | BSD-3-Clause | https://github.com/joblib/joblib | [joblib-LICENSE.txt](licenses/joblib-LICENSE.txt) |
| threadpoolctl | 3.6.0 | BSD-3-Clause | https://github.com/joblib/threadpoolctl | [threadpoolctl-LICENSE.txt](licenses/threadpoolctl-LICENSE.txt) |
| python-dateutil | 2.9.0.post0 | Apache-2.0 | https://github.com/dateutil/dateutil | [python-dateutil-LICENSE.txt](licenses/python-dateutil-LICENSE.txt) |
| pytz | 2026.1.post1 | MIT | https://pythonhosted.org/pytz | [pytz-LICENSE.txt](licenses/pytz-LICENSE.txt) |
| six | 1.17.0 | MIT | https://github.com/benjaminp/six | [six-LICENSE.txt](licenses/six-LICENSE.txt) |
| WebLLM | 0.2.89 | Apache-2.0 | https://github.com/mlc-ai/web-llm | [Apache-2.0.txt](licenses/Apache-2.0.txt) |
| MLC compiled model libraries | | Apache-2.0 | https://github.com/mlc-ai/binary-mlc-llm-libs | [Apache-2.0.txt](licenses/Apache-2.0.txt) |
| Literata (weight 600, Latin), for the logo | fontsource 5.3.1 | OFL-1.1 | https://github.com/googlefonts/literata | [Literata-OFL-1.1.txt](licenses/Literata-OFL-1.1.txt) |
| Fira Sans (weight 600, Latin), for the logo | fontsource 5.3.1 | OFL-1.1 | https://github.com/mozilla/Fira | [FiraSans-OFL-1.1.txt](licenses/FiraSans-OFL-1.1.txt) |

Pyodide is used unmodified, as a separate library: MPL-2.0 is a file-level licence, so it does not extend to Quopt Studio's own files. If Quopt ever changes a Pyodide file, that file stays under MPL-2.0 and its source must be published.

NumPy bundles some parts under other permissive licences (BSD-3-Clause, MIT, 0BSD, Apache-2.0). Their texts are inside the NumPy wheel, in `numpy-*.dist-info/licenses/`.

## Language models (assistant)

| Model | Licence | Made by |
|---|---|---|
| Qwen3 1.7B (q4f16 and q4f32) | Apache-2.0 | Qwen team, Alibaba Cloud; MLC conversion by mlc-ai |
| Qwen3 4B | Apache-2.0 | idem |
| Qwen3 8B | Apache-2.0 | idem |
| Qwen3.5 2B, 4B and 9B | Apache-2.0 | idem |
| Ministral 3 8B Instruct (2512, own build) | Apache-2.0 | Mistral AI. Modified by Quopt: quantized to 4 bits and compiled for WebGPU with patched mlc-llm and TVM (Apache-2.0), see vendor-builds/README.md. Not selectable yet. Mistral AI does not endorse these builds or Quopt Studio |
| Ministral 3 14B Instruct (2512, own build) | Apache-2.0 | idem, quantized to 3 bits |
| Mistral Small 3.2 24B Instruct (2506, own build) | Apache-2.0 | idem, quantized to 3 bits |

Licence text: [Apache-2.0.txt](licenses/Apache-2.0.txt). Models under a non-commercial or research licence (for example Qwen2.5-3B, Qwen Research License) are not allowed.

## Data

| Data | Licence | Source |
|---|---|---|
| CBS open data (dataset catalogue, example models) | CC BY 4.0 | Centraal Bureau voor de Statistiek, <https://www.cbs.nl>. Source: CBS |
| Eurostat (read over SDMX) | CC BY 4.0 | European Commission, Eurostat. Source: Eurostat |
| OECD Data Explorer (read over SDMX) | CC BY 4.0 | OECD. Source: OECD |
| ILOSTAT (read over SDMX) | CC BY 4.0 | International Labour Organization. Source: ILOSTAT |
| ECB Data Portal (read over SDMX) | reuse with attribution, also commercial | European Central Bank. Source: ECB |
| World Bank Open Data (Indicators API, and indicator titles in the search index) | CC BY 4.0 (some indicators CC BY 3.0 IGO) | World Bank, <https://data.worldbank.org>. Source: World Bank |
| Our World in Data (charts read as CSV, and chart titles in the search index) | CC BY 4.0; the original figures keep their makers' licence, which the app reads per chart | Global Change Data Lab, <https://ourworldindata.org>. Source: the makers named with the chart, processed by Our World in Data |
| ABS Data API (read over SDMX) | CC BY 4.0 | Australian Bureau of Statistics. Source: ABS |
| Statistics Norway StatBank (read as JSON-stat) | CC BY 4.0 | Statistisk sentralbyrå. Source: Statistics Norway |
| Statistics Denmark StatBank (read as JSON-stat) | CC BY 4.0 | Danmarks Statistik. Source: Statistics Denmark; processed figures: own calculations based on data from Statistics Denmark |
| Statistics Sweden Statistical Database (read as JSON-stat) | CC0 1.0 | Statistiska centralbyrån. Source: Statistics Sweden |
| CSO Ireland PxStat (read as JSON-stat) | CC BY 4.0 | Central Statistics Office. Source: CSO Ireland |
| palmerpenguins: Palmer Archipelago penguin measurements (models/penguins.qs) | CC0 1.0 | Horst, Hill & Gorman (2020); Gorman, Williams & Fraser (2014); Palmer Station LTER |
| UCI Machine Learning Repository data sets: Iris, Wine, Breast Cancer Wisconsin (Diagnostic) and Challenger USA Space Shuttle O-Ring (teaching models in models/datascience and models/engineering) | CC BY 4.0 | UCI Machine Learning Repository; Fisher (1936); Aeberhard & Forina (1992); Wolberg, Mangasarian, Street & Street (1995); Draper (1993) |
| NOAA GML Mauna Loa CO2 annual means (models/earth/mauna-loa-co2.qs) | CC BY 4.0 (Scripps); public domain (NOAA) | NOAA Global Monitoring Laboratory (Lan, Tans & Thoning); Scripps CO2 Program (C. D. Keeling) |
| NASA GISS GISTEMP v4 global temperature anomalies (models/earth/global-temperature.qs) | public domain (US government work) | GISTEMP Team, NASA Goddard Institute for Space Studies |
| Classic published tables in the teaching models (Bortkiewicz 1898, Student 1908, Darwin 1876, Mendel 1866, Snow 1855, Bickel et al. 1975, Ebbinghaus 1885 and textbook examples) | facts, no licence needed; the old works are public domain | The publication named in each data entry |
| CBS Gebiedsindelingen (generalised boundaries): municipalities, provinces and COROP areas 2024–2026 (app/geo, for Map by region) | CC BY 4.0 | Statistics Netherlands (CBS), via PDOK. Boundaries: CBS |
| Natural Earth Admin 0 countries: Europe and the world (app/geo/country_*.json, for Map by region) | public domain | Natural Earth, naturalearthdata.com |
| Eurostat renewable energy share 2023 (nrg_ind_ren) and World Bank life expectancy 2022 (SP.DYN.LE00.IN) in models/showcase/chart-showcase.qs | CC BY 4.0 | Eurostat; World Bank, World Development Indicators |
| World3 model data (in `models/world3.qs`) | facts, no licence needed | Meadows et al., *The Limits to Growth* (1972); *Dynamics of Growth in a Finite World* (1974) |

Quopt Studio rebuilds World3 itself. The model's parameters, tables and initial values are facts. No code of any other World3 implementation is used. The lookup-table points were read from the data file of PyWorld3 1.1 (`functions_table_world3.json`); they are the numbers of the published model, not code.

## Test side only (not part of the app)

| Component | Licence | Use |
|---|---|---|
| pytest | MIT | runs the Python tests |
| CBS open data | CC BY 4.0 | test data in `test/data/` and `test/fixtures/cbs.qs`; source: Centraal Bureau voor de Statistiek |
| PyWorld3 | CeCILL-2.1 | black-box reference for the World3 tests, private workspace only, never in the app or the public repository |
