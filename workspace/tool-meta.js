// Copyright (C) 2026 Quopt IT Services B.V.
// SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial
//
// This file is part of Quopt Studio. It is dual licensed. You may use it
// under the terms of:
//   - the GNU Affero General Public License, version 3, as published by the
//     Free Software Foundation (see the LICENSE file), or
//   - a commercial licence agreement with Quopt IT Services B.V. (see LICENSING.md).
//
// This program is distributed in the hope that it will be useful, but WITHOUT
// ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
// FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.
//
// The AI tool catalogue (owner, 2026-12-20): the tools the assistant's tool
// loop adds to the intent registry, and for every intent its category, what it
// does (read, compute, write, screen), which sizes may use it in the loop and
// its status. Docs/01-architecture/AI_TOOLS.md is generated from this file and
// the registry (test/assistant/ai_tools_doc.mjs); a test fails when an intent
// has no entry here. Pure, no DOM.

// kind: L reads, R computes or runs (changes no model text), W changes the
// model, data or notebook (asks the person first when the language model
// proposes it), U changes only the screen.
// loop: the tool loop may offer it to the language model (sizes S and M;
// assistant.js usesTools).
// via: for an intent the loop does not offer, the tool that gives the model the same facts.

const LOOP = ["S", "M"];
const m = (category, kind, extra = {}) => ({ category, kind, loop: false, ...extra });
const tool = (category, kind, extra = {}) => ({ category, kind, loop: true, sizes: LOOP, ...extra });

// New intents of the tool loop. Their handlers are in ws.js (HANDLERS).
const S = { type: "string" }, I = { type: "integer" }, N = { type: "number" }, B = { type: "boolean" }, O = { type: "object" };
const PIPE = { enum: ["model", "analysis"] };
export const AGENT_INTENTS = [
  // Model context: small, bounded answers (at most ~300 tokens, with offset).
  { id: "read_workspace", kind: "tool", description: "The workspace in a few lines: the model, the page on screen, the selected object, the last run, the notebook, the language model" },
  { id: "search_model", kind: "tool", description: "Search the model for words: variables, steps, data, variants, scenarios and texts; one line per hit with its type and id", params: { words: S, limit: I }, required: ["words"] },
  { id: "read_model", kind: "tool", description: "What the model is: title, description, its data, the pipeline steps and the scenarios" },
  { id: "list_variables", kind: "tool", description: "The variables of a simulation model with title, kind and unit; filter by words, page with offset", params: { words: S, offset: I, limit: I }, required: [] },
  { id: "read_variable", kind: "tool", description: "One variable: equation or definition, unit, what it reads and what reads it, and its value at the start, the end and a chosen year of the last run", params: { variable: S, year: N }, required: ["variable"] },
  { id: "read_loops", kind: "tool", description: "The feedback loops of the model structure (without a run), optionally through one variable, with their stocks and known names", params: { variable: S, limit: I }, required: [] },
  { id: "read_series", kind: "tool", description: "The values of a variable of the last run between two years, every n-th value", params: { variable: S, from: N, to: N, every: I }, required: ["variable"] },
  { id: "explain_series", kind: "tool", description: "What a charted series of the last run shows: turning points, periods of rise and fall, the change after a year, compared with the other series of the chart (gaps, how the sources differ) and the same series of other groups such as countries; for figures straight from a source, where no causes are computed", params: { variable: S, year: N }, required: ["variable"] },
  { id: "read_pipeline", kind: "tool", description: "The pipeline as a short table: step, module, what it reads, state, rows and seconds of the last run", params: { pipeline: PIPE }, required: [] },
  { id: "read_module", kind: "tool", description: "One step module: title, description, inputs, outputs and its parameters with types and defaults", params: { module: S }, required: ["module"] },
  { id: "read_result", kind: "tool", description: "A figure or a table of the last run. For one figure give column (as the question names it: a name or a label) and row (a name in the table, a year, or last for the end of the run); step and output are not needed then. With step alone: columns and rows from offset. With nothing: the main result of the model", params: { step: S, output: S, row: { type: ["string", "number"] }, column: S, offset: I, limit: I, pipeline: PIPE }, required: [] },
  { id: "read_dataset", kind: "tool", description: "One data source of the model: rows, columns with types, where it comes from and which steps read it", params: { name: S }, required: ["name"] },
  { id: "read_run", kind: "tool", description: "The last run of a pipeline: time, workers, per-step time, cache hits, warnings and errors", params: { pipeline: PIPE }, required: [] },
  { id: "list_runs", kind: "tool", description: "The runs in the notebook: cell number, time, seconds, scenarios and whether it failed" },
  { id: "read_log", kind: "tool", description: "Log lines, newest first: filter by level (ERROR, WARN, INFO) and step, the last n", params: { level: S, step: S, last: I }, required: [] },
  { id: "list_cells", kind: "tool", description: "The notebook cells, newest first: number, kind, question and a short outcome", params: { offset: I, limit: I }, required: [] },
  { id: "read_cell", kind: "tool", description: "One notebook cell by its number: the question or run, the answer, how long it took and how many tokens, its notes, its charts and maps, and its tables", params: { n: I }, required: ["n"] },
  { id: "read_conversation", kind: "tool", description: "The questions asked to the assistant about this model with their answers, newest first, also what it asked back and what was chosen; the notebook has only the real answers", params: { offset: I, limit: I }, required: [] },
  { id: "clear_conversation", changes: true, kind: "tool", description: "Empty the list of questions and answers under the command bar, or bring it back with restore; the notebook stays as it is", params: { restore: B }, required: [] },
  { id: "read_variants", kind: "tool", description: "The variants of the model's tables: what each changes (row, column, old and new value)" },
  { id: "read_scenarios", kind: "tool", description: "The scenarios: which variants each uses, and the comparison with the base after a run" },
  // Computing: the app computes, the language model never does.
  { id: "compute", kind: "tool", description: "Compute from two numbers, with b as the base: difference (a − b), ratio (a / b), percent_change (a against b) or share (a as % of b); give the numbers as they appear in a result", params: { op: { enum: ["difference", "ratio", "percent_change", "share"] }, a: N, b: N, label_a: S, label_b: S }, required: ["op", "a", "b"] },
  { id: "compare_scenarios", kind: "tool", description: "One variable in every scenario next to the base: value at the end, minimum, maximum and the difference with the base", params: { variable: S }, required: [] },
  { id: "why_chain", kind: "tool", description: "Why a variable of a simulation changes: the computed chain of causes around its turning point (runs the why-analysis)", params: { variable: S, year: N }, required: ["variable"] },
  { id: "why_causes", kind: "tool", description: "The direct influences on a variable between two years and their share of its change", params: { variable: S, from: N, to: N }, required: ["variable"] },
  { id: "why_loops", kind: "tool", description: "The strongest feedback loops through a variable between two years, reinforcing or balancing", params: { variable: S, from: N, to: N }, required: ["variable"] },
  { id: "why_loop_score", kind: "tool", description: "How strong one feedback loop (a -> b -> ... -> a) is over time", params: { variable: S, loop: S, from: N, to: N }, required: ["variable", "loop"] },
  { id: "why_compare", kind: "tool", description: "The chain of causes of a variable between two chosen years", params: { variable: S, from: N, to: N }, required: ["variable", "from", "to"] },
  { id: "explain_contribution", kind: "tool", description: "Why a total or a change in a step result is what it is: splits it into the parts that make it (per group; for a rate with a weight into rate and mix effects; for a data.compute column per input of its expression), computed, with each part's share", params: { step: S, output: S, value: S, parts: S, by: S, from: S, to: S, weight: S, where: O, pipeline: PIPE }, required: ["step"] },
  { id: "explain_prediction", kind: "tool", description: "Why a regression, forecast or machine learning step predicts a value: per term coefficient × (value − reference) for a row or between two groups, trend + season + rest for a forecast period, feature importance for a trained model", params: { step: S, row: I, by: S, from: S, to: S, period: S, where: O, pipeline: PIPE }, required: ["step"] },
  { id: "explain_spread", kind: "tool", description: "Which varied inputs make an outcome spread over the runs of a Monte Carlo, sensitivity or experiment step (ranked by influence, share of the variance, tornado), or which scenario moves a variable most from the base", params: { step: S, output: S, variable: S }, required: [] },
  { id: "why_dominance", kind: "tool", description: "Which feedback loops through a variable dominate in which period (Loops That Matter)", params: { variable: S, from: N, to: N }, required: ["variable"] },
  { id: "read_question_kind", kind: "tool", description: "How the app takes a typed question while the model has data and no pipeline yet: plain (answered, nothing is built), calculate (a statistic of a column) or build (a build recipe may be chosen), and why", params: { question: S }, required: ["question"] },
  { id: "calculate_once", kind: "tool", description: "Calculate statistics of columns once, also per group and for part of the rows (where), without changing the model; value reads the figure as it stands; pick: the highest or lowest n groups, or with value the rows", params: { columns: { type: "array", items: S }, statistics: { type: "array", items: { enum: ["mean", "median", "std", "variance", "sum", "min", "max", "count", "different", "value"] } }, group_by: S, table: S, where: { type: "array", items: { type: "object", properties: { column: S, is: { enum: ["=", "not", "<", "<=", ">", ">="] }, value: {} } } }, pick: { enum: ["highest", "lowest"] }, n: I }, required: ["columns", "statistics"] },
  // The data tools (owner, 2026-12-27; data-query.js, compare-row.js): what there is, one form that reads or
  // calculates, and what a row differs in. The pipeline, its runs, messages, variants and scenarios are tables too.
  { id: "find_data", kind: "tool", description: "Which tables and columns there are: words of the question or a name in the data (Laren) give the tables that hold it; the name of one table gives all its columns with type, range and empty values", params: { words: S, table: S }, required: [] },
  { id: "query_data", kind: "tool", description: "Read or calculate from one table, over all its rows: the rows themselves, a value, the highest or lowest, a count, or a statistic per group. columns: which to show or calculate; where: conditions such as \"price > 80\", \"price > average\", \"name = Laren\", \"kind contains x\" or \"price is empty\", and the result says how many rows that is and the percentage; calculate: leave out to read the values as they stand; order highest or lowest on the column sort. The tables steps, runs, messages, variants, scenarios and data_sources are about the pipeline itself", params: { table: S, columns: { type: "array", items: S }, where: { type: "array", items: S }, group_by: { type: "array", items: S }, calculate: { type: "array", items: { enum: ["count", "sum", "mean", "median", "min", "max", "std", "different"] } }, sort: S, order: { enum: ["highest", "lowest"] }, limit: I, join: S, join_on: S, scenario: S }, required: ["table"] },
  { id: "query_sql", kind: "tool", description: "One SQL statement (DuckDB) that reads the tables of the model, for what query_data cannot: SELECT, also WITH, joins, CASE and window functions; SHOW TABLES, DESCRIBE a table. A table by its name, such as SELECT gemeente, woz FROM breed ORDER BY woz DESC LIMIT 5. Nothing can be changed with it", params: { sql: S }, required: ["sql"] },
  { id: "compare_row", kind: "tool", description: "Why one row (a municipality, a country, a customer) is unlike the others: for every number column its value, the mean, how far it is from that and its rank, largest deviation first. with: a second row to compare it with. Without row: the rows that deviate most", params: { table: S, row: S, with: S }, required: [] },
  { id: "read_calculated", kind: "tool", description: "What the app calculated last, or which column it asked about: table, column, operation, group and filter", params: {}, required: [] },
  { id: "check_numbers", kind: "tool", description: "Check whether the numbers in a text, or in the answer of notebook cell n, stand in the data or in a result; names those that do not, and says how many were left out of that answer", params: { text: S, cell: I }, required: [] },
  { id: "add_calculation", changes: true, kind: "tool", description: "Add the last calculation (or that of notebook cell n) to the pipeline as a step", params: { cell: I }, required: [] },
  { id: "ask_analysis", kind: "tool", description: "Make and run an analysis of one data source from a question in words (the question form); returns the result table", params: { question: S, dataset: S }, required: ["question"] },
  { id: "run_scenario", kind: "tool", description: "Run the model with its scenarios and compare one scenario with the base", params: { name: S }, required: ["name"] },
  // Building: every change can be undone; proposed by the language model, the person confirms first.
  { id: "remove_step", changes: true, kind: "tool", description: "Remove a step from a pipeline; says which steps then miss an input", params: { step: S, pipeline: PIPE }, required: ["step"] },
  { id: "move_step", changes: true, kind: "tool", description: "Move a step up or down in a pipeline by a number of places", params: { step: S, by: I, pipeline: PIPE }, required: ["step", "by"] },
  { id: "connect_step", changes: true, kind: "tool", description: "Connect an input of a step to an output of another step (rewire); output is step.output, such as source.data", params: { step: S, input: S, output: S, pipeline: PIPE }, required: ["step", "input", "output"] },
  { id: "rename_step", changes: true, kind: "tool", description: "Change the name of a step, as the pipeline shows it (title), or its technical id (id: only when asked for; everything that uses the step follows); not the title inside a chart, that is set_params", params: { step: S, id: S, title: S, pipeline: PIPE }, required: ["step"] },
  { id: "build_pipeline", changes: true, kind: "tool", description: "Several step changes at once, all or nothing, undone as one: a list of {op: add|remove|move|connect|rename|set_params, ...the op's parameters}", params: { ops: { type: "array", items: O }, pipeline: PIPE }, required: ["ops"] },
  { id: "propose_step_settings", kind: "tool", description: "Help choose the settings of a step: from the person's words, or your own params, show a proposal on the step's page; nothing changes yet", params: { step: S, words: S, params: O, pipeline: PIPE }, required: ["step"] },
  { id: "read_step_proposal", kind: "tool", description: "The proposed settings of a step: what each is now and becomes, and what was not understood", params: { step: S, pipeline: PIPE }, required: [] },
  { id: "apply_step_proposal", changes: true, kind: "tool", description: "Fill the proposed settings in the step", params: { step: S, pipeline: PIPE }, required: [] },
  { id: "suggest_next_steps", kind: "tool", description: "What next: three filled-in steps that fit the columns of a dataset or of the step that reads it, such as a chart over time or a total per group", params: { dataset: S, step: S, pipeline: PIPE }, required: [] },
  { id: "add_next_step", changes: true, kind: "tool", description: "Add a suggested next step by its id, such as over_time or per_group", params: { id: S, dataset: S, step: S, pipeline: PIPE }, required: ["id"] },
  { id: "create_variant", changes: true, kind: "tool", description: "Make a variant of a table stored in the model (the base stays as it is); then set_variant_value changes its cells", params: { name: S, of: S, title: S }, required: ["name", "of"] },
  { id: "set_variant_value", changes: true, kind: "tool", description: "Set one value in a variant: the row by its key (such as {name: \"tap_flow\"}) or number, the column and the new value", params: { variant: S, row: { type: ["object", "integer"] }, column: S, value: { type: ["number", "string", "null"] } }, required: ["variant", "row", "column", "value"] },
  { id: "delete_variant", changes: true, kind: "tool", description: "Delete a variant; scenarios that use it no longer do", params: { name: S }, required: ["name"] },
  { id: "create_scenario", changes: true, kind: "tool", description: "Make a scenario from variants (at most one per table); it runs after every model run", params: { name: S, variants: { type: "array", items: S }, title: S }, required: ["name", "variants"] },
  { id: "edit_scenario", changes: true, kind: "tool", description: "Change the title or the variants of a scenario", params: { name: S, variants: { type: "array", items: S }, title: S }, required: ["name"] },
  { id: "delete_scenario", changes: true, kind: "tool", description: "Delete a scenario", params: { name: S }, required: ["name"] },
  { id: "save_model", changes: true, kind: "tool", description: "Save the model as a .qs file (a download); unsaved changes are kept in this browser until then" },
  { id: "export_notebook", changes: true, kind: "tool", description: "Download the notebook as Markdown, HTML (with its charts and maps) or JSON", params: { format: { enum: ["md", "html", "json"] } }, required: [] },
  { id: "undo", kind: "tool", description: "Undo the last change the assistant or a tool made (pipeline, variants, scenarios, texts)" },
  { id: "redo", kind: "tool", description: "Make the last undone change again" },
  // Build recipes, "Start your own pipeline" (owner, 2026-12-21; SPEC-006): a recipe asks which
  // data and columns play which part and a few options, then adds ordinary steps to the pipeline.
  { id: "find_recipes", kind: "tool", description: "The build recipes (ready-made pipelines for a goal: clean, combine or compare files, a report per period or on a map, customers and invoices, fraud, groups and drivers, forecast, predict, surveys) with their purpose, optionally matching words", params: { words: S }, required: [] },
  { id: "open_recipe_catalogue", kind: "tool", description: "Show the person all build recipes in a window, by group, with their purpose and needs, a search and a Start button; words: search for these", params: { words: S }, required: [] },
  { id: "read_recipe", kind: "tool", description: "One build recipe: the tables and columns it needs, its options, and per step what goes in, what happens and what comes out, with the pipeline steps it adds", params: { recipe: S }, required: ["recipe"] },
  { id: "start_recipe", kind: "tool", description: "Start a build recipe in the window “Start your own pipeline” (recipe start: choose data first and get proposals); data: the data names, as a list for start or {table role: name}; words: what the person wants", params: { recipe: S, data: { type: ["array", "object"] }, words: S }, required: [] },
  { id: "use_recipe", changes: true, kind: "tool", description: "Do an analysis with a build recipe in one go: fills in the data and columns, adds the steps to the pipeline, runs them and gives the result; recipe: its id; only to correct the app's proposal: columns {\"table.role\": column}, options {id: value}, data {role: name}", params: { recipe: S, columns: { type: "object" }, options: { type: "object" }, data: { type: "object" } }, required: ["recipe"] },
  { id: "read_recipe_state", kind: "tool", description: "Where the running build recipe is: the current question with its card, the choices (data, columns, options, the columns a rule may use, the proposed recipes) and the answers so far" },
  { id: "answer_recipe_question", kind: "tool", description: "Answer the current question of the running build recipe: data {role: name} (start: {tables: [names]}), columns {\"table.role\": column}, options {id: value}, rules [{name, when, reason}], pick {recipe: id}, confirm true/false; at the run step it runs the pipeline", params: { answer: { type: ["object", "array", "boolean"] } }, required: ["answer"] },
  { id: "build_recipe", changes: true, kind: "tool", description: "At the build step of the running recipe: add its steps to the model pipeline with the answers filled in (replaces the steps of the same recipe when it runs again)" },
  { id: "rerun_recipe", kind: "tool", description: "Start the build recipe this model was built with again, with the answers of last time filled in" },
  // Web search (owner, 2026-12-20): opt-in, off until the person turns it on in Settings (web-search.js).
  { id: "search_reference", kind: "tool", description: "Look up background, a formula or a definition on the internet (Wikipedia): a short excerpt and link per page, in the language given (en, nl); says so when web search is off in Settings", params: { query: S, lang: S, max: I }, required: ["query"] },
  { id: "look_up_term", kind: "tool", description: "The official definition of a statistical term by Eurostat (Statistics Explained on the internet), in English: unemployment rate, at-risk-of-poverty rate, purchasing power parity; says so when web search is off in Settings", params: { term: S }, required: ["term"] },
  { id: "check_fact", kind: "tool", description: "Look up one fact on the internet (Wikidata) to check a number: a subject (Netherlands, Amsterdam) and a property (population, area, inception, unemployment rate), in English; gives the value with its date and source, which can be old; says so when web search is off in Settings", params: { subject: S, property: S }, required: ["subject", "property"] },
  { id: "check_paper", kind: "tool", description: "Scientific publications on the internet: check whether a paper, dataset or software exists by its doi (Crossref, DataCite), or search articles by words in English (DOAJ, open access journals; all: also the other journals, slow); a hit says that it exists, not that it is right; says so when web search is off in Settings", params: { doi: S, words: S, max: I, all: B }, required: [] },
  { id: "web_search", kind: "tool", description: "Search the web with the search engine this installation set up: title, short text and link; only when web search is on and the installation has one", params: { query: S }, required: ["query"] },
  { id: "set_web_search", kind: "tool", description: "Turn web search for the assistant on or off (Settings): on, the search words of a question may go to Wikipedia, Eurostat, Wikidata, Crossref, DataCite, DOAJ and the installation's search engine; works after a reload", params: { on: B } },
  { id: "set_web_source", kind: "tool", description: "Switch one source of web search on or off (Settings): Wikipedia, Statistics Explained (Eurostat), Wikidata, Crossref, DataCite, DOAJ or the installation's search engine; a source that is off is never asked", params: { source: S, on: B }, required: ["source"] },
  { id: "set_data_source", kind: "tool", description: "Switch one connected data source on or off (Settings), such as Eurostat, World Bank, UNICEF or Statistics Canada; a source that is off is not asked for anything", params: { source: S, on: B }, required: ["source"] },
  { id: "list_data_sources", kind: "tool", description: "The connected data sources (statistical offices, central banks, agencies, portals), what each covers and whether it is on or off", params: {} },
  { id: "read_data_terms", kind: "tool", description: "The terms of use of the data in this model, or of one connected source, for the person: may I use, publish or sell it, also commercially, what must I name, what is not allowed, and a link to the full licence", params: { name: S, source: S } },
  { id: "list_web_sources", kind: "tool", description: "Which internet sources web search may ask (Wikipedia, Eurostat, Wikidata, Crossref, DataCite, DOAJ), what each gives and whether it is on or off", params: {} },
];

// Per intent: category, kind, loop, sizes, via, status. Intents that are not
// offered to the loop say which loop tool gives the same facts (via).
const ALL = "All (fixed)";
export const META = {
  // Commands and questions of the command bar (phrase packs, ✦).
  run_model: tool("Runs and results", "R", { fixed: ALL }), run_analysis: tool("Runs and results", "R", { fixed: ALL }),
  stop_run: tool("Runs and results", "R", { fixed: ALL }),
  go_notebook: m("Navigation", "U", { fixed: ALL }), go_log: m("Navigation", "U", { fixed: ALL }), go_data: m("Navigation", "U", { fixed: ALL }),
  go_scenarios: m("Navigation", "U", { fixed: ALL }), go_pipeline: m("Navigation", "U", { fixed: ALL }), go_analysis: m("Navigation", "U", { fixed: ALL }),
  go_model: m("Navigation", "U", { fixed: ALL }), go_overview: m("Navigation", "U", { fixed: ALL }),
  delete_cell: tool("Notebook", "W", { fixed: ALL }), delete_answers: m("Notebook", "W", { fixed: ALL }),
  restore_run_pipeline: tool("Runs and results", "W"), restore_cells: tool("Notebook", "W", { fixed: ALL }),
  export_result: tool("Output", "W", { fixed: ALL }), chart_type: tool("Runs and results", "W", { fixed: ALL }), set_chart_size: tool("Runs and results", "W", { fixed: ALL }),
  copy_branch: tool("Pipeline and steps", "W", { fixed: ALL }), add_step: tool("Pipeline and steps", "W", { fixed: ALL }),
  make_tour: tool("Tour", "W", { fixed: ALL }), review_concepts: m("Concepts and relations", "L", { fixed: ALL, via: "read_review" }),
  start_tour: m("Tour", "U", { fixed: ALL }), help: m("Navigation", "L", { fixed: ALL, via: "list_help" }), where_am_i: m("Model", "L", { fixed: ALL, via: "read_workspace" }),
  theme_dark: m("Navigation", "U", { fixed: ALL }), theme_light: m("Navigation", "U", { fixed: ALL }), text_mode: m("Navigation", "U", { fixed: ALL }),
  chart_size_help: m("App and help", "L", { fixed: ALL, via: "read_help" }), explain_model: m("Model", "L", { fixed: ALL, via: "read_model" }), describe_chart: m("Runs and results", "L", { fixed: ALL, via: "read_series" }),
  scenarios: m("Runs and results", "L", { fixed: ALL, via: "read_scenarios" }), catalogue: m("Pipeline and steps", "L", { fixed: ALL, via: "find_steps" }),
  discover: m("Data and sources", "L", { fixed: ALL, via: "find_sources_for_question" }), sources: m("Data and sources", "L", { fixed: ALL, via: "read_relations" }), data_terms: m("Data and sources", "L", { fixed: ALL, via: "read_data_terms" }),
  dominance: m("Runs and results", "L", { fixed: ALL, via: "why_dominance" }), runbook: m("Runs and results", "L", { fixed: ALL, via: "read_pipeline" }),
  notebook: m("Notebook", "L", { fixed: ALL, via: "list_cells" }), pipeline: m("Runs and results", "L", { fixed: ALL, via: "read_run" }),
  why: m("Runs and results", "L", { fixed: ALL, via: "why_chain" }), explain_term: m("App and help", "L", { fixed: ALL, via: "read_term" }),
  explain_result: m("Runs and results", "L", { fixed: ALL, via: "read_result" }), show_rows: m("Data and sources", "L", { fixed: ALL, via: "read_data_rows" }),
  summarise: m("Data and sources", "L", { fixed: ALL, via: "read_dataset" }), columns: m("Data and sources", "L", { fixed: ALL, via: "read_dataset" }),
  // Tools that already were in the registry (QuoptStudio.do).
  list_data_hosts: tool("Data and sources", "L"), add_data_host: tool("Data and sources", "W"), remove_data_host: tool("Data and sources", "W"),
  find_public_sources: tool("Data and sources", "L"), read_public_source: tool("Data and sources", "L"),
  cbs_search: tool("Data and sources", "L"), cbs_table: tool("Data and sources", "L"), cbs_preview: tool("Data and sources", "L"),
  read_tour: tool("Tour", "L"), add_tour_step: tool("Tour", "W"), edit_tour_step: tool("Tour", "W"), delete_tour_step: tool("Tour", "W"), tour_step: m("Tour", "U"), end_tour: m("Tour", "U"),
  read_water: tool("Notebook", "L"), show_water: tool("Notebook", "U"),
  read_map: tool("Notebook", "L"), set_map_area: tool("Notebook", "U"), set_map_layer: tool("Notebook", "U"), show_map_places: tool("Notebook", "U"), keep_map_area: tool("Notebook", "W"),
  read_sliders: tool("Notebook", "L"), set_slider: tool("Notebook", "U"), keep_choices: tool("Notebook", "W"), add_slider: tool("Notebook", "W"), edit_slider: tool("Notebook", "W"), delete_slider: tool("Notebook", "W"),
  read_questions: tool("Notebook", "L"), add_question: tool("Notebook", "W"), edit_question: tool("Notebook", "W"), delete_question: tool("Notebook", "W"), read_calculation: tool("Notebook", "L"), show_calculation: m("Navigation", "U"), set_calculation_note: tool("Notebook", "W"),
  read_calculation_log: tool("Runs and results", "L"), show_formula: m("Navigation", "U", { fixed: ALL }), download_formula: tool("Output", "W"),
  read_time: tool("Notebook", "L"), show_time: tool("Notebook", "U", { fixed: ALL }), set_time_bar: tool("Notebook", "W"), delete_time_bar: tool("Notebook", "W"),
  read_story: tool("Notebook", "L"), add_story_block: tool("Notebook", "W"), edit_story_block: tool("Notebook", "W"), delete_story_block: tool("Notebook", "W"), set_notebook_view: tool("Notebook", "W"), read_refresh: tool("Notebook", "L"), refresh_now: tool("Runs and results", "R"), pause_refresh: tool("Notebook", "U", { fixed: ALL }), show_view: m("Navigation", "U"),
  read_report: tool("Output", "L"), make_embed_code: tool("Output", "L"), write_code_step: tool("Pipeline and steps", "W", { sizes: ["M"] }),
  export_xmile_model: tool("Pipeline and steps", "W"), import_xmile_model: tool("Pipeline and steps", "W"),
  read_publication: tool("Output", "L"), download_publication: tool("Output", "W"),
  read_dashboard: tool("Output", "L"), set_dashboard_filter: tool("Output", "W"), download_dashboard: tool("Output", "W"), download_report: tool("Output", "W"),
  list_examples: tool("Model", "L"), read_model_texts: tool("Model", "L"), edit_model_text: tool("Model", "W"), remember_alias: tool("Model", "W"),
  zoom_map: tool("Notebook", "U"),
  show_chart_full_size: m("Navigation", "U", { fixed: ALL }), read_assistant_size: tool("App and help", "L"), set_assistant_size: m("App and help", "U"), reload_language_model: m("App and help", "U", { fixed: ALL }), set_load_at_start: m("App and help", "U"), set_background_download: m("App and help", "U"),
  set_main_variable: tool("Runs and results", "W"), read_review: tool("Concepts and relations", "L"), delete_relation: tool("Concepts and relations", "W"),
  list_terms: tool("App and help", "L"), read_term: tool("App and help", "L"), open_term: m("Navigation", "U"),
  list_concepts: tool("Concepts and relations", "L"), read_relations: tool("Concepts and relations", "L"), map_series: tool("Concepts and relations", "W"),
  propose_relation: tool("Concepts and relations", "W"), confirm_relation: m("Concepts and relations", "W", { note: "a person confirms; never offered to the language model" }),
  set_data_source: m("Data and sources", "U"), list_data_sources: tool("Data and sources", "L"), read_data_terms: tool("Data and sources", "L"),
  office_search: tool("Data and sources", "L"), office_table: tool("Data and sources", "L"), add_office_data: tool("Data and sources", "W"),
  sdmx_search: m("Data and sources", "L", { via: "find_sources_for_question" }), sdmx_table: tool("Data and sources", "L"), sdmx_preview: m("Data and sources", "L", { via: "sdmx_table" }),
  list_map_layers: tool("Data and sources", "L"), add_map_data: tool("Data and sources", "W"), prepare_map_overview: tool("Data and sources", "W"),
  owid_search: tool("Data and sources", "L"), owid_table: tool("Data and sources", "L"), add_owid_data: tool("Data and sources", "W"),
  wb_search: tool("Data and sources", "L"), wb_table: tool("Data and sources", "L"), add_wb_data: tool("Data and sources", "W"),
  add_cbs_data: tool("Data and sources", "W"), add_sdmx_data: tool("Data and sources", "W"), add_data: tool("Data and sources", "W"), add_table_data: tool("Data and sources", "W"), embed_data: tool("Data and sources", "W"),
  read_column_names: tool("Data and sources", "L"), set_column_name: tool("Data and sources", "W"), remove_column_name: tool("Data and sources", "W"), propose_column_names: tool("Data and sources", "R"), refresh_column_names: tool("Data and sources", "W"),
  read_stored_data: tool("Data and sources", "L"), check_new_data: tool("Data and sources", "L"), replace_data: m("Data and sources", "W", { note: "a person confirms after seeing what changes; never offered to the language model" }),
  list_model_file_data: tool("Data and sources", "L"), copy_model_file_data: tool("Data and sources", "W"),
  find_sources_for_question: tool("Data and sources", "L"), read_data_rows: tool("Data and sources", "L"), find_data_rows: tool("Data and sources", "L"), open_data_rows: tool("Navigation", "U"),
  open_add_data: m("Navigation", "U"), open_model: m("Model", "W", { note: "throws the open model away; only the person opens another model" }),
  read_diagnostics: tool("App and help", "L"), reload_step_types: tool("App and help", "R"), list_drafts: tool("App and help", "L"), open_draft: m("App and help", "W"), discard_draft: m("App and help", "W"), read_tabs: tool("App and help", "L"), take_over_editing: m("App and help", "W", { note: "moves editing from another tab; the person chooses Edit here" }), use_assistant_here: m("App and help", "W", { note: "takes the assistant from another tab; the person chooses Use it here" }),
  read_version: tool("App and help", "L"), list_help: tool("App and help", "L"), read_help: tool("App and help", "L"), open_help: m("Navigation", "U"),
  read_support: tool("App and help", "L"), storage_status: tool("App and help", "L"), read_question_sharing: m("App and help", "L", { via: "read_help" }), set_question_sharing: m("App and help", "U", { note: "consent of the person; never offered to the language model" }), find_steps: tool("Pipeline and steps", "L"),
  list_modules: tool("Pipeline and steps", "L"), explain_step_result: tool("Pipeline and steps", "L"), read_step: tool("Pipeline and steps", "L"),
  debug_code: tool("Pipeline and steps", "R"),
  find_repairs: tool("Pipeline and steps", "L"), apply_repair: tool("Pipeline and steps", "W"), propose_code_repair: tool("Pipeline and steps", "U", { note: "changes nothing: the person uses the proposal in the step pane and then approves the code" }),
  set_params: tool("Pipeline and steps", "W"),
  suggest_next_steps: tool("Pipeline and steps", "L"), add_next_step: tool("Pipeline and steps", "W"),
  propose_step_settings: tool("Pipeline and steps", "U"), read_step_proposal: tool("Pipeline and steps", "L"), apply_step_proposal: tool("Pipeline and steps", "W"),
  // The tool loop's own tools.
  read_workspace: tool("Model", "L"), search_model: tool("Model", "L"), read_model: tool("Model", "L"),
  list_variables: tool("Model", "L"), read_variable: tool("Model", "L"), read_loops: tool("Model", "L"), read_series: tool("Runs and results", "L"), explain_series: tool("Runs and results", "L"),
  read_pipeline: tool("Pipeline and steps", "L"), read_module: tool("Pipeline and steps", "L"), read_result: tool("Runs and results", "L"),
  read_dataset: tool("Data and sources", "L"), read_run: tool("Runs and results", "L"), list_runs: tool("Runs and results", "L"),
  read_log: tool("Runs and results", "L"), list_cells: tool("Notebook", "L"), read_conversation: tool("Notebook", "L"), clear_conversation: tool("Notebook", "W"), read_cell: tool("Notebook", "L"),
  read_variants: tool("Model", "L"), read_scenarios: tool("Model", "L"),
  compute: tool("Runs and results", "R"), compare_scenarios: tool("Runs and results", "R"), why_chain: tool("Runs and results", "R"),
  why_causes: tool("Runs and results", "R"), why_loops: tool("Runs and results", "R"), why_loop_score: tool("Runs and results", "R"),
  why_compare: tool("Runs and results", "R"), why_dominance: tool("Runs and results", "R"), explain_contribution: tool("Runs and results", "R"),
  explain_prediction: tool("Runs and results", "R"), explain_spread: tool("Runs and results", "R"), ask_analysis: tool("Data and sources", "R"), calculate_once: tool("Data and sources", "R"), ...Object.fromEntries(["find_data", "query_data", "query_sql", "compare_row"].map((id) => [id, tool("Data and sources", id === "find_data" ? "L" : "R", { sizes: ["XS", "S", "M"] })])), read_calculated: tool("Data and sources", "L"), check_numbers: tool("Data and sources", "L"), add_calculation: tool("Pipeline and steps", "W"), read_question_kind: tool("App and help", "R"),
  run_scenario: tool("Runs and results", "R"),
  remove_step: tool("Pipeline and steps", "W"), move_step: tool("Pipeline and steps", "W"), connect_step: tool("Pipeline and steps", "W"),
  rename_step: tool("Pipeline and steps", "W"), build_pipeline: tool("Pipeline and steps", "W", { sizes: ["M"] }),
  create_variant: tool("Model", "W"), set_variant_value: tool("Model", "W"), delete_variant: tool("Model", "W"),
  create_scenario: tool("Model", "W"), edit_scenario: tool("Model", "W"), delete_scenario: tool("Model", "W"),
  save_model: tool("Model", "W"), export_notebook: tool("Notebook", "W"), undo: tool("App and help", "W"), redo: tool("App and help", "W"),
  find_recipes: tool("Pipeline and steps", "L"), open_recipe_catalogue: tool("Pipeline and steps", "U"), read_recipe: tool("Pipeline and steps", "L"), read_recipe_state: tool("Pipeline and steps", "L"),
  start_recipe: tool("Pipeline and steps", "U"), use_recipe: tool("Pipeline and steps", "W"), answer_recipe_question: tool("Pipeline and steps", "R"), build_recipe: tool("Pipeline and steps", "W"), rerun_recipe: tool("Pipeline and steps", "U"),
  ...Object.fromEntries(["search_reference", "look_up_term", "check_fact", "check_paper", "web_search"].map((id) => [id, tool("Web search", "L", { sizes: ["XS", "S", "M"] })])), set_web_search: m("Web search", "U"), set_web_source: m("Web search", "U"), list_web_sources: tool("Web search", "L"),
};

// The loop's control steps: not intents (they have no handler), but part of the catalogue.
export const LOOP_CONTROLS = [
  { id: "answer", description: "The final answer in words; every number in it must come from a tool result" },
  { id: "ask_user", description: "Ask the person one short question with up to four options, instead of guessing" },
];

export const CATEGORIES = ["Model", "Data and sources", "Pipeline and steps", "Runs and results", "Notebook", "Output", "Concepts and relations", "Tour", "Web search", "App and help", "Navigation"];

// Tools for a part of the notebook that the model does not have are left out of the list for the
// language model: the list goes into every question, and a small context has little room. The tools
// that start such a part (add_story_block, add_question, add_slider) always stay.
const PART = { story: ["read_story", "edit_story_block", "delete_story_block", "read_calculation", "set_calculation_note", "set_time_bar"], questions: ["read_questions", "edit_question", "delete_question"],
  sliders: ["read_sliders", "set_slider", "keep_choices", "edit_slider", "delete_slider"], time: ["read_time", "show_time", "delete_time_bar"] };
const STORED = ["read_stored_data", "check_new_data"]; // only where a table is stored with its source
// Tools that can only fail otherwise: made for data without a pipeline, for a model with something to calculate, after a calculation.
const hasData = (m) => Object.keys(m?.data ?? {}).length > 0, hasSteps = (m) => !!m?.pipeline?.steps?.length;
const hasNames = (m) => Object.values(m?.data ?? {}).some((d) => d?.column_names);
const hasMap = (m) => Array.isArray(m?.notebook?.story) && m.notebook.story.some((b) => b?.type === "map");
const hasWater = (m) => Array.isArray(m?.notebook?.story) && m.notebook.story.some((b) => b?.type === "water");
const refreshes = (m) => m?.notebook?.view?.refresh > 0;
const drawsMap = (m) => !!m?.pipeline?.steps?.some((s) => s.module === "viz.map");
const NEEDS = { zoom_map: drawsMap, read_refresh: refreshes, refresh_now: refreshes, pause_refresh: refreshes, read_water: hasWater, show_water: hasWater, ...Object.fromEntries(["read_map", "set_map_area", "set_map_layer", "show_map_places", "keep_map_area"].map((id) => [id, hasMap])), prepare_map_overview: (m) => Object.values(m?.data ?? {}).some((d) => d?.map_service), read_column_names: hasData, set_column_name: hasData, propose_column_names: hasData, remove_column_name: hasNames, refresh_column_names: (m) => Object.values(m?.data ?? {}).some((d) => /^https:|\.(sav|zsav|dta)$/i.test(d?.source ?? "")),
  read_question_kind: (m) => hasData(m) && !hasSteps(m), calculate_once: (m) => hasData(m) || hasSteps(m), find_data: (m) => hasData(m) || hasSteps(m), query_data: (m) => hasData(m) || hasSteps(m), compare_row: (m) => hasData(m) || hasSteps(m), query_sql: (m) => hasData(m) || hasSteps(m), check_numbers: (m) => hasData(m) || hasSteps(m), make_embed_code: (m) => hasData(m) || hasSteps(m), add_calculation: (m, now) => !!now?.calculated, read_calculated: (m, now) => !!now?.calculated,
  suggest_next_steps: hasData, add_next_step: hasData, propose_step_settings: hasSteps, read_step_proposal: (m, now) => !!now?.proposal, apply_step_proposal: (m, now) => !!now?.proposal,
  find_repairs: (m, now) => !!now?.mistakes, apply_repair: (m, now) => !!now?.mistakes, propose_code_repair: (m, now) => !!now?.codeStopped };
export const loopFits = (id, model, now = {}) => (!NEEDS[id] || NEEDS[id](model, now)) && (!STORED.includes(id) || Object.values(model?.data ?? {}).some((d) => d?.refresh)) && Object.entries(PART).every(([k, ids]) => !ids.includes(id) || (k === "time" ? !!model?.notebook?.time : Array.isArray(model?.notebook?.[k]) && model.notebook[k].length > 0));

// The tools that look something up on the internet: all that a language model with tools: "internet"
// in config.js may use (owner, 2026-12-25). mustLookUp stands where a tool runs, whatever the list offered.
export const LOOKUPS = ["search_reference", "look_up_term", "check_fact", "check_paper", "web_search"];
export const looksUp = (id) => LOOKUPS.includes(id);
// The tools that read the data and the results and change nothing: for every size (owner, 2026-12-27).
export const DATA_TOOLS = ["compare_row", "query_data", "find_data", "query_sql"];
export const readsData = (id) => DATA_TOOLS.includes(id);
export function mustLookUp(id) {
  if (!looksUp(id) && !readsData(id)) throw new Error(`${id} was not run: this language model may only read the data and look things up on the internet`);
}

// Whether a size may use an intent in the tool loop.
export function loopAllows(id, size) {
  const x = META[id];
  return !!x?.loop && (x.sizes ?? LOOP).includes(size);
}

// One row of the catalogue for an intent (for AI_TOOLS.md and the tests).
export function catalogueRow(it) {
  const x = META[it.id] ?? {};
  const reach = it.kind === "tool" ? "script" : it.kind === "question" ? "phrase, ✦" : "phrase";
  return {
    id: it.id, category: x.category ?? "", kind: x.kind ?? "", confirm: !!it.changes,
    reach: x.loop ? `${reach}, loop` : reach,
    sizes: [x.fixed, x.loop ? (x.sizes ?? LOOP).join(", ") + " (loop)" : null].filter(Boolean).join("; ") || "—",
    via: x.via ?? "", description: it.description, note: x.note ?? "",
  };
}
