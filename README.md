<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Quopt Studio

**[Try it for yourself](https://open.quopt.com/)**

Will a queue build up at the clinic? How does an epidemic change when people get scared? Should you switch doors in the Monty Hall problem? Quopt Studio lets you find out: open a model, press **Run**, change a number and see what happens.

![The World3 model in Quopt Studio: its results in the notebook, with charts and suggested questions](.github/quopt-studio.png)

It is a workspace for statistics, simulation and data analysis that runs in your browser. There is nothing to install and no account.

- **Start with an example.** There are more than 130, in fields from physics to finance: the rabbits and foxes of Lotka and Volterra, the World3 model of *The Limits to Growth*, Prussian soldiers killed by horse kicks, the beer game. Take one apart, or make it your own.
- **Build with blocks, not code.** A model is a row of steps. There are [more than 140 kinds](steps/README.md), from a t-test and a forecast to a survival curve, a map and a discrete-event simulation. Each one explains its theory, with an example and the pitfalls. You can add your own Python too.
- **Use real figures.** Get public data straight from Eurostat, the OECD, the World Bank, CBS and other institutes, or open your own Excel or CSV file.
- **Ask why.** An optional AI assistant explains the results and helps you change the model. Its language model runs on your own graphics card.
- **See the formulas.** Type `/formula` to read, step by step, how a result was calculated. For the most used statistics and for simulations you see the formulas with your own figures filled in.
- **Tell the story.** Compare scenarios, collect charts and text in a notebook, and show the model on your own website.

A model is one `.qs` file, so you can save it, share it and open it again.

**What others can see:** the files you open and the results stay in your browser. The website you load Quopt Studio from sees your IP address, and so do the institutes whose data you use. They can also receive your search words. On a site that offers it, you can choose to share your questions about the examples; that is off until you turn it on. *Help › Privacy* in the app has the details.

**Quopt Studio is experimental.** Results can be wrong, so check every number that matters against another source.

## Documentation

The [reading guide](READING_GUIDE.md) shows which page you need. Two to start with:

- [The step types](steps/README.md): what each step does, by subject.
- [Make your model easy for the AI assistant](MODEL_FOR_AI.md): how to name and build your tables.

## Show a model on your own website

[![A web page with a working model in it: a village of one hundred people, a bar to choose the year, and a chart to 2050](.github/embed-example.png)](https://open.quopt.com/embed-example.html)

**[See this page work](https://open.quopt.com/embed-example.html).** The model on it is *Who does the work in 2050?* It takes these two lines of HTML:

```html
<q-studio version="1.1.0" qs="https://raw.githubusercontent.com/Quopt/quopt-studio-examples/v1.1.0/institutes/cbs-work-in-2050.qs" sidebar="off" topbar="off" run="auto" height="900"></q-studio>
<script async src="https://open.quopt.com/app/q-studio.js"></script>
```

For a model of your own, put your `.qs` file in a public GitHub repository or on your own website, and give its address in `qs`. `version` and the `v1.1.0` in the address keep your page on that release, also when a newer one comes out; without `version` it always shows the newest. One page can hold several models. With attributes you choose the start page, the top bar, the side bar, the height and more: [EMBED.md](EMBED.md) explains them all.

**This comes from GitHub, so GitHub's limits can apply.** In this example your page gets both the model and Quopt Studio from GitHub. With many visitors, GitHub can slow requests down or refuse them, and then the model does not show ([limits of GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)). GitHub also sees the IP address of your visitors.

## Share a model with a link

A link can open Quopt Studio with a model already in it. Name the model after `?model=`:

**[open.quopt.com/app/workspace.html?model=models/rabbits_foxes_sd.qs](https://open.quopt.com/app/workspace.html?model=models/rabbits_foxes_sd.qs)**

It works for every example, and for your own models when you run Quopt Studio on your own server. Put the `.qs` file on that server, for example in a folder `shared` next to `app`, and send the link:

```
https://studio.example.org/app/workspace.html?model=shared/my-model.qs
```

Whoever opens the link gets the whole workspace with your model in it, to run and to change. Changes stay in their own browser; your file stays as it is. The model does not appear in the list of examples, but it is not secret: anyone with the link can open and download it. The file must be on the same server as Quopt Studio. For a model that is somewhere else, use the two lines of HTML above, or send the `.qs` file itself.

## Make a model with an AI agent

For AI agents that make `.qs` files: see [quopt-studio-agent-kit](https://github.com/Quopt/quopt-studio-agent-kit).

## What is in this repository

Everything is computed in the visitor's browser: Python (Pyodide) in Web Workers, and the language model with WebGPU. There is no build step.

- `workspace.html` and the modules in `compute/`, `editor/`, `llm/` and `workspace/`: the app.
- `steps/`: one folder per step type, with everything about it: the definition, the Python code, the explanation page, the words per language and an example. [GUIDE.md](steps/GUIDE.md) says how to add one, [README.md](steps/README.md) lists them all.
- `recipes/`, `sources/`, `connectors/`: one folder per build recipe and per public data source, and one file per kind of interface ([GUIDE.md](sources/GUIDE.md)).
- `python/`: the Python core (`qstudio/`). The browser loads it and the step types into Pyodide as `python/manifest.json` lists them. That list, and every other that follows from the folders, is written by `tools/catalogue.py`. The page reads all definitions from one file, `python/step-types.json`; it is not in git, because the local server and the publication make it themselves (`tools/bundle_step_types.py`). The publication also puts the Python, the recipes and the scripts in a few files, for a faster start.
- `data/`: the trusted data hosts, the public sources and the search index of statistical tables.
- `tools/fetch_vendor.py`: downloads what the app loads from others (Pyodide, WebLLM, the model code and the language model weights) into `vendor/` next to this folder, checked against their published SHA-256.
- `THIRD_PARTY_NOTICES.md` and `licenses/`: the parts made by others and their licences.

The example models are in [quopt-studio-examples](https://github.com/Quopt/quopt-studio-examples).

## Licence

Dual licensed: AGPL-3.0 or a commercial licence from Quopt IT Services B.V. See [LICENSE](LICENSE) and [LICENSING.md](LICENSING.md). The names "Quopt" and "Quopt Studio" and the logo are not part of the licence.
