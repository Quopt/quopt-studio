<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
<!-- Written by app/tools/catalogue.py; do not edit. The text at the top is steps/GUIDE.md. -->
<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# The step types

Every step type is one folder here, and everything about it is in that folder. No other file keeps a list of step types.

| File | What it holds |
|---|---|
| `step.json` | The definition: title, description, inputs, outputs and settings (SPEC-001). The part `app` says how the app shows and uses it |
| `step.py` | The calculation |
| `help.md` | The page behind the ⓘ button |
| `words.en.json`, `words.nl.json` | What people call it: `names` for a step that is there, `add` for a new one, `choices` per setting, and `try`: sentences the app must understand |
| `explain.json` | Only for a step type whose formulas are written out for `/formula`, see below |
| `tests/example.json` | A small input with the result it must give, for a step type that gives the same result every time. `"close": 0.001` allows a larger difference (normally 0.000001) for a step that searches until it is near enough |
| `columns.js` | Only when needed: the columns that come out, where `step.json` cannot say it |

`_shared/` holds Python that several step types use.

## Change or add a step type

1. First see whether a setting of an existing step type, a recipe or a formula does it. A new step type is for what those cannot do.
2. `python3 app/tools/catalogue.py --new data.my_step "My step"` makes the folder. Fill in every `TODO`.
3. `python3 app/tools/catalogue.py` writes the lists that follow from the folders: this page, `info.js`, `words.js` and `python/manifest.json`. Never edit those by hand. After a merge conflict in one of them, run the command again.
4. Run the tests. `app/workspace/tests/step-info.test.mjs` names what is missing. `python/tests/test_step_examples.py` calculates every `tests/example.json`.

When the results of a step type change, raise its `version` and keep existing models working (SPEC-001).

## The part `app` of `step.json`

| Field | Meaning |
|---|---|
| `order` | Which step type is taken when a question fits two of them equally well: the lower number. A new step type leaves it out and comes last |
| `category` | Where the catalogue shows it, one of the headings below |
| `main` | The settings that come first in the form |
| `names` | Settings in plain words, where the general name in `workspace/step-options.js` does not fit |
| `choices` | Choices of a setting in plain words |
| `columns` | What comes out. `keeps`: every column of the table it reads. `adds`: new columns, `{name, type}`. `needs`: settings that must be filled in before the columns are known. `more_after_a_run`: it adds more than the settings tell |
| `seconds_per_million_rows` | Only for a slow step type: the first estimate of the time a run takes |
| `uses` | What it may be used for, see below |

In `adds` a name may hold settings: `{into}|{method=rank}_{column}` is the setting `into`, or else the method (`rank` when it is not set) and the column.

`columns.js` may have these functions. `out({p, s, c, cols, own, plus, find})` gives the columns after the step, from its settings `p` and the columns `c` it reads, or null when only a run can tell. `made(p)` names the columns it makes when it hands on the others. `from({p, s, column, back, has, input, out})` says where one column comes from.

## The formulas of a step type: `explain.json`

`/formula` shows how a model is calculated (ADR-0049). A step type takes part in two ways.

1. `step.py` writes down the totals its formulas start from: `write_down(ctx, lambda: {...})` in a step that reads its table at once, or a function `explain(state)` in a step that reads block by block. See `python/qstudio/calclog.py` and `stats_describe`. The log holds `parts`, each with a `name`, `at` (output and row of the result), `values` and perhaps `rows` (`FirstRows`: all rows up to 30, else the first 5). It must not grow with the number of rows.
2. `explain.json` holds the words and the formulas.

| Field | Meaning |
|---|---|
| `what`, `why` | What the step does and why in that way, for a reader who does not know the method |
| `one` | What a part is, such as `pair of columns` |
| `symbols` | Every name in the formulas: `text` says what it is, `show` how it is written (`mean_x` as `x̄`, `S_xy` with a subscript). Names that differ only in capitals are the same name |
| `given` | Values of the log that must equal a column of the result |
| `formulas` | In the order of the calculation: `title`, `say` (before the formula, in plain words), `math` (one or more, `name = formula`), `check` (the column of the result it must equal), `rows` (a table of rows worked out: heading, formula, total), `look` (a figure the computer looks up, such as a p-value), `note` |
| `reading` | The outcome in one or two sentences |
| `assumptions` | What the method takes for granted, and what it does not say |

Texts may hold `{setting}`, `{value}` and `{value percent}`. `when` picks a formula or a text by a setting or a value of the log. `python/tests/test_calculation_log.py` calculates every formula again and compares it with the result: add your step type to `STEPS`, with every setting that changes a formula.

## Uses

- `calculates_by_itself`: a story may calculate this step by itself, without the person pressing Run. Only after its code was read for this: no Python, SQL or script from the file, no address, no file.
- `refresh`: may be part of the steps that fetch newer figures for a table.
- `reads_a_source`: reads a file or an address.
- `picture`: draws something that a story can show.
- `spread`: runs a model many times and gives the spread.
- `keeps_texts`: changes no text in the columns it hands on.
- `reshapes`: moves or picks values, but calculates none.

## The 145 step types

### Get data

| Step type | What it does | Recipes |
|---|---|---|
| [Import SD model](io_xmile_source/) `io.xmile_source` | Open a system dynamics model from Stella, iThink or Vensim. | |
| [Read CSV](io_csv_source/) `io.csv_source` | Read a CSV file. | |
| [Read data from the model file](io_embedded_source/) `io.embedded_source` | Use a small table that is stored in the model. | |
| [Read Excel](io_excel_source/) `io.excel_source` | Read one sheet of an Excel workbook. | |
| [Read JSON or web API](io_json_source/) `io.json_source` | Read a JSON file or the answer of a web API. | |
| [Read OData source](io_odata_source/) `io.odata_source` | Read from an OData service, as CBS and many governments offer. | |
| [Read Parquet (DuckDB)](io_parquet_source/) `io.parquet_source` | Read a Parquet file, also a very large one. | |
| [Read SDMX source](io_sdmx_source/) `io.sdmx_source` | Read a table of Eurostat, the OECD or another SDMX source. | |
| [Read SPSS or Stata](io_stat_file_source/) `io.stat_file_source` | Read an SPSS or Stata file with its labels. | |

### Clean and prepare

| Step type | What it does | Recipes |
|---|---|---|
| [Calculate over time](data_window/) `data.window` | Running total, moving average, or change against the previous row. | abc_analysis, paid_twice, payment_screening, period_report |
| [Change column types](data_cast/) `data.cast` | Turn text into numbers or dates, and back. | |
| [Check data quality](data_validate/) `data.validate` | Check that values are filled in, unique or within a range. | quality_check |
| [Clean text](data_text/) `data.text` | Trim, replace, split or extract text. | paid_twice |
| [Compute column](data_compute/) `data.compute` | Add a column with a formula over other columns. | abc_analysis, forecast_series, overdue_invoices, paid_twice, process_times, reconcile, returning_customers, rfm, survey_report |
| [Filter rows and columns](data_filter/) `data.filter` | Keep only the rows that meet your conditions. | bought_together, find_segments, forecast_series, match_names, overdue_invoices, period_report, predict_outcome, reconcile, returning_customers, rfm |
| [Find duplicate records](data_dedupe/) `data.dedupe` | Find the same person or firm, also when spelled differently. | dedupe, quality_check |
| [Find outliers](stats_outliers/) `stats.outliers` | Flag values far from the rest. | quality_check |
| [Flag rows by rules](data_rules/) `data.rules` | Flag rows with your own rules, with a score and a reason. | paid_twice, payment_screening |
| [Group into bins](data_bin/) `data.bin` | Turn a number column into classes, such as age groups. | |
| [Handle missing values](data_missing/) `data.missing` | Drop rows with a gap, or fill the gaps. | |
| [Measure the time between events](data_event_gaps/) `data.event_gaps` | See how long each case waits between events. | process_times |
| [Rank values](data_rank/) `data.rank` | Give each row its rank, per group if you like. | abc_analysis, rfm |
| [Recode values](data_recode/) `data.recode` | Replace values with others, such as “M” with “man”. | |
| [Remove duplicates](data_distinct/) `data.distinct` | Keep one row per combination of columns. | stack_files |
| [Sample rows](data_sample/) `data.sample` | Take a random part of the rows. | |
| [Select and rename columns](data_select/) `data.select` | Keep, drop, rename and reorder columns. | paid_twice, period_report, returning_customers |
| [Sort rows](data_sort/) `data.sort` | Put the rows in order of one or more columns. | abc_analysis, overdue_invoices, paid_twice |
| [Split data](data_split/) `data.split` | Divide the rows into training and test data. | |
| [Take first rows](data_head/) `data.head` | Take the first rows of the data. | |
| [Weight cases](data_weight/) `data.weight` | Let some rows count more than others in later statistics. | |
| [Work with dates](data_dates/) `data.dates` | Take the year, quarter, month, week or weekday from a date. | forecast_series, overdue_invoices, paid_twice, period_report, returning_customers, rfm |

### Combine and reshape

| Step type | What it does | Recipes |
|---|---|---|
| [Compare two tables](data_compare/) `data.compare` | See which rows were added, removed or changed. | |
| [Group and aggregate](stats_aggregate/) `stats.aggregate` | Count, sum or average per group. | abc_analysis, join_report, overdue_invoices, payment_screening, reconcile, region_map, returning_customers, rfm, stack_files, survey_report |
| [Join on similar text](data_fuzzy_join/) `data.fuzzy_join` | Join on names that are spelled differently. | match_names |
| [Join two tables](data_join/) `data.join` | Combine the columns of two tables on a key. | join_report, paid_twice, payment_screening, reconcile, returning_customers |
| [Keep top rows per group](data_top_n/) `data.top_n` | Keep the largest or smallest rows of every group. | abc_analysis, bought_together, process_times |
| [Pivot to columns](data_pivot/) `data.pivot` | Make one column per value: from long to wide. | overdue_invoices, period_report, pivot, returning_customers, survey_report |
| [Run SQL query](data_sql/) `data.sql` | Write your own SQL query over the tables. | |
| [Stack tables](data_stack/) `data.stack` | Put the rows of several tables under each other. | stack_files |
| [Unpivot to rows](data_unpivot/) `data.unpivot` | Turn many columns into rows: from wide to long. | explain_difference, survey_report |

### Compare and harmonise sources

| Step type | What it does | Recipes |
|---|---|---|
| [Adjust for season (approximation)](harm_seasonal_adjust/) `harm.seasonal_adjust` | Take the season out of a series, as an approximation. | |
| [Change frequency for comparison](harm_frequency/) `harm.frequency` | Bring months, quarters and years to the same frequency. | |
| [Change reference period](harm_reference_period/) `harm.reference_period` | Give an index another base period, or shift periods. | |
| [Combine age groups](harm_age_group/) `harm.age_group` | Add age classes up to the groups another source uses. | |
| [Convert units](harm_unit/) `harm.unit` | Thousands to persons, percent to share, per capita or a currency. | |

### Describe and count

| Step type | What it does | Recipes |
|---|---|---|
| [Build composite indicator](stats_composite_index/) `stats.composite_index` | Combine several indicators into one index. | |
| [Compute weighted estimates](stats_survey_estimate/) `stats.survey_estimate` | Means, totals and shares of a survey, with their margins. | |
| [Count frequencies](stats_frequencies/) `stats.frequencies` | Count how often each value occurs, with percentages. | |
| [Crosstab](stats_crosstab/) `stats.crosstab` | Count two columns against each other. | survey_report |
| [Describe (statistics)](stats_describe/) `stats.describe` | Mean, spread, minimum and maximum per column. | compare_groups, quality_check |
| [Explain a total or a change by its parts](stats_explain_contribution/) `stats.explain_contribution` | See which parts make up a total or a change. | explain_difference |
| [Find what is bought together](stats_basket/) `stats.basket` | See which items often occur in the same order. | bought_together |
| [Index and growth](stats_index/) `stats.index` | Set a base period to 100 and compute growth. | |
| [Small-area estimate](stats_small_area/) `stats.small_area` | Estimate figures for regions with few observations. | |
| [Test normality](stats_normality/) `stats.normality` | Check whether a column follows the normal distribution. | |

### Test differences and relations

| Step type | What it does | Recipes |
|---|---|---|
| [Compare groups (ANOVA)](stats_anova/) `stats.anova` | Does the mean differ between two or more groups? | compare_groups |
| [Compare scenarios](stats_scenario_compare/) `stats.scenario_compare` | Put the outcomes of scenarios next to the base run. | |
| [Correlate columns](stats_correlation/) `stats.correlation` | See how strongly columns move together. | |
| [Correlate columns (large data)](stats_correlation_large/) `stats.correlation_large` | The same for very large tables. | |
| [Test difference in means](stats_t_test/) `stats.t_test` | Does the mean differ between two groups? The t-test. | compare_groups |
| [Test without assumptions](stats_nonparametric/) `stats.nonparametric` | Compare groups when values are not normal or only ordered. | compare_groups |

### Regression and causal effects

| Step type | What it does | Recipes |
|---|---|---|
| [Correct for selection (Heckman)](stats_heckman/) `stats.heckman` | Correct when the outcome is only known for a selected group. | |
| [Estimate causal effect](stats_causal_effect/) `stats.causal_effect` | Estimate what a policy or treatment did. | |
| [Explain a prediction of a regression or a forecast](stats_explain_prediction/) `stats.explain_prediction` | See why a model predicts this value. | |
| [Model event histories](stats_event_history/) `stats.event_history` | Explain when an event happens, period by period. | |
| [Model survival times](stats_survival/) `stats.survival` | How long until an event, also when some are still waiting. | |
| [Reduce dimensions](stats_pca/) `stats.pca` | Replace many related columns by a few components. | |
| [Regression discontinuity](stats_regression_discontinuity/) `stats.regression_discontinuity` | Measure the effect of crossing a threshold. | |
| [Regression with time effects](stats_panel_regression/) `stats.panel_regression` | Regression for regions or people followed over years. | |
| [Run count regression](stats_count_regression/) `stats.count_regression` | Explain counts, such as accidents or visits. | |
| [Run linear regression](stats_linear_regression/) `stats.linear_regression` | Explain a number from one or more other columns. | what_drives |
| [Run logistic regression](stats_logistic_regression/) `stats.logistic_regression` | Explain a yes/no outcome. | what_drives |
| [Run multilevel model](stats_mixed_model/) `stats.mixed_model` | For nested data, such as pupils in schools. | |
| [Run ordinal or multinomial logit](stats_choice_regression/) `stats.choice_regression` | Explain an outcome with more than two answers. | |
| [Run quantile regression](stats_quantile_regression/) `stats.quantile_regression` | Explain the median or another quantile, not the mean. | |
| [Use instrumental variables](stats_iv_regression/) `stats.iv_regression` | Estimate an effect when a predictor is itself influenced. | |

### Time series and forecasts

| Step type | What it does | Recipes |
|---|---|---|
| [Change time frequency](ts_resample/) `ts.resample` | Turn days into weeks, months, quarters or years. | forecast_series, period_report |
| [Compare forecasts](ts_backtest/) `ts.backtest` | Test which forecast method did best on the past. | forecast_series |
| [Decompose time series](ts_decompose/) `ts.decompose` | Split a series into trend, season and remainder. | |
| [Forecast time series](ts_forecast/) `ts.forecast` | Continue a series into the future, with a margin. | forecast_series |
| [Model series together (VAR)](ts_var/) `ts.var` | Model several series that affect each other. | |
| [Test autocorrelation](ts_autocorrelation/) `ts.autocorrelation` | See whether a series depends on its own past. | |
| [Test causal direction](ts_granger/) `ts.granger` | Does one series help to predict another? | |

### Machine learning

| Step type | What it does | Recipes |
|---|---|---|
| [Analyse text](text_terms/) `text.terms` | Count words and find the keywords of each group. | |
| [Detect anomalies](ml_anomaly/) `ml.anomaly` | Find rows that are unusual over several columns. | payment_screening |
| [Evaluate model](ml_evaluate/) `ml.evaluate` | Measure how well a trained model predicts. | predict_outcome |
| [Explain model](ml_explain/) `ml.explain` | See which columns drive the predictions. | |
| [Group similar rows](ml_cluster/) `ml.cluster` | Find groups of rows that are alike. | find_segments |
| [Prepare features](ml_features/) `ml.features` | Scale numbers and encode categories for a model. | |
| [Score new data](ml_score/) `ml.score` | Use a trained model to predict new rows. | predict_outcome |
| [Train prediction model](ml_train/) `ml.train` | Learn to predict a column from other columns. | predict_outcome, what_drives |
| [Tune model](ml_tune/) `ml.tune` | Search the settings that predict best. | |

### Tests and questionnaires

| Step type | What it does | Recipes |
|---|---|---|
| [Add measurement error to scores](psy_score_interval/) `psy.score_interval` | Put a confidence interval around every score. | |
| [Analyse items](psy_item_analysis/) `psy.item_analysis` | See how difficult and how useful each item is. | |
| [Build continuous norms](psy_continuous_norms/) `psy.continuous_norms` | Norms that change smoothly with age. | renorm |
| [Build norm table](psy_norm_table/) `psy.norm_table` | Turn raw scores into norm scores per group. | renorm |
| [Check scale reliability](stats_reliability/) `stats.reliability` | Cronbach’s alpha of a set of questions. | |
| [Compare norm versions](psy_norm_compare/) `psy.norm_compare` | See what changes between old and new norms. | |
| [Fit item response model](psy_irt/) `psy.irt` | Rasch and other models for the items of a test. | |
| [Run confirmatory factor analysis](psy_cfa/) `psy.cfa` | Test whether items measure the factors you expect. | |
| [Score a test](psy_score/) `psy.score` | Turn answers into scale scores. | |
| [Score forced-choice test](psy_thurstonian_irt/) `psy.thurstonian_irt` | Fair scores when people choose between statements. | |
| [Test measurement invariance](psy_invariance/) `psy.invariance` | Does a test measure the same in every group? | |

### Elections and politics

| Step type | What it does | Recipes |
|---|---|---|
| [Allocate seats](stats_seat_allocation/) `stats.seat_allocation` | Turn votes into seats. | |
| [Analyse coalitions and power](stats_coalitions/) `stats.coalitions` | List possible coalitions and each party’s power. | |
| [Analyse conjoint experiment](stats_conjoint/) `stats.conjoint` | See which features of an option people prefer. | |
| [Estimate ideal points](stats_ideal_points/) `stats.ideal_points` | Place parties or members on a line by their votes. | |

### Simulation and optimisation

| Step type | What it does | Recipes |
|---|---|---|
| [Add delay or standard structure](sim_sd_structures/) `sim.sd_structures` | Add a tested building block, such as a delay. | |
| [Analyse sensitivity](sim_sensitivity/) `sim.sensitivity` | See which constants matter most for an outcome. | |
| [Calibrate model to data](sim_calibrate/) `sim.calibrate` | Find the constants that fit measured data. | |
| [Design simulation experiment](sim_experiment_design/) `sim.experiment_design` | Plan a set of runs over chosen constants. | |
| [Explain an outcome of a discrete event model](des_explain/) `sim.des_explain` | Why is the wait or the queue what it is? | |
| [Explain the spread of an outcome over many runs](sim_explain_spread/) `sim.explain_spread` | See which inputs make the outcome vary. | |
| [Explain why a variable changes (system dynamics)](sd_explain/) `sim.sd_explain` | Why does a variable rise, fall or peak? | |
| [Explain why a variable turns](world3_explain/) `sim.world3_explain` | Why does a World3 variable turn? | |
| [Optimise policy](sim_optimise/) `sim.optimise` | Find the decision that gives the best outcome. | |
| [Project population by cohort](sim_cohort/) `sim.cohort` | Let a population age, give birth, die and migrate. | |
| [Run Monte Carlo](sim_monte_carlo/) `sim.monte_carlo` | Run a model many times with uncertain inputs. | |
| [Simulate agents](sim_agent_based/) `sim.agent_based` | Let many agents follow simple rules. | |
| [Simulate cases and checks](sim_cases_and_checks/) `sim.cases_and_checks` | Cases that grow, checks that find them, teams that handle them. | |
| [Simulate discrete events](sim_discrete_event/) `sim.discrete_event` | Queues and processes, one event at a time. | |
| [Simulate states over time](sim_markov/) `sim.markov` | Move people or things between states every period. | |
| [Simulate supply chain](sim_supply_chain/) `sim.supply_chain` | Suppliers, warehouses and shops with stock and orders. | |
| [Simulate system dynamics](sim_system_dynamics/) `sim.system_dynamics` | Stocks and flows that change over time. | |
| [Solve planning problem](opt_linear/) `opt.linear` | Find the best plan within limits, such as a roster. | |
| [Solve World3](world3_solve/) `sim.world3_solve` | Compute the five World3 sectors together. | |
| [Summarise replications](sim_replications/) `sim.replications` | Repeat a random model and summarise the runs. | |
| [Water over land](sim_water_over_land/) `sim.water_over_land` | A flood over a real landscape, shown as a film in 3D. | |
| [World3 (rebuilt, five sectors)](world3_model/) `sim.world3` | The World3 model in one step. | |
| [World3 sector](world3_sector/) `sim.world3_sector` | One sector of World3, such as population. | |

### Places and networks

| Step type | What it does | Recipes |
|---|---|---|
| [Analyse network](net_analyse/) `net.analyse` | Find the central points and groups in a network. | |
| [Find region for location](geo_locate/) `geo.locate` | Find the municipality or province of a point or postcode. | |
| [Map by region](viz_map/) `viz.map` | Colour regions by a value, or draw circles on them. | region_map |
| [Measure distance](geo_distance/) `geo.distance` | Measure the distance between points, or to the nearest one. | |

### Charts, reports and export

| Step type | What it does | Recipes |
|---|---|---|
| [Build report](out_report/) `out.report` | Write the analysis up as a report. | |
| [Draw charts](viz_chart/) `viz.chart` | Lines, bars, points and other charts. | abc_analysis, bought_together, explain_difference, find_segments, forecast_series, join_report, overdue_invoices, period_report, predict_outcome, process_times, returning_customers, rfm, survey_report, what_drives |
| [Export file](out_export/) `out.export` | Download the table as Excel or CSV. | abc_analysis, bought_together, dedupe, explain_difference, find_segments, forecast_series, join_report, match_names, overdue_invoices, paid_twice, payment_screening, period_report, pivot, predict_outcome, process_times, quality_check, reconcile, renorm, returning_customers, rfm, stack_files, survey_report |
| [Export SD model](out_xmile/) `out.xmile` | Save the model for Stella, iThink or Vensim. | |
| [Kanban board](viz_kanban/) `viz.kanban` | Show tasks as cards in columns, with how far they are. | |
| [Make dashboard](viz_dashboard/) `viz.dashboard` | Charts and tables on one page, with filters. | |
| [Publish model page](out_publish/) `out.publish` | Make a page with the results for others. | |
| [Show distribution](viz_distribution/) `viz.distribution` | Histogram, box plot or density of a column. | compare_groups, process_times |
| [Show table](viz_table/) `viz.table` | A formatted table for the notebook and reports. | abc_analysis, bought_together, compare_groups, dedupe, explain_difference, find_segments, forecast_series, join_report, match_names, overdue_invoices, paid_twice, payment_screening, period_report, pivot, predict_outcome, process_times, quality_check, reconcile, region_map, renorm, returning_customers, rfm, stack_files, survey_report, what_drives |

### Your own code

| Step type | What it does | Recipes |
|---|---|---|
| [Build step with assistant](code_generated/) `code.generated` | Describe what you need; the assistant writes the Python. | |
| [Run Python code](code_python/) `code.python` | Write your own Python over the tables. | |
