# Contributing to mangeshrautarchive

Thank you for your interest in contributing to **mangeshrautarchive**! This repository is an open-source, production-grade agentic full-stack portfolio built with pure Vanilla ESM JavaScript, CSS custom properties, and a Python FastAPI backend.

We welcome contributions from everyone—whether it is fixing a bug, improving accessibility, polishing typography, optimizing performance, or proposing architectural enhancements.

---

## Code of Conduct

All contributors and maintainers are expected to adhere to our [Code of Conduct](CODE_OF_CONDUCT.md) (Contributor Covenant v2.1). Please report any unacceptable behavior to [mbr63@drexel.edu](mailto:mbr63@drexel.edu).

---

## 1. Prerequisites

Before contributing, ensure your development environment meets these version requirements:

- **Node.js**: ≥22.0.0 and <27.0.0 (enforced via `.nvmrc`, `.node-version`, and `package.json`)
- **Python**: 3.12+ (for FastAPI backend and pytest test suite)
- **Git**: 2.30+
- **uv**: Python environment and dependency installation
- **Google Chrome**: required by the configured Desktop Chrome Playwright project

```bash
node -v            # Node 22 recommended; supported range is >=22 <27
python3 --version  # must be 3.12+
```

---

## 2. Quick Setup

1. **Fork and clone the repository:**

   ```bash
   git clone https://github.com/<your-username>/mangeshrautarchive.git
   cd mangeshrautarchive
   ```

2. **Install Node.js dependencies:**

   ```bash
   npm ci
   ```

   When updating the lockfile on macOS or Windows, retain the optional Linux packages for esbuild, Tailwind, Sharp and Oxlint. CI needs these for Linux builds. [Lockfile incident](docs/history/2026-11-09-progress.md)

3. **Set up Python virtual environment:**

   ```bash
   uv venv --python 3.12 venv
   uv pip install --python venv/bin/python -r requirements.txt -r requirements-dev.txt
   ```

4. **Verify environment readiness:**

   ```bash
   npm run check-node    # Verify supported Node runtime
   npm run doctor        # Run repo layout and architecture guard
   ```

5. **Start local development servers:**
   ```bash
   npm run dev           # Starts frontend on http://127.0.0.1:4000 and FastAPI on :8001
   ```

---

## 3. Architecture & Code Conventions

### JavaScript (Vanilla ESM)

- **No UI framework runtimes**: This repository strictly does not use React, Next.js, Vue, Angular, or Svelte runtime dependencies.
- **ES Modules**: Use standard ES modules with explicit `.js` extensions on all relative imports (`import { foo } from "./utils.js"`).
- **Formatting**: 2 spaces indent, single quotes, semicolons, 100-character print width (enforced via Prettier & ESLint).

### CSS (Vanilla & Apple HIG Tokens)

- **CSS Custom Properties**: Use centralized design tokens (`var(--apple-blue)`, `var(--apple-surface)`, etc.) from `src/assets/css/`.
- **Solid Surfaces**: Respect high-contrast solid white (`#ffffff`) in light mode and solid black (`#000000`) in dark mode.
- **Zero Tailwind in HTML**: Tailwind CSS v4 generates an auxiliary utility stylesheet; never place utility classes directly in HTML markup.

### Python (FastAPI Backend)

- **FastAPI with Pydantic v2**: Type annotations on all route parameters and models.
- **Style**: 4 spaces indent, 120-character line limit (enforced via flake8 and vulture dead-code scanner).
- **Routes**: Modular route handlers located under `api/routes/`.

### Project Blueprints & AI Alignment

Consult the blueprint relevant to your change. Coding agents start with [AGENTS.md](AGENTS.md).

- **[PRD.md](PRD.md)**: Product vision, target user personas, and quality floors.
- **[ARCHITECTURE.md](ARCHITECTURE.md)**: Runtime matrix, folder ownership, and Mermaid data flows.
- **[DESIGN.md](DESIGN.md)**: Apple HIG design tokens, SF Pro fonts, and component vibe.
- **[TASKS.md](TASKS.md)**: Phased, incremental implementation roadmap.
- **[PROGRESS.md](PROGRESS.md)**: Shipped milestones, incident post-mortems, and live health.

---

## 4. Testing & Quality Gates

Every pull request must pass the full quality matrix:

```bash
# 1. Full automated quality check
npm run check             # ESLint + Stylelint + Prettier + Oxlint

# 2. Python API test suite
npm run test:api          # pytest API endpoint and middleware tests

# 3. Cloudflare Worker and frontend unit suites
npm run test:unit
npm run test:worker       # edge routing and multimodal streaming tests

# 4. Codebase health & secret scanning
npm run doctor            # Root layout & framework dependency guard
npm run security-check    # Scans for exposed API keys or secrets

# 5. Production build verification
npm run build             # Production bundle compilation to dist/

# 6. Playwright & Tester Army E2E browser tests (runs in CI)
npm run test:e2e:critical   # critical user journeys on Desktop Chrome
npm run test:tester-army:ci # 23 deterministic journeys on desktop Chromium
npm run test:e2e:chrome     # Full Desktop Chrome suite on demand
```

---

## 5. Submitting a Pull Request

1. **Create a topic branch:**

   ```bash
   git checkout -b feature/your-feature-name
   # or
   git checkout -b fix/issue-description
   ```

2. **Make your changes with focused, atomic commits:**
   - Commit message convention: `type(scope): description`
   - Examples:
     - `feat(monitor): add latency distribution sparkline`
     - `fix(a11y): improve color contrast ratio on tag chips`
     - `docs(readme): clarify Node 22 setup instructions`

3. **Update the Changelog:**
   - If shipping features or fixes, add a typed entry to `src/js/data/changelog-entries.js`.

4. **Verify quality gates locally:**

   ```bash
   npm run check && npm test && npm run test:tester-army:ci && npm run doctor && npm run security-check && npm run build
   ```

5. **Push and open a Pull Request:**
   - Push your branch to GitHub and open a PR against the `main` branch.
   - Complete the Pull Request template checklist.
   - After a main-branch push, monitor all applicable Actions, verify the deployed commit, and check CodeQL configuration and alert state. Do not equate a green scan with zero findings.
   - Delete only reviewed branches whose commits are integrated; preserve active worktrees and unrelated local changes.

---

## 6. License & Intellectual Property

By contributing to this repository, you agree that your contributions will be licensed under the project's [MIT License](LICENSE).

## Scheduled GitHub statistics

The weekly statistics workflow formats its generated cache and opens a reviewable draft PR. Repository **Settings → Actions → General → Workflow permissions** must allow GitHub Actions to create and approve pull requests, while the default token permission remains read-only. The workflow explicitly requests only the write permissions it needs. Enabling this setting does not automatically approve or merge drafts. Check its Actions result before deleting an automation branch; a failed PR-creation step can still have pushed a fresh branch.

## Documentation map

See [REPOSITORY_GUIDE.md](REPOSITORY_GUIDE.md) for project references and documentation maintenance rules.
