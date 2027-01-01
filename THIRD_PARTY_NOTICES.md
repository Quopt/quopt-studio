<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. This list is Quopt's; each part named below keeps its own licence. -->
# Third-party notices

Quopt Studio is dual licensed (see [LICENSING.md](LICENSING.md)). The parts below are made by others. They keep their own licences and are **not** relicensed by Quopt. The full licence texts are in [licenses/](licenses/). The machine-readable list is [licenses/third_party.json](licenses/third_party.json). Quopt checks it against its policy for licences: only parts whose licence allows the dual licence.

Pyodide, WebLLM, LiteRT-LM, the model libraries and the language models are not in the source repository. `python app/tools/fetch_vendor.py` downloads them into `vendor/`. Whoever distributes a build that includes `vendor/` must ship this file and the `licenses/` folder with it.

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
| LiteRT-LM (@litert-lm/core) | 0.21.0 | Apache-2.0; its parts have their own licences | https://github.com/google-ai-edge/LiteRT-LM | [Apache-2.0.txt](licenses/Apache-2.0.txt), parts: [litert-lm-parts.txt](licenses/litert-lm-parts.txt) |
| LiteRT.js utils (@litertjs/utils) | 2.6.0 | Apache-2.0 | https://github.com/google-ai-edge/LiteRT | [Apache-2.0.txt](licenses/Apache-2.0.txt) |
| MapLibre GL JS (maplibre-gl) | 6.23.1 | BSD-3-Clause; its parts have their own licences | https://github.com/maplibre/maplibre-gl-js | [maplibre-gl-LICENSE.txt](licenses/maplibre-gl-LICENSE.txt), parts: [maplibre-gl-parts.txt](licenses/maplibre-gl-parts.txt) |
| MLC compiled model libraries | | Apache-2.0 | https://github.com/mlc-ai/binary-mlc-llm-libs | [Apache-2.0.txt](licenses/Apache-2.0.txt) |
| Literata (weight 600, Latin), for the logo and the opening page on GitHub Pages | fontsource 5.3.1 | OFL-1.1 | https://github.com/googlefonts/literata | [Literata-OFL-1.1.txt](licenses/Literata-OFL-1.1.txt) |
| Fira Sans (weights 400 and 600, Latin), for the logo and the opening page on GitHub Pages | fontsource 5.3.1 | OFL-1.1 | https://github.com/mozilla/Fira | [FiraSans-OFL-1.1.txt](licenses/FiraSans-OFL-1.1.txt) |

WebLLM's `lib/index.js` is modified by `app/tools/fetch_vendor.py` (Apache-2.0, section 4): every changed line is marked "Quopt Studio" in the file. The changes: smaller prefill chunks, the weights loaded onto the GPU while the rest downloads, and one GPU wait per shard instead of one per tensor.

Two files of LiteRT-LM, `dist/load.js` and `dist/litertlm_web.js`, are modified by `app/tools/fetch_vendor.py` (Apache-2.0, section 4): the import of `@litertjs/utils` is a path instead of a package name. The changed line is marked "Quopt Studio". LiteRT-LM's WebAssembly file is used as Google built it. Google ships no complete list of what is inside, so [litert-lm-parts.txt](licenses/litert-lm-parts.txt) lists the parts Quopt recognised from the file and the public source (2026-12-24), with their licence texts. Four of those licences are used for these parts only: Unicode-3.0 (character tables), the terms of Takuya Ooura's FFT package, MIT-0 (miniaudio) and Zlib (zlib).

Pyodide is used unmodified, as a separate library: MPL-2.0 is a file-level licence, so it does not extend to Quopt Studio's own files. If Quopt ever changes a Pyodide file, that file stays under MPL-2.0 and its source must be published.

NumPy bundles some parts under other permissive licences (BSD-3-Clause, MIT, 0BSD, Apache-2.0). Their texts are inside the NumPy wheel, in `numpy-*.dist-info/licenses/`.

## Language models (assistant)

| Model | Licence | Made by |
|---|---|---|
| Qwen3 1.7B (q4f16 and q4f32) | Apache-2.0 | Qwen team, Alibaba Cloud; MLC conversion by mlc-ai. Size XS until 2026-12-24; earlier installations may still hold it |
| Qwen3 4B | Apache-2.0 | idem. Size S until 2026-12-24; earlier installations may still hold it |
| Qwen3 8B | Apache-2.0 | idem. Size M until 2026-12-26; earlier installations may still hold it |
| Qwen3.5 2B, 4B and 9B | Apache-2.0 | idem. 9B was size L until 2026-12-24; earlier installations may still hold it |
| Gemma 4 E2B | Apache-2.0 | Google DeepMind; conversion for LiteRT-LM by litert-community. Google does not endorse Quopt Studio |
| Gemma 4 E4B | Apache-2.0 | idem |
| Gemma 4 12B | Apache-2.0 | idem |
| Ministral 3 8B Instruct (2512, own build) | Apache-2.0 | Mistral AI. Modified by Quopt: quantized to 4 bits and compiled for WebGPU with patched mlc-llm and TVM (Apache-2.0), see vendor-builds/README.md. Not selectable yet. Mistral AI does not endorse these builds or Quopt Studio |
| Ministral 3 14B Instruct (2512, own build) | Apache-2.0 | idem, quantized to 3 bits |
| Mistral Small 3.2 24B Instruct (2506, own build) | Apache-2.0 | idem, quantized to 3 bits |

Licence text: [Apache-2.0.txt](licenses/Apache-2.0.txt). Models under a non-commercial or research licence (for example Qwen2.5-3B, Qwen Research License) are not allowed.

## Data

| Data | Licence | Source |
|---|---|---|
| CBS open data (dataset catalogue, example models) | CC BY 4.0 | Centraal Bureau voor de Statistiek, <https://www.cbs.nl>. Source: CBS |
| RIVM map services (noise, air and nitrogen in models/advanced/noise-map-with-residents.qs) | Public domain | RIVM, Atlas Leefomgeving; RIVM, Grootschalige Depositiekaarten Nederland, <https://data.rivm.nl>. The heat stress layer: CBS, Natuurlijk Kapitaal, via RIVM, CC BY 4.0 |
| CBS areas with figures, via PDOK (the same model) | CC BY 4.0 | Centraal Bureau voor de Statistiek, via PDOK, <https://api.pdok.nl> |
| Eurostat (read over SDMX) | CC BY 4.0 | European Commission, Eurostat. Source: Eurostat |
| OECD Data Explorer (read over SDMX) | CC BY 4.0 | OECD. Source: OECD |
| ECB Data Portal (read over SDMX) | reuse with attribution, also commercial | European Central Bank. Source: ECB |
| World Bank Open Data (Indicators API, and indicator titles in the search index) | CC BY 4.0 (some indicators CC BY 3.0 IGO) | World Bank, <https://data.worldbank.org>. Source: World Bank |
| Our World in Data (charts read as CSV, and chart titles in the search index) | CC BY 4.0; the original figures keep their makers' licence, which the app reads per chart | Global Change Data Lab, <https://ourworldindata.org>. Source: the makers named with the chart, processed by Our World in Data |
| OpenFreeMap (background map): map tiles, names and places, read live and never stored | ODbL 1.0 (data), schema of OpenMapTiles CC BY 4.0 | OpenFreeMap © OpenMapTiles Data from © OpenStreetMap, <https://openfreemap.org>, <https://www.openstreetmap.org/copyright> |
| Statistics Norway StatBank (read as JSON-stat) | CC BY 4.0 | Statistisk sentralbyrå. Source: Statistics Norway |
| Statistics Sweden Statistical Database (read as JSON-stat) | CC0 1.0 | Statistiska centralbyrån. Source: Statistics Sweden |
| CSO Ireland PxStat (read as JSON-stat) | CC BY 4.0 | Central Statistics Office. Source: CSO Ireland |
| UNICEF Data | CC BY 3.0 IGO | UNICEF, <https://data.unicef.org> Terms: <https://data.unicef.org/legal/> |
| UAE statistics (FCSC) | CC BY 4.0 | Federal Competitiveness and Statistics Centre, <https://uaestat.fcsc.gov.ae> Terms: <https://opendata.fcsc.gov.ae/p/terms-of-use> |
| PSA OpenSTAT (Philippines) | CC BY 4.0 | Philippine Statistics Authority, <https://openstat.psa.gov.ph> Terms: <https://openstat.psa.gov.ph/Terms> |
| Geostat (Georgia) | Free use with the source named | National Statistics Office of Georgia, <https://www.geostat.ge> Terms: <https://geostat.ge/en/page/monacemta-gamoyenebis-pirobebi> |
| Statistics Canada | Statistics Canada Open Licence | Statistics Canada, <https://www.statcan.gc.ca> Terms: <https://statcan.gc.ca/reference/licence> |
| Bank of Canada Valet | Free use with the source named | Bank of Canada, <https://www.bankofcanada.ca/valet/docs> Terms: <https://www.bankofcanada.ca/terms/> |
| data.gov.my (Malaysia) | CC BY 4.0 | Government of Malaysia, <https://data.gov.my> |
| data.gov.sg (Singapore) | Singapore Open Data Licence 1.0 | Government of Singapore, <https://data.gov.sg> Terms: <https://data.gov.sg/open-data-licence> |
| Israel Central Bureau of Statistics | Open licence of the Israel CBS | Israel Central Bureau of Statistics, <https://www.cbs.gov.il/en> Terms: <https://www.cbs.gov.il/en/Pages/Enduser-license.aspx> |
| UNHCR Refugee Data | CC BY 4.0 | UNHCR, <https://www.unhcr.org/refugee-statistics> Terms: <https://www.unhcr.org/terms-use-datasets> |
| NASA POWER | Public domain (US government) | NASA Langley Research Center, <https://power.larc.nasa.gov> |
| NOAA NCEI weather stations | Public domain (US government) | NOAA National Centers for Environmental Information, <https://www.ncei.noaa.gov> |
| USGS earthquake catalogue (also strong earthquakes since 2000 in models/advanced/aftershocks.qs, and the live list that models/advanced/earthquakes-now.qs reads) | Public domain (US government) | U.S. Geological Survey, <https://earthquake.usgs.gov> |
| US Treasury Fiscal Data | Public domain (US government) | U.S. Treasury, <https://fiscaldata.treasury.gov> |
| New York Fed reference rates | Free use with the source named | Federal Reserve Bank of New York, <https://www.newyorkfed.org/markets/reference-rates> Terms: <https://www.newyorkfed.org/privacy/termsofuse> |
| US Bureau of Labor Statistics (also wages in models/advanced/telecom-fraud.qs) | Public domain (US government) | U.S. Bureau of Labor Statistics, <https://www.bls.gov> |
| US Census Bureau, inhabitants per state 2020 (models/advanced/telecom-fraud.qs) | Public domain (US government) | US Census Bureau, <https://www.census.gov> |
| ACFE Report to the Nations: three figures on losses that come back (models/advanced/telecom-fraud.qs) | facts, no licence needed | Association of Certified Fraud Examiners, <https://www.acfe.com> |
| USGS elevation model of Majuro Atoll (models/advanced/sea-level-majuro.qs) | Public domain (US government) | US Geological Survey, <https://www.usgs.gov/data/one-meter-topobathymetric-digital-elevation-model-majuro-atoll-republic-marshall-islands-1944> |
| AHN, height map of the Netherlands (models/advanced/dike-breach-rotterdam.qs, models/advanced/flash-flood-geul.qs) | CC0 1.0 | Actueel Hoogtebestand Nederland, <https://www.ahn.nl> |
| Beeldmateriaal Nederland, aerial photo (models/advanced/dike-breach-rotterdam.qs, models/advanced/flash-flood-geul.qs) | CC BY 4.0, changed | Beeldmateriaal Nederland, <https://www.beeldmateriaal.nl>, through PDOK |
| CBS residents per square of 100 m (models/advanced/dike-breach-rotterdam.qs) | CC BY 4.0 | Centraal Bureau voor de Statistiek, <https://cbs.nl>, through PDOK |
| BAG, building register of the Netherlands (models/advanced/flash-flood-geul.qs) | CC0 1.0 | Kadaster, <https://www.kadaster.nl/zakelijk/registraties/basisregistraties/bag> |
| Service public de Wallonie: height model (MNT 2021-2022) and houses (PICC) (models/advanced/flash-flood-geul.qs) | CC BY 4.0, changed | Service public de Wallonie, <https://metawal.wallonie.be> |
| Published figures on water in the water examples (models/advanced/sea-level-majuro.qs, models/advanced/dike-breach-rotterdam.qs, models/advanced/flash-flood-geul.qs) | facts, no licence needed | The publications named in the list of sources in each model |
| GFZ Kp index, highest Kp and daily Ap since 1995 (models/advanced/aurora-forecast.qs) | CC BY 4.0 | Geomagnetic Observatory Niemegk, GFZ Helmholtz Centre for Geosciences: Matzka and others (2021), <https://doi.org/10.5880/Kp.0001>, through <https://github.com/datasets/kp-index> |
| NOAA Space Weather Prediction Center, read live (models/advanced/aurora-forecast.qs) | Public domain (US government) | NOAA Space Weather Prediction Center, <https://services.swpc.noaa.gov> |
| GeyserTimes, eruptions of Old Faithful, read live and never stored (models/advanced/old-faithful.qs) | ODbL 1.0 (database), DbCL 1.0 (contents) | GeyserTimes and its observers, <https://geysertimes.org> Terms: <https://docs.geysertimes.org/legal/terms> |
| US CDC data portal | Per dataset: only CC BY, CC0, ODC-BY, PDDL and public domain are added | Centers for Disease Control and Prevention, <https://data.cdc.gov> |
| Qatar Open Data | Per dataset: only CC BY, CC0, ODC-BY, PDDL and public domain are added | National Planning Council, <https://www.data.gov.qa> |
| data.gov.il (Israel) | Per dataset: only CC BY, CC0, ODC-BY, PDDL and public domain are added | Government of Israel, <https://data.gov.il> |
| datos.gob.cl (Chile) | Per dataset: only CC BY, CC0, ODC-BY, PDDL and public domain are added | Government of Chile, <https://datos.gob.cl> |
| data.gov.tn (Tunisia) | Per dataset: only CC BY, CC0, ODC-BY, PDDL and public domain are added | Government of Tunisia, <https://catalog.data.gov.tn> |
| palmerpenguins: Palmer Archipelago penguin measurements (models/penguins.qs) | CC0 1.0 | Horst, Hill & Gorman (2020); Gorman, Williams & Fraser (2014); Palmer Station LTER |
| UCI Machine Learning Repository data sets: Iris, Wine, Breast Cancer Wisconsin (Diagnostic) and Challenger USA Space Shuttle O-Ring (teaching models in models/datascience and models/engineering) | CC BY 4.0 | UCI Machine Learning Repository; Fisher (1936); Aeberhard & Forina (1992); Wolberg, Mangasarian, Street & Street (1995); Draper (1993) |
| NOAA GML Mauna Loa CO2 annual means (models/earth/mauna-loa-co2.qs) | CC BY 4.0 (Scripps); public domain (NOAA) | NOAA Global Monitoring Laboratory (Lan, Tans & Thoning); Scripps CO2 Program (C. D. Keeling) |
| NASA GISS GISTEMP v4 global temperature anomalies (models/earth/global-temperature.qs) | public domain (US government work) | GISTEMP Team, NASA Goddard Institute for Space Studies |
| Published tables and equations in the teaching models: classic tables (Bortkiewicz 1898, Student 1908, Darwin 1876, Mendel 1866, Snow 1855, Bickel et al. 1975, Ebbinghaus 1885, Fisher 1935, the beer game and textbook examples) | facts, no licence needed; the old works are public domain | The publication named in each data entry |
| CBS Gebiedsindelingen (generalised boundaries): municipalities, provinces and COROP areas 2024–2026 (app/geo, for Map by region) | CC BY 4.0 | Statistics Netherlands (CBS), via PDOK. Boundaries: CBS |
| Natural Earth Admin 0 countries: Europe and the world (app/geo/country_*.json, for Map by region) | public domain | Natural Earth, naturalearthdata.com |
| Natural Earth Admin 1 states and provinces of 211 countries (app/geo/state_*.json, for Map by region) | public domain | Natural Earth, naturalearthdata.com |
| Eurostat renewable energy share 2023 (nrg_ind_ren) and World Bank life expectancy 2022 (SP.DYN.LE00.IN) in models/showcase/chart-showcase.qs | CC BY 4.0 | Eurostat; World Bank, World Development Indicators |
| Published equations in the teaching models (such as Lotka, Kermack and McKendrick, Bass, Solow and Newton), written out for Quopt Studio | facts, no licence needed | The publication named in each data entry |
| World3 model data (in `models/world3.qs` and `models/world3_sd.qs`) | facts, no licence needed | Meadows et al., *The Limits to Growth* (1972); *Dynamics of Growth in a Finite World* (1974) |

Quopt Studio rebuilds World3 itself. The model's parameters, tables and initial values are facts. No code of any other World3 implementation is used. The lookup-table points were read from the data file of PyWorld3 1.1 (`functions_table_world3.json`); they are the numbers of the published model, not code.

## Test side only (not part of the app)

| Component | Licence | Use |
|---|---|---|
| pytest | MIT | runs the Python tests |
| CBS open data | CC BY 4.0 | test data in `test/data/` and `test/fixtures/cbs.qs`; source: Centraal Bureau voor de Statistiek |
| PyWorld3 | CeCILL-2.1 | black-box reference for the World3 tests, private workspace only, never in the app or the public repository |
