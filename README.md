<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# Quopt Studio

The browser app of Quopt Studio: an AI-first workspace for statistics and simulation models. Everything is computed in the visitor's browser: Python (Pyodide) in Web Workers, an optional language model on the visitor's own GPU (WebGPU). No build step.

- `workspace.html` and the modules in `compute/`, `editor/`, `llm/` and `workspace/`: the app.
- `python/`: the Python core (`qstudio/`) and every step type (`modules/`: a JSON definition, the Python code and an explanation page), which the browser loads into Pyodide as `python/manifest.json` lists them. After a change in a JSON definition, run `python app/tools/bundle_step_types.py`: the page reads all definitions from `python/step-types.json`.
- `data/`: the trusted data hosts, the public sources and the search index of statistical tables.
- `tools/fetch_vendor.py`: downloads what the app loads from others (Pyodide, WebLLM, the model code and the language model weights) into `vendor/` next to this folder, checked against their published SHA-256.
- `THIRD_PARTY_NOTICES.md` and `licenses/`: the parts made by others and their licences.

To run it on a server, or on your own computer in a container, see [quopt-studio-deploy](https://github.com/Quopt/quopt-studio-deploy). The example models are in [quopt-studio-examples](https://github.com/Quopt/quopt-studio-examples).

## Show a model on your own website

Put a `.qs` file on your website and paste two lines in the page. Every website may do this, and one page can hold several models.

```html
<q-studio qs="models/my-model.qs" start="notebook" topbar="off" icon-log="off"></q-studio>
<script async src="https://studio.quopt.com/app/q-studio.js"></script>
```

With attributes you choose the start page, the top bar, the side bar and each of its icons, the reader view or the full view, the height, and whether the model runs. [EMBED.md](EMBED.md) explains them all, and what your website needs.

### Everything from GitHub

Without a server of your own, GitHub Pages can serve Quopt Studio and GitHub your models. The assistant then gets its language models from Hugging Face. You can also keep a website on one version:

```html
<q-studio qs="https://raw.githubusercontent.com/<account>/<repository>/main/my-model.qs" version="1.0.0"></q-studio>
<script async src="https://<account>.github.io/quopt-studio/app/q-studio.js"></script>
```

First publish the site with the workflow *Publish on GitHub Pages*, and tag a version. [GITHUB_PAGES.md](GITHUB_PAGES.md) explains how, with the limits and what to say about privacy.

Dual licensed: AGPL-3.0 or a commercial licence from Quopt IT Services B.V. (see LICENSE and LICENSING.md).

For AI agents that make `.qs` files: see [quopt-studio-agent-kit](https://github.com/Quopt/quopt-studio-agent-kit).
