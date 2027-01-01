<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
<!-- Written by app/tools/catalogue.py; do not edit. -->
# The step types

A model in Quopt Studio is a row of steps. Each step does one thing with a table: read it, change it, calculate with it or draw it. There are 145 types of step. You do not have to know them all.

**In the app** you find the same list under *New step* on the *Pipeline* page, with a search box. The ⓘ of a step opens its page. Click a name below to read that page here: what the step does, the theory in plain words, an example and the pitfalls.

## Start with these

Many models need no more than these.

| Step type | What it does |
|---|---|
| [Read CSV](io_csv_source/help.md) | Read a CSV file. |
| [Filter rows and columns](data_filter/help.md) | Keep only the rows that meet your conditions. |
| [Compute column](data_compute/help.md) | Add a column with a formula over other columns. |
| [Join two tables](data_join/help.md) | Combine the columns of two tables on a key. |
| [Group and aggregate](stats_aggregate/help.md) | Count, sum or average per group. |
| [Describe (statistics)](stats_describe/help.md) | Mean, spread, minimum and maximum per column. |
| [Test difference in means](stats_t_test/help.md) | Does the mean differ between two groups? The t-test. |
| [Run linear regression](stats_linear_regression/help.md) | Explain a number from one or more other columns. |
| [Simulate system dynamics](sim_system_dynamics/help.md) | Stocks and flows that change over time. |
| [Draw charts](viz_chart/help.md) | Lines, bars, points and other charts. |

## Find a step type

| I am looking for | What is in it | Types |
|---|---|---|
| [Get data](#get-data) | Read files, web APIs, statistical offices and the data in the model | 9 |
| [Clean and prepare](#clean-and-prepare) | Types, new columns, filters, missing values, recoding, dates, text, weights | 22 |
| [Combine and reshape](#combine-and-reshape) | Join, stack, pivot, group and summarise, SQL | 9 |
| [Compare and harmonise sources](#compare-and-harmonise-sources) | Units, frequency, reference period, age groups, seasonal adjustment | 5 |
| [Describe and count](#describe-and-count) | Summary statistics, frequencies, crosstabs, survey estimates, indices | 10 |
| [Test differences and relations](#test-differences-and-relations) | t-tests, ANOVA, non-parametric tests, correlations, comparing scenarios | 6 |
| [Regression and causal effects](#regression-and-causal-effects) | Linear, logistic, count, panel, multilevel, quantile and IV regression; causal designs; survival | 15 |
| [Time series and forecasts](#time-series-and-forecasts) | Trends, seasons, forecasts, backtests, lead and lag, VAR | 7 |
| [Machine learning](#machine-learning) | Train, tune, evaluate and explain models; clusters and anomalies | 9 |
| [Tests and questionnaires](#tests-and-questionnaires) | Scoring, item analysis, reliability, norms, IRT, factor analysis | 11 |
| [Elections and politics](#elections-and-politics) | Seat allocation, coalitions and power, conjoint experiments, ideal points | 4 |
| [Simulation and optimisation](#simulation-and-optimisation) | System dynamics, agents, queues, Monte Carlo, sensitivity, calibration, linear programming, World3 | 23 |
| [Places and networks](#places-and-networks) | Locations, distances, maps and network analysis | 4 |
| [Charts, reports and export](#charts-reports-and-export) | Charts, tables, dashboards, reports, publishing and export | 9 |
| [Your own code](#your-own-code) | Python written by you or by the assistant | 2 |

### Get data

| Step type | What it does | Name in a model file |
|---|---|---|
| [Import SD model](io_xmile_source/help.md) | Open a system dynamics model from Stella, iThink or Vensim. | `io.xmile_source` |
| [Read CSV](io_csv_source/help.md) | Read a CSV file. | `io.csv_source` |
| [Read data from the model file](io_embedded_source/help.md) | Use a small table that is stored in the model. | `io.embedded_source` |
| [Read Excel](io_excel_source/help.md) | Read one sheet of an Excel workbook. | `io.excel_source` |
| [Read JSON or web API](io_json_source/help.md) | Read a JSON file or the answer of a web API. | `io.json_source` |
| [Read OData source](io_odata_source/help.md) | Read from an OData service, as CBS and many governments offer. | `io.odata_source` |
| [Read Parquet (DuckDB)](io_parquet_source/help.md) | Read a Parquet file, also a very large one. | `io.parquet_source` |
| [Read SDMX source](io_sdmx_source/help.md) | Read a table of Eurostat, the OECD or another SDMX source. | `io.sdmx_source` |
| [Read SPSS or Stata](io_stat_file_source/help.md) | Read an SPSS or Stata file with its labels. | `io.stat_file_source` |

[Back to the list](#find-a-step-type)

### Clean and prepare

| Step type | What it does | Name in a model file |
|---|---|---|
| [Calculate over time](data_window/help.md) | Running total, moving average, or change against the previous row. | `data.window` |
| [Change column types](data_cast/help.md) | Turn text into numbers or dates, and back. | `data.cast` |
| [Check data quality](data_validate/help.md) | Check that values are filled in, unique or within a range. | `data.validate` |
| [Clean text](data_text/help.md) | Trim, replace, split or extract text. | `data.text` |
| [Compute column](data_compute/help.md) | Add a column with a formula over other columns. | `data.compute` |
| [Filter rows and columns](data_filter/help.md) | Keep only the rows that meet your conditions. | `data.filter` |
| [Find duplicate records](data_dedupe/help.md) | Find the same person or firm, also when spelled differently. | `data.dedupe` |
| [Find outliers](stats_outliers/help.md) | Flag values far from the rest. | `stats.outliers` |
| [Flag rows by rules](data_rules/help.md) | Flag rows with your own rules, with a score and a reason. | `data.rules` |
| [Group into bins](data_bin/help.md) | Turn a number column into classes, such as age groups. | `data.bin` |
| [Handle missing values](data_missing/help.md) | Drop rows with a gap, or fill the gaps. | `data.missing` |
| [Measure the time between events](data_event_gaps/help.md) | See how long each case waits between events. | `data.event_gaps` |
| [Rank values](data_rank/help.md) | Give each row its rank, per group if you like. | `data.rank` |
| [Recode values](data_recode/help.md) | Replace values with others, such as “M” with “man”. | `data.recode` |
| [Remove duplicates](data_distinct/help.md) | Keep one row per combination of columns. | `data.distinct` |
| [Sample rows](data_sample/help.md) | Take a random part of the rows. | `data.sample` |
| [Select and rename columns](data_select/help.md) | Keep, drop, rename and reorder columns. | `data.select` |
| [Sort rows](data_sort/help.md) | Put the rows in order of one or more columns. | `data.sort` |
| [Split data](data_split/help.md) | Divide the rows into training and test data. | `data.split` |
| [Take first rows](data_head/help.md) | Take the first rows of the data. | `data.head` |
| [Weight cases](data_weight/help.md) | Let some rows count more than others in later statistics. | `data.weight` |
| [Work with dates](data_dates/help.md) | Take the year, quarter, month, week or weekday from a date. | `data.dates` |

[Back to the list](#find-a-step-type)

### Combine and reshape

| Step type | What it does | Name in a model file |
|---|---|---|
| [Compare two tables](data_compare/help.md) | See which rows were added, removed or changed. | `data.compare` |
| [Group and aggregate](stats_aggregate/help.md) | Count, sum or average per group. | `stats.aggregate` |
| [Join on similar text](data_fuzzy_join/help.md) | Join on names that are spelled differently. | `data.fuzzy_join` |
| [Join two tables](data_join/help.md) | Combine the columns of two tables on a key. | `data.join` |
| [Keep top rows per group](data_top_n/help.md) | Keep the largest or smallest rows of every group. | `data.top_n` |
| [Pivot to columns](data_pivot/help.md) | Make one column per value: from long to wide. | `data.pivot` |
| [Run SQL query](data_sql/help.md) | Write your own SQL query over the tables. | `data.sql` |
| [Stack tables](data_stack/help.md) | Put the rows of several tables under each other. | `data.stack` |
| [Unpivot to rows](data_unpivot/help.md) | Turn many columns into rows: from wide to long. | `data.unpivot` |

[Back to the list](#find-a-step-type)

### Compare and harmonise sources

| Step type | What it does | Name in a model file |
|---|---|---|
| [Adjust for season (approximation)](harm_seasonal_adjust/help.md) | Take the season out of a series, as an approximation. | `harm.seasonal_adjust` |
| [Change frequency for comparison](harm_frequency/help.md) | Bring months, quarters and years to the same frequency. | `harm.frequency` |
| [Change reference period](harm_reference_period/help.md) | Give an index another base period, or shift periods. | `harm.reference_period` |
| [Combine age groups](harm_age_group/help.md) | Add age classes up to the groups another source uses. | `harm.age_group` |
| [Convert units](harm_unit/help.md) | Thousands to persons, percent to share, per capita or a currency. | `harm.unit` |

[Back to the list](#find-a-step-type)

### Describe and count

| Step type | What it does | Name in a model file |
|---|---|---|
| [Build composite indicator](stats_composite_index/help.md) | Combine several indicators into one index. | `stats.composite_index` |
| [Compute weighted estimates](stats_survey_estimate/help.md) | Means, totals and shares of a survey, with their margins. | `stats.survey_estimate` |
| [Count frequencies](stats_frequencies/help.md) | Count how often each value occurs, with percentages. | `stats.frequencies` |
| [Crosstab](stats_crosstab/help.md) | Count two columns against each other. | `stats.crosstab` |
| [Describe (statistics)](stats_describe/help.md) | Mean, spread, minimum and maximum per column. | `stats.describe` |
| [Explain a total or a change by its parts](stats_explain_contribution/help.md) | See which parts make up a total or a change. | `stats.explain_contribution` |
| [Find what is bought together](stats_basket/help.md) | See which items often occur in the same order. | `stats.basket` |
| [Index and growth](stats_index/help.md) | Set a base period to 100 and compute growth. | `stats.index` |
| [Small-area estimate](stats_small_area/help.md) | Estimate figures for regions with few observations. | `stats.small_area` |
| [Test normality](stats_normality/help.md) | Check whether a column follows the normal distribution. | `stats.normality` |

[Back to the list](#find-a-step-type)

### Test differences and relations

| Step type | What it does | Name in a model file |
|---|---|---|
| [Compare groups (ANOVA)](stats_anova/help.md) | Does the mean differ between two or more groups? | `stats.anova` |
| [Compare scenarios](stats_scenario_compare/help.md) | Put the outcomes of scenarios next to the base run. | `stats.scenario_compare` |
| [Correlate columns](stats_correlation/help.md) | See how strongly columns move together. | `stats.correlation` |
| [Correlate columns (large data)](stats_correlation_large/help.md) | The same for very large tables. | `stats.correlation_large` |
| [Test difference in means](stats_t_test/help.md) | Does the mean differ between two groups? The t-test. | `stats.t_test` |
| [Test without assumptions](stats_nonparametric/help.md) | Compare groups when values are not normal or only ordered. | `stats.nonparametric` |

[Back to the list](#find-a-step-type)

### Regression and causal effects

| Step type | What it does | Name in a model file |
|---|---|---|
| [Correct for selection (Heckman)](stats_heckman/help.md) | Correct when the outcome is only known for a selected group. | `stats.heckman` |
| [Estimate causal effect](stats_causal_effect/help.md) | Estimate what a policy or treatment did. | `stats.causal_effect` |
| [Explain a prediction of a regression or a forecast](stats_explain_prediction/help.md) | See why a model predicts this value. | `stats.explain_prediction` |
| [Model event histories](stats_event_history/help.md) | Explain when an event happens, period by period. | `stats.event_history` |
| [Model survival times](stats_survival/help.md) | How long until an event, also when some are still waiting. | `stats.survival` |
| [Reduce dimensions](stats_pca/help.md) | Replace many related columns by a few components. | `stats.pca` |
| [Regression discontinuity](stats_regression_discontinuity/help.md) | Measure the effect of crossing a threshold. | `stats.regression_discontinuity` |
| [Regression with time effects](stats_panel_regression/help.md) | Regression for regions or people followed over years. | `stats.panel_regression` |
| [Run count regression](stats_count_regression/help.md) | Explain counts, such as accidents or visits. | `stats.count_regression` |
| [Run linear regression](stats_linear_regression/help.md) | Explain a number from one or more other columns. | `stats.linear_regression` |
| [Run logistic regression](stats_logistic_regression/help.md) | Explain a yes/no outcome. | `stats.logistic_regression` |
| [Run multilevel model](stats_mixed_model/help.md) | For nested data, such as pupils in schools. | `stats.mixed_model` |
| [Run ordinal or multinomial logit](stats_choice_regression/help.md) | Explain an outcome with more than two answers. | `stats.choice_regression` |
| [Run quantile regression](stats_quantile_regression/help.md) | Explain the median or another quantile, not the mean. | `stats.quantile_regression` |
| [Use instrumental variables](stats_iv_regression/help.md) | Estimate an effect when a predictor is itself influenced. | `stats.iv_regression` |

[Back to the list](#find-a-step-type)

### Time series and forecasts

| Step type | What it does | Name in a model file |
|---|---|---|
| [Change time frequency](ts_resample/help.md) | Turn days into weeks, months, quarters or years. | `ts.resample` |
| [Compare forecasts](ts_backtest/help.md) | Test which forecast method did best on the past. | `ts.backtest` |
| [Decompose time series](ts_decompose/help.md) | Split a series into trend, season and remainder. | `ts.decompose` |
| [Forecast time series](ts_forecast/help.md) | Continue a series into the future, with a margin. | `ts.forecast` |
| [Model series together (VAR)](ts_var/help.md) | Model several series that affect each other. | `ts.var` |
| [Test autocorrelation](ts_autocorrelation/help.md) | See whether a series depends on its own past. | `ts.autocorrelation` |
| [Test causal direction](ts_granger/help.md) | Does one series help to predict another? | `ts.granger` |

[Back to the list](#find-a-step-type)

### Machine learning

| Step type | What it does | Name in a model file |
|---|---|---|
| [Analyse text](text_terms/help.md) | Count words and find the keywords of each group. | `text.terms` |
| [Detect anomalies](ml_anomaly/help.md) | Find rows that are unusual over several columns. | `ml.anomaly` |
| [Evaluate model](ml_evaluate/help.md) | Measure how well a trained model predicts. | `ml.evaluate` |
| [Explain model](ml_explain/help.md) | See which columns drive the predictions. | `ml.explain` |
| [Group similar rows](ml_cluster/help.md) | Find groups of rows that are alike. | `ml.cluster` |
| [Prepare features](ml_features/help.md) | Scale numbers and encode categories for a model. | `ml.features` |
| [Score new data](ml_score/help.md) | Use a trained model to predict new rows. | `ml.score` |
| [Train prediction model](ml_train/help.md) | Learn to predict a column from other columns. | `ml.train` |
| [Tune model](ml_tune/help.md) | Search the settings that predict best. | `ml.tune` |

[Back to the list](#find-a-step-type)

### Tests and questionnaires

| Step type | What it does | Name in a model file |
|---|---|---|
| [Add measurement error to scores](psy_score_interval/help.md) | Put a confidence interval around every score. | `psy.score_interval` |
| [Analyse items](psy_item_analysis/help.md) | See how difficult and how useful each item is. | `psy.item_analysis` |
| [Build continuous norms](psy_continuous_norms/help.md) | Norms that change smoothly with age. | `psy.continuous_norms` |
| [Build norm table](psy_norm_table/help.md) | Turn raw scores into norm scores per group. | `psy.norm_table` |
| [Check scale reliability](stats_reliability/help.md) | Cronbach’s alpha of a set of questions. | `stats.reliability` |
| [Compare norm versions](psy_norm_compare/help.md) | See what changes between old and new norms. | `psy.norm_compare` |
| [Fit item response model](psy_irt/help.md) | Rasch and other models for the items of a test. | `psy.irt` |
| [Run confirmatory factor analysis](psy_cfa/help.md) | Test whether items measure the factors you expect. | `psy.cfa` |
| [Score a test](psy_score/help.md) | Turn answers into scale scores. | `psy.score` |
| [Score forced-choice test](psy_thurstonian_irt/help.md) | Fair scores when people choose between statements. | `psy.thurstonian_irt` |
| [Test measurement invariance](psy_invariance/help.md) | Does a test measure the same in every group? | `psy.invariance` |

[Back to the list](#find-a-step-type)

### Elections and politics

| Step type | What it does | Name in a model file |
|---|---|---|
| [Allocate seats](stats_seat_allocation/help.md) | Turn votes into seats. | `stats.seat_allocation` |
| [Analyse coalitions and power](stats_coalitions/help.md) | List possible coalitions and each party’s power. | `stats.coalitions` |
| [Analyse conjoint experiment](stats_conjoint/help.md) | See which features of an option people prefer. | `stats.conjoint` |
| [Estimate ideal points](stats_ideal_points/help.md) | Place parties or members on a line by their votes. | `stats.ideal_points` |

[Back to the list](#find-a-step-type)

### Simulation and optimisation

| Step type | What it does | Name in a model file |
|---|---|---|
| [Add delay or standard structure](sim_sd_structures/help.md) | Add a tested building block, such as a delay. | `sim.sd_structures` |
| [Analyse sensitivity](sim_sensitivity/help.md) | See which constants matter most for an outcome. | `sim.sensitivity` |
| [Calibrate model to data](sim_calibrate/help.md) | Find the constants that fit measured data. | `sim.calibrate` |
| [Design simulation experiment](sim_experiment_design/help.md) | Plan a set of runs over chosen constants. | `sim.experiment_design` |
| [Explain an outcome of a discrete event model](des_explain/help.md) | Why is the wait or the queue what it is? | `sim.des_explain` |
| [Explain the spread of an outcome over many runs](sim_explain_spread/help.md) | See which inputs make the outcome vary. | `sim.explain_spread` |
| [Explain why a variable changes (system dynamics)](sd_explain/help.md) | Why does a variable rise, fall or peak? | `sim.sd_explain` |
| [Explain why a variable turns](world3_explain/help.md) | Why does a World3 variable turn? | `sim.world3_explain` |
| [Optimise policy](sim_optimise/help.md) | Find the decision that gives the best outcome. | `sim.optimise` |
| [Project population by cohort](sim_cohort/help.md) | Let a population age, give birth, die and migrate. | `sim.cohort` |
| [Run Monte Carlo](sim_monte_carlo/help.md) | Run a model many times with uncertain inputs. | `sim.monte_carlo` |
| [Simulate agents](sim_agent_based/help.md) | Let many agents follow simple rules. | `sim.agent_based` |
| [Simulate cases and checks](sim_cases_and_checks/help.md) | Cases that grow, checks that find them, teams that handle them. | `sim.cases_and_checks` |
| [Simulate discrete events](sim_discrete_event/help.md) | Queues and processes, one event at a time. | `sim.discrete_event` |
| [Simulate states over time](sim_markov/help.md) | Move people or things between states every period. | `sim.markov` |
| [Simulate supply chain](sim_supply_chain/help.md) | Suppliers, warehouses and shops with stock and orders. | `sim.supply_chain` |
| [Simulate system dynamics](sim_system_dynamics/help.md) | Stocks and flows that change over time. | `sim.system_dynamics` |
| [Solve planning problem](opt_linear/help.md) | Find the best plan within limits, such as a roster. | `opt.linear` |
| [Solve World3](world3_solve/help.md) | Compute the five World3 sectors together. | `sim.world3_solve` |
| [Summarise replications](sim_replications/help.md) | Repeat a random model and summarise the runs. | `sim.replications` |
| [Water over land](sim_water_over_land/help.md) | A flood over a real landscape, shown as a film in 3D. | `sim.water_over_land` |
| [World3 (rebuilt, five sectors)](world3_model/help.md) | The World3 model in one step. | `sim.world3` |
| [World3 sector](world3_sector/help.md) | One sector of World3, such as population. | `sim.world3_sector` |

[Back to the list](#find-a-step-type)

### Places and networks

| Step type | What it does | Name in a model file |
|---|---|---|
| [Analyse network](net_analyse/help.md) | Find the central points and groups in a network. | `net.analyse` |
| [Find region for location](geo_locate/help.md) | Find the municipality or province of a point or postcode. | `geo.locate` |
| [Map by region](viz_map/help.md) | Colour regions by a value, or draw circles on them or at a place. | `viz.map` |
| [Measure distance](geo_distance/help.md) | Measure the distance between points, or to the nearest one. | `geo.distance` |

[Back to the list](#find-a-step-type)

### Charts, reports and export

| Step type | What it does | Name in a model file |
|---|---|---|
| [Build report](out_report/help.md) | Write the analysis up as a report. | `out.report` |
| [Draw charts](viz_chart/help.md) | Lines, bars, points and other charts. | `viz.chart` |
| [Export file](out_export/help.md) | Download the table as Excel or CSV. | `out.export` |
| [Export SD model](out_xmile/help.md) | Save the model for Stella, iThink or Vensim. | `out.xmile` |
| [Kanban board](viz_kanban/help.md) | Show tasks as cards in columns, with how far they are. | `viz.kanban` |
| [Make dashboard](viz_dashboard/help.md) | Charts and tables on one page, with filters. | `viz.dashboard` |
| [Publish model page](out_publish/help.md) | Make a page with the results for others. | `out.publish` |
| [Show distribution](viz_distribution/help.md) | Histogram, box plot or density of a column. | `viz.distribution` |
| [Show table](viz_table/help.md) | A formatted table for the notebook and reports. | `viz.table` |

[Back to the list](#find-a-step-type)

### Your own code

| Step type | What it does | Name in a model file |
|---|---|---|
| [Build step with assistant](code_generated/help.md) | Describe what you need; the assistant writes the Python. | `code.generated` |
| [Run Python code](code_python/help.md) | Write your own Python over the tables. | `code.python` |

[Back to the list](#find-a-step-type)

## For developers

Every step type is one folder here. [GUIDE.md](GUIDE.md) says what is in it and how to add one.

**What `uses` in `step.json` can hold:**

- `calculates_by_itself`: a story may calculate this step by itself, without the person pressing Run. Only after its code was read for this: no Python, SQL or script from the file, no address, no file.
- `refresh`: may be part of the steps that fetch newer figures for a table.
- `reads_a_source`: reads a file or an address.
- `picture`: draws something that a story can show.
- `spread`: runs a model many times and gives the spread.
- `keeps_texts`: changes no text in the columns it hands on.
- `reshapes`: moves or picks values, but calculates none.

**The step types that the build recipes use:**

| Step type | Recipes |
|---|---|
| `data.compute` | abc_analysis, forecast_series, overdue_invoices, paid_twice, process_times, reconcile, returning_customers, rfm, survey_report |
| `data.dates` | forecast_series, overdue_invoices, paid_twice, period_report, returning_customers, rfm |
| `data.dedupe` | dedupe, quality_check |
| `data.distinct` | stack_files |
| `data.event_gaps` | process_times |
| `data.filter` | bought_together, find_segments, forecast_series, match_names, overdue_invoices, period_report, predict_outcome, reconcile, returning_customers, rfm |
| `data.fuzzy_join` | match_names |
| `data.join` | join_report, paid_twice, payment_screening, reconcile, returning_customers |
| `data.pivot` | overdue_invoices, period_report, pivot, returning_customers, survey_report |
| `data.rank` | abc_analysis, rfm |
| `data.rules` | paid_twice, payment_screening |
| `data.select` | paid_twice, period_report, returning_customers |
| `data.sort` | abc_analysis, overdue_invoices, paid_twice |
| `data.stack` | stack_files |
| `data.text` | paid_twice |
| `data.top_n` | abc_analysis, bought_together, process_times |
| `data.unpivot` | explain_difference, survey_report |
| `data.validate` | quality_check |
| `data.window` | abc_analysis, paid_twice, payment_screening, period_report |
| `ml.anomaly` | payment_screening |
| `ml.cluster` | find_segments |
| `ml.evaluate` | predict_outcome |
| `ml.score` | predict_outcome |
| `ml.train` | predict_outcome, what_drives |
| `out.export` | abc_analysis, bought_together, dedupe, explain_difference, find_segments, forecast_series, join_report, match_names, overdue_invoices, paid_twice, payment_screening, period_report, pivot, predict_outcome, process_times, quality_check, reconcile, renorm, returning_customers, rfm, stack_files, survey_report |
| `psy.continuous_norms` | renorm |
| `psy.norm_table` | renorm |
| `stats.aggregate` | abc_analysis, join_report, overdue_invoices, payment_screening, reconcile, region_map, returning_customers, rfm, stack_files, survey_report |
| `stats.anova` | compare_groups |
| `stats.basket` | bought_together |
| `stats.crosstab` | survey_report |
| `stats.describe` | compare_groups, quality_check |
| `stats.explain_contribution` | explain_difference |
| `stats.linear_regression` | what_drives |
| `stats.logistic_regression` | what_drives |
| `stats.nonparametric` | compare_groups |
| `stats.outliers` | quality_check |
| `stats.t_test` | compare_groups |
| `ts.backtest` | forecast_series |
| `ts.forecast` | forecast_series |
| `ts.resample` | forecast_series, period_report |
| `viz.chart` | abc_analysis, bought_together, explain_difference, find_segments, forecast_series, join_report, overdue_invoices, period_report, predict_outcome, process_times, returning_customers, rfm, survey_report, what_drives |
| `viz.distribution` | compare_groups, process_times |
| `viz.map` | region_map |
| `viz.table` | abc_analysis, bought_together, compare_groups, dedupe, explain_difference, find_segments, forecast_series, join_report, match_names, overdue_invoices, paid_twice, payment_screening, period_report, pivot, predict_outcome, process_times, quality_check, reconcile, region_map, renorm, returning_customers, rfm, stack_files, survey_report, what_drives |
