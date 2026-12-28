---
name: project-goals
description: Define success measures, prioritize portfolio improvements, or evaluate whether a feature or subsystem meets its goal. Use for planning, acceptance criteria, release readiness and measurable regressions.
---

# Portfolio project goals

The portfolio should let visitors verify Mangesh’s work and take a next step, including reading, downloading a résumé or making contact. Identify the visitor, action and success signal for the task. Select the smallest relevant set of measures below.

| Area                      | Observable success                                                                                                                   | Evidence from the repository                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation and projects   | A visitor can reach the intended section, continue by keyboard and open the linked work. All existing destinations remain reachable. | [Critical journeys](../../../tests/e2e/critical-journeys.spec.js) and [navigation unit tests](../../../tests/unit/smart-navbar.test.js)                           |
| Responsive access         | No horizontal document overflow, essential controls clear the fixed toolbar, and touch targets meet the 44 × 44 CSS pixel goal.      | [Mobile viewport](../../../tests/e2e/mobile-viewport.spec.js), [frontend checks](../../../tests/e2e/frontend-regressions.spec.js) and manual keyboard checks      |
| Field Notes               | An article is discoverable, its lead image loads and claims, source links and media credits can be checked.                          | [Authoring guide](../../../docs/BLOG_AUTHORING.md) and [catalogue checks](../../../tests/unit/blog-catalogue-knowledge.test.js)                                   |
| Contact and AssistMe      | A test submission shows confirmation only on success. Chat stays usable when a provider fails.                                       | Use the intercepted contact test in critical journeys and [offline tools](../../../tests/e2e/chatbot-local-tools.spec.js). Avoid sending real messages during QA. |
| Performance and discovery | Meet the documented release gate and measure ordinary visitor loading separately.                                                    | [PRD section 4](../../../PRD.md) and [Lighthouse gate](../../../scripts/deployment/lighthouse-gate.js). Record mode, device and route.                            |

Distinguish requirements from proposals. The PRD’s four rounded 100 scores apply to the reduced audit homepage. For a new latency goal, measure the current flow first and label any proposed threshold. Never infer a live score from local audit mode.

For each selected goal, give the baseline or mark it unknown, target, relevant check and one feature that must keep working. Prioritize broken visitor paths over cosmetic differences. When evaluating results, record observed values and mark each goal met, missed or unverified. A test count alone cannot establish that every visitor path works.
