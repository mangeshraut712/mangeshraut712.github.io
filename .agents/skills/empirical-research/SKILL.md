---
name: empirical-research
description: Test a portfolio bug report, design idea, performance claim or competing implementation against reproducible evidence. Use for comparisons, experiments and regression investigations where the answer depends on observed behavior.
---

# Empirical research for portfolio changes

Turn the request into a question whose answer could change the decision. Identify the expected visitor outcome, what would disprove the claim, and a feature that could regress. Use project goals and design principles when they affect the decision. Keep investigation-only requests read-only.

## Establish a fair comparison

1. Record the route, revision, local edits, input, viewport, browser, theme and relevant loading state. Reproduce the reported conditions first. Capture a baseline before editing and preserve unrelated work.
2. Inspect the owning code and a working example. For external claims use the primary source and record its date or version when relevant. Separate what a reference demonstrates from what works on this site.
3. Compare one meaningful change at a time with the same data and conditions. Use a failure case where useful. For a first-click bug, interact as soon as the control appears. A sleep can hide the defect. For a timing claim, repeat matched runs and report sample size, median and spread. Keep cold and warm loads separate.
4. Check both the visible result and the next action. A screenshot cannot establish keyboard focus, persistence or successful delivery. If tests and rendered behavior disagree, inspect the documented contract and reproduce independently before changing an assertion.

## Local example

From the repository root, use a free loopback port. Reuse an existing server for this checkout if available. Start a server in a separate terminal when needed.

```sh
HOST=127.0.0.1 PORT=4660 STRICT_PORT=true node scripts/utils/local-server.js
```

For a navigation claim, exercise the happy path and an unavailable map. Adapt the filter and browser to the actual question.

```sh
PORTFOLIO_LOCAL_ONLY=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:4660 \
  node_modules/.bin/playwright test tests/e2e/critical-journeys.spec.js \
  --project='Desktop Chrome' --workers=1 --retries=0 \
  -g 'keyboard shortcuts move|laptop and mobile navigation|travel map remains reachable'
```

The [isolated browser fixture](../../../tests/e2e/helpers/isolated-test.js) blocks external browser requests in this mode. Local API proxies may still use upstream services. Intercept submissions and isolate data as needed. State which services were mocked and distinguish emulation from a physical device.

Summarize the claim, baseline, measured result, decision and remaining uncertainty. If the evidence is inconclusive, identify the smallest additional observation that would settle it. Keep experiment artifacts outside tracked product files.
