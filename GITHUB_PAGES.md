<!-- Copyright (C) 2026 Quopt IT Services B.V. SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-Quopt-Commercial. Dual licensed: AGPL-3.0 or a commercial licence, see LICENSING.md. -->
# How Quopt publishes the Community Edition

This page is for the maintainers of Quopt Studio. The Community Edition is at <https://community.quopt.com/>. GitHub Pages serves the app, and the language models come from Hugging Face.

## Publish

1. In *Settings › Pages*, the source is **GitHub Actions** and the custom domain is `community.quopt.com`. Fill in a domain there before you change the DNS: otherwise somebody else could claim it on GitHub.
2. The DNS has a `CNAME` record with the name `community` and the value `quopt.github.io`, without the name of the repository.
3. *Enforce HTTPS* is on. The app does not start without https. GitHub can need 24 hours for the certificate.
4. Open *Actions › Publish on GitHub Pages* and click **Run workflow**. A push does not change the site.

Help and the opening page show who runs the site, from *Settings › Secrets and variables › Actions › Variables*:

| Variable | Meaning |
|---|---|
| `OPERATOR` | The person or organisation that runs the site |
| `SUPPORT_EMAIL`, `COMPANY_ADDRESS`, `KVK`, `VAT` | Contact and company details |
| `EMBED_BLOCKED` | Websites that may not show models with `<q-studio>`, with a comma between them |

`tools/pages` holds the opening page. The workflow fills in the examples and who runs the site.

## Versions

Every tag such as `v1.0.0` becomes a version of its own when the workflow runs, and a website can stay on it with `<q-studio version="1.0.0">`.

- Without `version`, or with `version="latest"`, a model opens in the newest version. Before the first tag that is the main branch.
- A tag must be made from a commit that has `tools/build_pages.py`.
- The newest 20 versions are kept, each also as a site such as `https://community.quopt.com/1.0.0/`.

## The language models

The assistant works on the site itself, not in `<q-studio>`. The first time, the browser downloads the model from Hugging Face: 2.4 GB for size XS, 3.4 GB for S, 6.4 GB for M. After that it is on the visitor's computer. The app asks for one fixed revision, so the file never changes by itself.

## Limits

- GitHub allows a site of 1 GB and about 100 GB of traffic a month ([limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)).
- GitHub Pages is not meant for running an online business or a commercial online service.
- GitHub Pages cannot send security headers. The app has its own Content-Security-Policy and refuses to run inside another page.
- Hugging Face limits how much one address may ask, and can be out of reach. The rest of the app then still works.
