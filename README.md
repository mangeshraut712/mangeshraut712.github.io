<div align="center">

# Mangesh Raut · Portfolio

**Software engineering. Considered design. Work you can inspect.**

My portfolio brings together the systems I build, the decisions behind them, and the technology I write about. Built with native web standards, an Apple-inspired interface, and AssistMe, an assistant that can help you explore the work.

[Explore the portfolio](https://mangeshraut712.github.io/mangeshrautarchive/) · [Projects](https://mangeshraut712.github.io/mangeshrautarchive/#projects) · [Case studies](https://mangeshraut712.github.io/mangeshrautarchive/case-studies/) · [Journal](https://mangeshraut712.github.io/mangeshrautarchive/blog/) · [Privacy](https://mangeshraut712.github.io/mangeshrautarchive/privacy.html) · [Accessibility](https://mangeshraut712.github.io/mangeshrautarchive/accessibility.html) · [Documentation](docs/README.md)

[![Pages CI](https://img.shields.io/github/actions/workflow/status/mangeshraut712/mangeshraut712.github.io/deploy.yml?branch=main&style=flat-square&label=Pages%20CI)](https://github.com/mangeshraut712/mangeshraut712.github.io/actions/workflows/deploy.yml)
[![Node 22–26](https://img.shields.io/badge/Node-22–26-339933?style=flat-square)](package.json)
[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776ab?style=flat-square)](pyproject.toml)
[![MIT](https://img.shields.io/badge/Code-MIT-0071e3?style=flat-square)](LICENSE)

</div>

|                                   Light                                    |                                   Dark                                   |
| :------------------------------------------------------------------------: | :----------------------------------------------------------------------: |
| ![Portfolio homepage in light mode](docs/screenshots/home-1440-light.webp) | ![Portfolio homepage in dark mode](docs/screenshots/home-1440-dark.webp) |

Real screenshots of the live website, captured November 9, 2026. [View the gallery and capture details](docs/screenshots/README.md). Live music, counters, and service status can change.

[Experience](#1-the-experience) · [Architecture](#2-how-it-works) · [Run locally](#3-run-locally) · [Verification](#4-engineering-and-verification) · [Contributing](#5-maintenance-and-contribution)

Open a case study for the design decisions behind a project. For changes to the site, start with its architecture and publishing guides.

[Architecture](ARCHITECTURE.md) · [Design system](docs/DESIGN.md) · [Article guide](docs/BLOG_AUTHORING.md)

## 1. The experience

- **Portfolio and projects.** My background, experience, education, publications, résumé, and repository case studies, with filters and project previews. Choose a section in the command palette with Enter to continue keyboard navigation there. Escape restores focus to the previously focused element, including a section.
- **A journal with evidence.** Twenty-four technology articles across January–December 2026, including OpenAI Skydive and Google Gemini Agent: primary sources, worked examples, comparison tables, credited publisher images, and reading resources. New articles use [canonical Markdown sources](content/blog/) and the [Field Notes authoring guide](docs/BLOG_AUTHORING.md). Publication dates and editorial review dates remain distinct.
- **AssistMe.** Streaming answers, Markdown, code and mathematics, supported attachments, and browser actions that help visitors find relevant work. Provider availability and voice support depend on configuration and device capabilities.
- **Systems you can inspect.** Architecture notes, a service monitor, engineering workflows, and a changelog that records what changed and who helped build it.
- **A personal side.** A travel atlas, the tools I use, recently played music, world clocks, and contact and calendar features. Reminder search preserves the cursor and text selection while filtering and waits for composed text before updating results.

| Explore                                                                         | What is inside                                          |
| ------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [Projects](https://mangeshraut712.github.io/mangeshrautarchive/#projects)       | Repository facts, README imagery, filters, and previews |
| [Journal](https://mangeshraut712.github.io/mangeshrautarchive/blog/)            | Research, practical examples, source links, and RSS     |
| [Systems](https://mangeshraut712.github.io/mangeshrautarchive/systems.html)     | Architecture and engineering decisions                  |
| [Monitor](https://mangeshraut712.github.io/mangeshrautarchive/monitor.html)     | Service probes and operational diagnostics              |
| [Travel](https://mangeshraut712.github.io/mangeshrautarchive/travel.html)       | Places, routes, and an on-demand globe                  |
| [Uses](https://mangeshraut712.github.io/mangeshrautarchive/uses.html)           | Hardware, tools, and the development workflow           |
| [Changelog](https://mangeshraut712.github.io/mangeshrautarchive/changelog.html) | Releases, fixes, attribution, and verified commit links |

<details>
<summary><strong>See more of the website in both themes</strong></summary>

| Surface   | Light                                                           | Dark                                                          |
| --------- | --------------------------------------------------------------- | ------------------------------------------------------------- |
| Journal   | ![Journal, light](docs/screenshots/journal-1440-light.webp)     | ![Journal, dark](docs/screenshots/journal-1440-dark.webp)     |
| Systems   | ![Systems, light](docs/screenshots/systems-1440-light.webp)     | ![Systems, dark](docs/screenshots/systems-1440-dark.webp)     |
| Monitor   | ![Monitor, light](docs/screenshots/monitor-1440-light.webp)     | ![Monitor, dark](docs/screenshots/monitor-1440-dark.webp)     |
| Travel    | ![Travel, light](docs/screenshots/travel-1440-light.webp)       | ![Travel, dark](docs/screenshots/travel-1440-dark.webp)       |
| Uses      | ![Uses, light](docs/screenshots/uses-1440-light.webp)           | ![Uses, dark](docs/screenshots/uses-1440-dark.webp)           |
| Changelog | ![Changelog, light](docs/screenshots/changelog-1440-light.webp) | ![Changelog, dark](docs/screenshots/changelog-1440-dark.webp) |

</details>

The design uses system typography, clear hierarchy, blue actions, visible focus states, and light/dark themes. [Design rules](docs/DESIGN.md) cover responsive layouts, motion, contrast, and controls. This independent portfolio is not affiliated with Apple.

## 2. How it works

```mermaid
flowchart LR
    Visitor[Browser: HTML / CSS / ES modules] --> Pages[GitHub Pages: static site]
    Visitor --> Worker[Cloudflare Worker: active edge API]
    Visitor -. Local development .-> Python[FastAPI]
    Worker --> Models[OpenRouter]
    Python --> Models
    Worker --> Services[GitHub / media / calendar / Supabase]
    Python --> Services
```

GitHub Pages hosts the production frontend. The Cloudflare Worker handles the active edge API. FastAPI provides local development and an optional serverless backend; the [Vercel mirror](https://mangeshrautarchive.vercel.app/) publishes only the static bundle from main. Both hosts use the same Worker. Run `node scripts/deployment/verify-deployment-sync.js --remote --parity` to compare their releases. Chat streams from the API to the browser as newline-delimited JSON. Model selection belongs to the service configuration, not the client.

| Directory                                        | Responsibility                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| [src/](src/)                                     | Page shells, native ES modules, vanilla CSS, public data and media     |
| [workers/assistme-chat/](workers/assistme-chat/) | Edge routing, streaming, integrations, and provider recovery           |
| [api/](api/)                                     | FastAPI routes, model routing, monitoring, and OAuth integrations      |
| [scripts/](scripts/)                             | esbuild, asset generation, development, QA, and deployment tooling     |
| [tests/](tests/)                                 | API, Worker, unit, and browser regression coverage                     |
| [docs/](docs/)                                   | Design, architecture, operating guides, and dated verification records |

There is no client-side React, Vue, Angular, or Svelte runtime. Tailwind runs at build time; components use vanilla CSS. See [architecture](ARCHITECTURE.md) and the [folder map](docs/STRUCTURE.md).

## 3. Run locally

Use Node.js `>=22 <27` (Node 22 recommended), Python 3.12+, [uv](https://docs.astral.sh/uv/), and Git.

```bash
git clone https://github.com/mangeshraut712/mangeshraut712.github.io.git
cd mangeshraut712.github.io
npm ci
uv venv --python 3.12 venv
uv pip install --python venv/bin/python -r requirements.txt -r requirements-dev.txt
npm run doctor:strict
npm run dev
```

Open `http://127.0.0.1:4000`. FastAPI runs on port `8001`, with health at `/api/health` and local API documentation at `/api/docs`. Name the Python environment `venv` so the development runner discovers it. Stop both services with **Ctrl+C**.

Without `OPENROUTER_API_KEY`, local FastAPI returns clearly labeled canned portfolio answers. For real integrations, copy [.env.example](.env.example) to an ignored local environment file and configure only the services you use. Never put credentials in browser code or Git.

For browser tests, install Google Chrome: the configured Desktop Chrome project uses its `chrome` channel. Install other Playwright browsers when needed with `npx playwright install`. Calendar, voice, and media requirements are documented in the [API guide](docs/API.md).

## 4. Engineering and verification

```bash
npm run check                 # ESLint, Stylelint, Oxlint, Prettier
npm test                      # API + Worker + unit + critical Chrome journeys
npm run test:tester-army:ci    # Deterministic desktop journeys
npm run security-check        # Repository secret-pattern scan
npm run build                 # Production output in dist/
```

[Tests and coverage](tests/README.md) explain the suites; the [November 9 review](docs/qa/repository-review-2026-11-09.md) records this maintenance pass. GitHub Actions builds and deploys Pages after its quality gates. CodeQL analyzes JavaScript/TypeScript, Python, and Actions through GitHub default setup. A completed scan and a cleared alert list are separate checks.

**Performance evidence has a scope.** The deploy workflow requires 100/100/100/100 on its reduced audit-mode homepage, with rounded score thresholds. That gate does not establish raw 100s on every page, device, or normal live load. Use `lighthouse-gate.js --full-load` for normal-runtime measurement and retain the report and configuration. No universal live 100-score claim is made here.

**Media has provenance.** Blog images retain publisher credits and source links in the [media manifest](src/assets/data/blog-media-sources.json). Repository illustrations are labeled when conceptual. Third-party images retain their owners’ rights; this repository’s MIT license covers its code, not ownership of those images.

## 5. Maintenance and contribution

Start with [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md), and the [design system](docs/DESIGN.md). Keep changes focused, preserve existing work, and attach verification appropriate to the changed behavior. Report vulnerabilities privately through [SECURITY.md](SECURITY.md).

For owner updates, run the release checks and push directly to `main`. The weekly GitHub and hourly Panchang jobs publish only their own tracked data files when they change. A rejected push leaves the remote branch intact. The next scheduled run starts from the latest `main`.

### 5.1 Coding agent and purpose

On 2026-12-27, Codex updated Field Notes reactions to keep keyboard focus, respect the action shown in each tab and report when the browser cannot save a change.

On 2026-12-26, GPT-6 / Codex preserved native Ctrl+Home and Ctrl+End behavior in the contact form and checked that page shortcuts still work outside the fields.

On 2026-12-16, GPT-6 / Codex researched and added the December OpenAI Skydive and Google Gemini Agent Field Notes, canonical Markdown authoring, publisher media provenance, and synchronized journal and AssistMe discovery. Exact model variant, reasoning mode, and token usage are unavailable.

On 2026-12-14, GPT-6 / Codex audited every published article and case study across six theme and viewport combinations. Article evidence panels, table surfaces, inline-code edges, section separators and case-study evidence links now use shared theme tokens. Active article reactions use contrasting primary-action colors. Exposed runtime model gpt-6.1-sol. Reasoning mode and token usage unavailable. AssistMe retains its separate runtime model.

On 2026-12-14, GPT-6 / Codex unified neutral borders and page color aliases across the portfolio, journal, case studies, Travel, Systems, Monitor, Uses and Changelog. Shared fields now follow the current theme, including placeholders and focus. The exposed runtime model is gpt-6.1-sol. Reasoning mode and token usage are unavailable. AssistMe retains its separate runtime model.

On 2026-12-14, GPT-6 / Codex restored the centered home profile, refreshed public projects and hackathon records, added the $300 Bugcrowd award, unified Spotify colors and improved Debug Runner timing and controls. The exact model variant, reasoning mode and token usage are unavailable. AssistMe uses its own runtime model.

On 2026-12-14, GPT-6 / Codex updated both public data jobs to use the default branch and tested file isolation and concurrent changes. The exact model variant, reasoning mode and token usage are unavailable.

On 2026-12-14, GPT-6 / Codex integrated the homepage redesign with the clipboard, font, music history and FastAPI compatibility fixes on `main`. It also refreshed the public GitHub data and verified the combined release. The exact backend variant, reasoning mode and token usage are unavailable.

On 2026-12-14, Codex (GPT-6 family, GPT-6.3 Astra selected in the desktop app) added the selected work gallery, keyboard and swipe navigation, Quick Look dialogs and responsive project covers. Project covers link directly to case studies without JavaScript. Quick Look adds GitHub links only for projects with a public repository URL. Per-response reasoning mode and token usage are unavailable.

On 2026-12-14, GPT-6.3 Astra in Codex added changelog search, improved navigation and touch targets, corrected Monitor contrast, refreshed test counts and dated usage figures, and repaired music artwork fallback. The Codex thread identifies the selected coding model. Per-response reasoning mode and token usage are unavailable. AssistMe uses its own [runtime policy](api/chat_policy.json).

On 2026-12-14, GPT-6 / Codex fixed fast keyboard navigation in the command palette, restored focus on dismissal, and enlarged the close target to 44px. Exact model variant, reasoning mode, and token usage are unavailable.

Light and dark border audit (2026-12-04). GPT-6 / Codex checked rendered borders, pointer hover and keyboard focus across the portfolio and corrected control boundaries and selected states. Exact model variant, reasoning mode and token usage are unavailable.

Changelog filtering, icon downloads and calendar correctness (2026-12-04). GPT-6 / Codex reused rendered changelog entries, split icon downloads by character coverage, consolidated preview servers and compacted the GitHub snapshot. Generated tests cover calendar identity, selected-year isolation and the local-midnight message counter. Exact model variant, reasoning mode and token usage are unavailable.

Portfolio performance and regression properties (2026-12-04). GPT-6 / Codex deferred full article bodies, reduced build file operations and repeated music-shelf renders, and verified the flyout placement bounds. Exact model variant, reasoning mode and token usage are unavailable.

Minimatch security update (2026-12-02): Grok Bot lifts the minimatch override to ^11.0.7 and re-resolves the lockfile so the advisory on minimatch <= 11.0.6 no longer applies to the lint and build tooling. Exact model variant, reasoning mode, and token usage: unavailable.

Token comparison (2026-12-02): Grok Bot makes the session, monitor, realtime and integration token checks compare UTF-8 bytes through one `secure_compare` helper, so a non-ASCII token header returns 403 instead of a 500. Exact model variant, reasoning mode, and token usage: unavailable.

Analytics sessions (2026-12-02): Grok Bot makes the Redis analytics store renew the 30-minute session TTL on every hit and count a unique visitor only when the session is new, so active visitors are not recounted. Exact model variant, reasoning mode, and token usage: unavailable.

Contribution graph boot (2026-11-25): Grok 4.7 in Cursor stops #projects hash-alignment retries from yanking an in-section scroll back to the heading before the contribution graph boots, and rechecks graph visibility on scroll. Exact model variant, reasoning mode, and token usage: unavailable.

Published test counts (2026-11-25): Grok 4.7 in Cursor replaces the stale 211/212/213 API and 15/18/20 critical-journey figures on Uses, Monitor, and the AssistMe prompt with the collected totals: 235 pytest tests and 40 critical browser journeys. Exact model variant, reasoning mode, and token usage: unavailable.
Sanitizer update (2026-11-27): GLM-5.4 in Cursor moves the HTML sanitizer to the DOMPurify 3.5.0 security release (SAFE_FOR_TEMPLATES bypasses, IN_PLACE fail-closed gaps, a hook-attribute crash), raises isomorphic-dompurify to 4.9.0, lifts the dompurify override from 3.4.17 to 3.5.0, and rebuilds the vendored rich-markdown bundle. Exact model variant, reasoning mode, and token usage: unavailable.

Music feed repair (2026-12-04): GPT-6 / Codex restored a public latest-track fallback for the portfolio music card when its authenticated Last.fm request fails. Curated songs are labeled as featured, and the live badge waits for a fresh playback response on page load. Exact model variant, reasoning mode, and token usage: unavailable.

Journal search (2026-11-28): GPT-6 / Codex indexes the excerpt and category shown on archive cards so search matches visible reader copy without indexing missing fields as the text `undefined`. Exact model variant, reasoning mode, and token usage: unavailable.

Work evidence sync retry (2026-12-02): Grok Bot makes the GitHub work-evidence sync retry 5xx and 429 responses up to three attempts with backoff so a momentary API error no longer fails the scheduled deploy; 4xx responses still fail fast. Exact model variant, reasoning mode, and token usage: unavailable.

Journal archive cleanup (2026-11-25): Grok Bot stops repeating the featured article as the first archive card, removes the stray separator left by hidden kickers, replaces per-card buttons with one text link, keeps source-card arrows inside their cards, fixes filter-count contrast, and adds article dates and tags to page metadata. Exact model variant, reasoning mode, and token usage: unavailable.

Motion repair (2026-11-24): GPT-6 / Codex restores continuous music artwork, equalizer and loading indicators without extending ordinary interaction transitions. JavaScript motion responds to runtime reduced-motion changes. Exact model variant, reasoning mode, and token usage: unavailable.

Local AssistMe tools (2026-11-24): GPT-6 / Codex adds deterministic clocks, decimal calculations, percentages, tips, unit conversions, and date differences before AI routing. See [local tools](docs/LOCAL_CHAT_TOOLS.md). Exact model variant, reasoning mode, and token usage: unavailable.

Theme and awards repair (2026-11-24): GPT-6 / Codex fixes Safari award-card height growth, applies theme-aware Apple blue headings and solid surfaces, and preserves social brand colors through hover/focus. Exact model variant, reasoning mode, and token usage: unavailable.

Portfolio polish (2026-11-24): GPT-6 / Codex restores discovery marquees that respect both system and in-site reduced-motion settings, repairs social hover theme parity, replaces both supplied November resumes, hides unavailable Panchang/internal calendar text, and simplifies chat responses and source details. The IoasiZ end date now matches the supplied November resume across the page and all chat fallbacks. Exact model variant, reasoning mode, and token usage: unavailable.

Free-only chat (2026-11-24): GPT-6 / Codex enforces zero-price model routing, aligns cited retrieval across Worker/FastAPI, removes paid search/speech recovery, and rejects incomplete stream endings. See [the free chat contract](docs/FREE_CHAT.md). Exact model variant, reasoning mode, and token usage: unavailable.

Chat reliability and sources (2026-11-24): GPT-6 / Codex improves source links and search-query cleanup, stream completion and retry recovery, bounded provider fallback, and authenticated health checks across the frontend, Worker, and FastAPI. Exact model variant, reasoning mode, and token usage: unavailable.

Sync diagnostics and chatbot recovery (2026-11-24): GPT-6 / Codex identifies expired Google grants safely, explains stale Apple selections, checks OpenRouter authentication instead of its public catalog, and makes local fallback limitations explicit. Exact model variant, reasoning mode, and token usage: unavailable.

Linux CI follow-up (2026-11-24): GPT-6 / Codex shortens repo-local browser temporary paths to fit Linux socket limits and adds regression coverage. Exact model variant, reasoning mode, and token usage: unavailable.

Development safety (2026-11-24): GPT-6 / Codex adds credential-free test isolation, guarded cleanup, CI policy checks, and fail-closed notification quotas. See [development safety](docs/DEVELOPMENT_SAFETY.md) for manual rollout and account controls. Exact model variant, reasoning mode, and token usage: unavailable.

Clean portfolio design (2026-11-24): GPT-6 / Codex applies flat surfaces, regular/medium typography, sentence case, restrained motion, and responsive interaction checks across the site. Exact model variant, reasoning mode, and token usage: unavailable.

Automatic work sync (2026-11-23): GPT-6 / Codex adds six-hour gated publication, topic-based hackathon classification, stable-identity deduplication, and regression coverage. Exact model variant, reasoning mode, and token usage: unavailable.

Showcase CI follow-up (2026-11-23): GPT-6 / Codex corrects the lazy-graph verification sequence. Exact model variant, reasoning mode, and token usage: unavailable.

Work showcase (2026-11-23): GPT-6 / Codex verifies external merged PRs and repository metadata, separates projects, hackathon builds, and public security work, and checks responsive discovery in both themes. Exact model variant, reasoning mode, and token usage: unavailable.

November Field Notes (2026-11-23): GPT-6 / Codex researches and publishes GTA VI launch engineering and Nue Health data UX and trust, with original publisher imagery and source boundaries. Exact model variant, reasoning mode, and token usage: unavailable.

Support card refinement (2026-11-14): GPT-6 / Codex adds Cash App and a compact single-code payment selector, preserving original payment images and checking desktop, tablet, and mobile layouts in both themes. Exact model variant, reasoning mode, and token usage: unavailable.

Calendar deletion reconciliation (2026-11-13): GPT-6 / Codex prevents deleted recurring instances from overwhelming full Google imports, while retaining deletion handling on incremental sync and resetting cursors when query semantics change. Exact model variant, reasoning mode, and token usage: unavailable.

Calendar provider compatibility (2026-11-13): GPT-6 / Codex fixes Google and Luma requests on Cloudflare Workers by using supported manual redirect handling and rejecting non-success responses without forwarding credentials. Exact model variant, reasoning mode, and token usage: unavailable.

Mac calendar authorization (2026-11-13): GPT-6 / Codex adds a persistent native permission window and separates GUI and scheduled command lifecycles so macOS can authorize the installed helper. Exact model variant, reasoning mode, and token usage: unavailable.

Calendar activation diagnostics (2026-11-13): GPT-6 / Codex adds safe provider failure categories while preserving the last successful snapshot. Logs exclude credentials, feed URLs, account identifiers, and event content. Exact model variant, reasoning mode, and token usage: unavailable.

Automatic calendar sync (2026-11-13): GPT-6 / Codex implements separate Google account connections, private Luma subscription ingestion, and a permissioned macOS EventKit helper. The Worker publishes only Luma and explicitly public provider events, reconciles duplicate occurrences, and keeps reminders and pass references in an authenticated owner view. Activation and limitations are documented in [the calendar sync design](docs/plans/2026-11-13-calendar-auto-sync-design.md) and [Mac helper guide](scripts/integrations/calendar-helper/README.md). Exact model variant, reasoning mode, and token usage: unavailable.

Support QR options (2026-11-13): GPT-6 / Codex added a third Support My Work tab for the supplied UPI and Zelle images, with keyboard-accessible tab navigation and responsive QR frames. Exact model variant, reasoning mode, and token usage: unavailable.

Luma reconciliation (2026-11-13): GPT-6 / Codex verified 10 upcoming and 53 past entries in signed-in Safari, refreshed dates and RSVP states, replaced verified stale calendar copies, and added a Past filter without inferring attendance. Exact model variant, reasoning mode, and token usage: unavailable. This snapshot does not modify calendar accounts. Release verification also pins the repository-preview browser test to a fixed catalog fixture so external GitHub availability cannot remove its test subject.

Calendar refresh (2026-11-13): GPT-6 / Codex refreshed the local Apple Calendar snapshot, reconciled the full 2026 Google calendar and checked scheduled 2027 events, normalized occurrence timestamps to prevent duplicates, and removed seeded reminders after Apple Reminders and both signed-in Google Tasks accounts returned no items. The combined view has 156 entries, with verified renamed/rescheduled invitations consolidated. The second Google calendar was read through its Apple mirror; Exchange remains unavailable and its cached entries are marked as cached in the data. Exact model variant, reasoning mode, and token usage: unavailable. This is a website snapshot, not continuous two-way account synchronization; browser-created reminders remain local.

Field Notes catalogue (2026-11-25): Grok 4.7 in Cursor updates AssistMe so it names all 22 published articles, including Gemini 4 Argon and Carbon, the touchscreen MacBook Pro, GTA VI, and Nue Health, and uses the published Razorpay and observer-selection titles. Exact model variant, reasoning mode, and token usage: unavailable.

Patch dependencies (2026-11-25): Grok 4.7 in Cursor updates Tailwind CSS and its CLI from 4.3.3 to 4.3.5, dotenv from 18.0.5 to 18.0.10, and websockets from 17.1 to 17.4 after reading those release notes. Exact model variant, reasoning mode, and token usage: unavailable.

Live chat links (2026-11-25): Grok 4.7 in Cursor points AssistMe changelog answers, site-knowledge citations, and the public website fact at GitHub Pages. https://mangeshraut712.github.io/mangeshrautarchive returns HTTP 200. Exact model variant, reasoning mode, and token usage: unavailable.

I maintain this portfolio with assistance from several coding tools. Each shipped change records its contributor and purpose in the [changelog](src/js/data/changelog-entries.js); earlier records are preserved in [development history](docs/DEVELOPMENT_HISTORY.md).

| This maintenance contribution              | Record                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Coding agent                               | Gemini 3.8 Flash / Google Antigravity IDE                                                                             |
| Purpose                                    | Synchronize cross-surface documentation, test counts, edge status API endpoints, and design system specifications     |
| Exact variant, reasoning mode, token usage | unavailable                                                                                                           |
| Chatbot runtime                            | Separate configuration in [FastAPI](api/model_router.py) and the [Worker](workers/assistme-chat/src/model-routing.js) |

The [work showcase review](docs/qa/work-showcase-2026-11-23.md) covers contribution evidence and the three work streams. The [project showcase audit](docs/qa/project-showcase-2026-11-10.md) records catalog accuracy, GitHub metadata handling, and device/theme verification.

The [persistent monitoring guide](docs/qa/durable-monitor-2026-11-09.md) describes the collector, retention, incident policy, and verification.

The [Monitor status redesign](docs/qa/monitor-status-2026-11-09.md) documents probe scope, freshness, and device/theme verification.

The [November 9 responsive audit](docs/qa/responsive-feature-audit-2026-11-09.md) records device/theme coverage, fixes, and verification limits.

## 6. Documentation

[Documentation index](docs/README.md) · [API](docs/API.md) · [Design](docs/DESIGN.md) · [Architecture](ARCHITECTURE.md) · [Tests](tests/README.md) · [Roadmap](TASKS.md) · [Status](PROGRESS.md) · [Grok Bot and Web Bot Auth](docs/grok-bot-web-bot-auth.md)

Current guides and dated historical audits are indexed separately. Generated output, local reports, environments, and credentials stay out of source control. Website screenshots live under `docs/screenshots/` and do not add assets to the production bundle.

## 7. License and contact

Code is released under the [MIT License](LICENSE). See [CITATION.cff](CITATION.cff) for software citation metadata.

[Mangesh Raut](https://mangeshraut712.github.io/mangeshrautarchive/) · [GitHub](https://github.com/mangeshraut712) · [LinkedIn](https://www.linkedin.com/in/mangeshraut71298/) · [Contact](https://mangeshraut712.github.io/mangeshrautarchive/#contact)

The seven upstream engineering case studies were prepared with GPT-6 / Codex using the upstream review and merge records.

The homepage Selected Engineering Impact index was implemented and checked with GPT-6 / Codex.

## GitHub Pages layout

This repository owns the account landing page and portfolio. The Pages build places the portfolio under `/mangeshrautarchive/` to preserve existing links. The host root redirects there with the query string and fragment intact. Browser icons come from the same build. Other deployment targets use the flat output.

To reproduce the Pages layout locally, run `GITHUB_PAGES=true GITHUB_REPOSITORY=mangeshraut712/mangeshraut712.github.io npm run build` and serve `dist/` as the web root.

[Repository guide](REPOSITORY_GUIDE.md) · [Contributing](CONTRIBUTING.md) · [Agent instructions](AGENTS.md)
