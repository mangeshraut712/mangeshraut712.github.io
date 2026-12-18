# Repository review — November 9, 2026

Coding agent: GPT-6 / Codex desktop. Purpose: security remediation, branch reconciliation, current documentation, and authentic portfolio presentation. Exact model variant, reasoning mode, and token usage: unavailable.

## Baseline and scope

Reviewed `main` at `f271085868bdf8f7742ce46f336864ded2112c50`. The older detached analytics-review worktree was preserved. The live GitHub Security overview showed a configuration error and four open CodeQL findings despite successful recent analyses. No open pull requests were present at intake.

## Findings and remediation

| Finding                                                                                                                                                                                                                                                                | Cause                                                                                                                       | Change and verification                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CodeQL configuration error                                                                                                                                                                                                                                             | A retained September 28 Swift automatic-analysis configuration failed because the repository has no Xcode project/workspace | Removed only the obsolete Swift configuration through the authenticated GitHub status UI. The JavaScript/TypeScript, Python, and Actions configurations remain. GitHub displayed “This setup is working as expected.”                                                                                                |
| Alert #123, Alert #124, Alert #125 | Analytics classified Stripe, PayPal, and Buy Me a Coffee destinations using URL substrings                                  | Parse HTTPS URLs, reject URL credentials, and match explicit hostnames. Regression cases reject embedded domains, lookalike hosts, credentials, and unsafe protocols while preserving valid provider event payloads. The negative test failed before the fix.                                                        |
| Alert #122                                                                                                                                                                                 | Request-derived URL construction at the development server’s music fallback fetch                                           | Construct targets from a fixed upstream and validated API path/query, check the origin at the fetch boundary, disable automatic redirects, and bound the fallback request to eight seconds. Tests cover authority substitution, path normalization, unsafe upstream schemes, and legitimate encoded artwork queries. |

The proxy change hardens the reported construction; this review does not claim a demonstrated production SSRF exploit. The finding is in the local development server. Analytics event timing, queues, GA4 configuration, and existing valid checkout events are preserved.

GitHub documents removal of obsolete tool configurations on its [code scanning status guide](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/manage-your-configuration/use-the-tools-status-page-for-code-scanning). Configuration health, analysis success, and open findings must each be inspected. No finding was dismissed to obtain a clean count.

## Branch reconciliation

| Remote branch                  | Reviewed head                              | Decision                                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fix/subpage-perf-defer-css`   | `59b691e40355966280fa34b141d0f0c4fdfdd693` | Its three commits were already squash-merged by [PR 124](https://github.com/mangeshraut712/mangeshrautarchive/pull/124), commit `1b526b3f`. Preserve the newer portable file-path test and telemetry on main. |
| `automation/github-stats-sync` | `db8427881e5f13b55829dc89ecd649b485705532` | Integrate the November 9 public-data snapshot from [PR 125](https://github.com/mangeshraut712/mangeshrautarchive/pull/125), after reviewing its only changed file, `github-stats.json`.                       |

At intake, the automation branch was `daa333de`, with an older November 2 cache. During this review the scheduled workflow replaced it with fresh data but failed to create its PR. The repository setting disallowed Actions-created pull requests. Enabled that setting while keeping default token permissions read-only, then reran [the failed job](https://github.com/mangeshraut712/mangeshrautarchive/actions/runs/42619297499). Attempt 2 succeeded and created draft PR 125. The setting permits creation and approval; it does not itself approve or merge anything. The workflow still creates reviewable drafts. Its generated JSON is now formatted before PR creation so the cache satisfies the same Prettier gate as human changes. JSON values were checked to remain identical after formatting.

The integration records both final reviewed heads as merge ancestors using Git’s `ours` strategy, then explicitly takes the refreshed statistics file from `db842788`. This preserves newer main-branch CSS and test fixes while retaining the current cache. Remove those remote refs only after checking ancestry, unchanged head IDs, and release verification. The scheduled workflow may create a future automation branch again. Other worktrees and unrelated local artifacts are preserved.

## Presentation and organization

- README now leads with the portfolio, real screenshots, features, runtime boundaries, setup, and verification limits. Prior attribution and provider observations are preserved in [development history](../DEVELOPMENT_HISTORY.md).
- Current documentation corrects deployment roles, NDJSON streaming, article count, test inventory, and process-local state assumptions. [Tests](../../tests/README.md) are the central dated count reference.
- [Screenshots](../screenshots/README.md) cover seven live pages at 375px, 768px, and 1440px in light and dark themes, with reduced motion enabled. Their manifest records capture conditions. Images are stored outside production assets.
- Duplicate ignore patterns were removed without reducing their coverage. Root source/configuration contracts, optional local environments, and other contributors’ worktrees are preserved.
- Historical plans, dated audits, community policy, and vendor provenance are retained. The old status and roadmap are explicitly archived under `docs/history/`; the current versions distinguish completed work from remaining verification.

## Validation scope

Local release checks passed with Node 22:

| Check                         | Result                                                                      |
| ----------------------------- | --------------------------------------------------------------------------- |
| `npm run check`               | ESLint, Stylelint, Oxlint, and Prettier passed                              |
| `npm test`                    | 213 API, 27 Worker, 32 unit, and 20 critical Chrome tests passed            |
| `npm run test:tester-army:ci` | 23 deterministic desktop journeys passed                                    |
| `npm run security-check`      | No matches from the repository secret-pattern scan                          |
| `npm run doctor:strict`       | 57 checks passed; zero warnings or failures                                 |
| `npm run build`               | Production build completed                                                  |
| Local documentation links     | 283 relative file links across 74 Markdown documents resolved               |
| Screenshot inspection         | 42 resting states across seven pages; all passed page-level overflow checks |

The 42 optimized screenshots total approximately 1.91 MB and do not ship in the production bundle. The captured Pages revision was independently checked through `build-config.json` and matched `f2710858`. The Uses page’s static label and shared runtime test-count data were corrected from 212 to the verified 213-test API count after capture; the gallery remains an explicitly dated snapshot.

Dependabot and secret-scanning APIs returned zero open alerts during this review. Remote Actions and CodeQL results must be checked for the pushed revision; local checks cannot certify a later GitHub analysis. The full 16-project browser matrix, physical-device voice features, and universal normal-load PageSpeed scores are outside this maintenance result.

## Documentation inventory

Every tracked Markdown path at intake is accounted for below. Updated guides were checked against commands and source contracts. Historical records retain their original dates and claims; community/legal and vendor provenance are not rewritten merely to change their date. Local Markdown file links are checked after reorganization.

| Document                                                                                                                                                                   | Disposition                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `.github/copilot-instructions.md` (removed on December 4, 2026 in 3e58279e)                                                                                                | Updated guide or evidence index                  |
| [.github/pull_request_template.md](../../.github/pull_request_template.md)                                                                                                 | Updated guide or evidence index                  |
| [AGENTS.md](../../AGENTS.md)                                                                                                                                               | Updated guide or evidence index                  |
| [ARCHITECTURE.md](../../ARCHITECTURE.md)                                                                                                                                   | Updated guide or evidence index                  |
| [CODE_OF_CONDUCT.md](../../CODE_OF_CONDUCT.md)                                                                                                                             | Policy, specialist guide, or provenance retained |
| [CONTRIBUTING.md](../../CONTRIBUTING.md)                                                                                                                                   | Updated guide or evidence index                  |
| [DESIGN.md](../../DESIGN.md)                                                                                                                                               | Updated guide or evidence index                  |
| `GEMINI.md` (removed on December 4, 2026 in 3e58279e)                                                                                                                      | Policy, specialist guide, or provenance retained |
| [PRD.md](../../PRD.md)                                                                                                                                                     | Updated guide or evidence index                  |
| [PROGRESS.md](../../PROGRESS.md)                                                                                                                                           | Updated guide or evidence index                  |
| [README.md](../../README.md)                                                                                                                                               | Updated guide or evidence index                  |
| `RULES.md` (removed on December 4, 2026 in 3e58279e)                                                                                                                       | Updated guide or evidence index                  |
| [SECURITY.md](../../SECURITY.md)                                                                                                                                           | Updated guide or evidence index                  |
| [TASKS.md](../../TASKS.md)                                                                                                                                                 | Updated guide or evidence index                  |
| [config/README.md](../../config/README.md)                                                                                                                                 | Updated guide or evidence index                  |
| [docs/API.md](../../docs/API.md)                                                                                                                                           | Updated guide or evidence index                  |
| [docs/BEST_PRACTICES.md](../../docs/BEST_PRACTICES.md)                                                                                                                     | Updated guide or evidence index                  |
| [docs/BLOG_MEDIA_AUDIT.md](../../docs/BLOG_MEDIA_AUDIT.md)                                                                                                                 | Updated guide or evidence index                  |
| [docs/CHANGELOG_ATTRIBUTION_AUDIT.md](../../docs/CHANGELOG_ATTRIBUTION_AUDIT.md)                                                                                           | Historical record retained                       |
| [docs/CONTACT_CALENDAR.md](../../docs/CONTACT_CALENDAR.md)                                                                                                                 | Updated guide or evidence index                  |
| [docs/DESIGN.md](../../docs/DESIGN.md)                                                                                                                                     | Updated guide or evidence index                  |
| [docs/DEVELOPMENT_HISTORY.md](../../docs/DEVELOPMENT_HISTORY.md)                                                                                                           | Updated guide or evidence index                  |
| [docs/INSIGHTS.md](../../docs/INSIGHTS.md)                                                                                                                                 | Updated guide or evidence index                  |
| [docs/README.md](../../docs/README.md)                                                                                                                                     | Updated guide or evidence index                  |
| [docs/REPO_SCREENSHOT_COVERAGE.md](../../docs/REPO_SCREENSHOT_COVERAGE.md)                                                                                                 | Updated guide or evidence index                  |
| [docs/SITE_AUDIT_2026-10-01.md](../../docs/SITE_AUDIT_2026-10-01.md)                                                                                                       | Historical record retained                       |
| [docs/STRUCTURE.md](../../docs/STRUCTURE.md)                                                                                                                               | Updated guide or evidence index                  |
| [docs/TESTER_ARMY.md](../../docs/TESTER_ARMY.md)                                                                                                                           | Updated guide or evidence index                  |
| [docs/design-plans/001-message-scroller-a11y.md](../../docs/design-plans/001-message-scroller-a11y.md)                                                                     | Historical record retained                       |
| [docs/design-plans/002-scroll-fade-and-text-shimmer.md](../../docs/design-plans/002-scroll-fade-and-text-shimmer.md)                                                       | Historical record retained                       |
| [docs/design-plans/003-composer-plus-menu.md](../../docs/design-plans/003-composer-plus-menu.md)                                                                           | Historical record retained                       |
| [docs/design-plans/004-attachment-and-marker.md](../../docs/design-plans/004-attachment-and-marker.md)                                                                     | Historical record retained                       |
| [docs/design-plans/006-typing-scale-zero-fix.md](../../docs/design-plans/006-typing-scale-zero-fix.md)                                                                     | Historical record retained                       |
| [docs/design-plans/2026-09-21-agent-visual-workflow.md](../../docs/design-plans/2026-09-21-agent-visual-workflow.md)                                                       | Historical record retained                       |
| [docs/design-plans/README.md](../../docs/design-plans/README.md)                                                                                                           | Updated guide or evidence index                  |
| [docs/design-plans/visual-workflow.md](../../docs/design-plans/visual-workflow.md)                                                                                         | Historical record retained                       |
| [docs/foglamp-scan.md](../../docs/foglamp-scan.md)                                                                                                                         | Updated guide or evidence index                  |
| [docs/plans/001-fix-chat-host-timeout-recovery.md](../../docs/plans/001-fix-chat-host-timeout-recovery.md)                                                                 | Historical record retained                       |
| [docs/plans/002-fail-closed-calendar-webhook.md](../../docs/plans/002-fail-closed-calendar-webhook.md)                                                                     | Historical record retained                       |
| [docs/plans/003-trusted-client-ip.md](../../docs/plans/003-trusted-client-ip.md)                                                                                           | Historical record retained                       |
| [docs/plans/004-dual-host-newsletter-api-base.md](../../docs/plans/004-dual-host-newsletter-api-base.md)                                                                   | Historical record retained                       |
| [docs/plans/005-harden-lastfm-artwork-urls.md](../../docs/plans/005-harden-lastfm-artwork-urls.md)                                                                         | Historical record retained                       |
| [docs/plans/006-sync-service-worker-cache-version.md](../../docs/plans/006-sync-service-worker-cache-version.md)                                                           | Historical record retained                       |
| [docs/plans/007-durable-rate-limit-store.md](../../docs/plans/007-durable-rate-limit-store.md)                                                                             | Historical record retained                       |
| [docs/plans/008-shared-escape-html-utility.md](../../docs/plans/008-shared-escape-html-utility.md)                                                                         | Historical record retained                       |
| [docs/plans/009-frontend-characterization-tests.md](../../docs/plans/009-frontend-characterization-tests.md)                                                               | Historical record retained                       |
| [docs/plans/010-subpage-css-load-hygiene.md](../../docs/plans/010-subpage-css-load-hygiene.md)                                                                             | Historical record retained                       |
| [docs/plans/README.md](../../docs/plans/README.md)                                                                                                                         | Updated guide or evidence index                  |
| [docs/qa/2026-10-02-page-review.md](../../docs/qa/2026-10-02-page-review.md)                                                                                               | Historical record retained                       |
| [docs/qa/2026-11-01-lighthouse-evidence.md](../../docs/qa/2026-11-01-lighthouse-evidence.md)                                                                               | Historical record retained                       |
| [docs/qa/blog-content-review-2026-11-09.md](../../docs/qa/blog-content-review-2026-11-09.md)                                                                               | Historical record retained                       |
| [docs/seo/gsc-keyword-notepad-2026-07.md](../../docs/seo/gsc-keyword-notepad-2026-07.md)                                                                                   | Historical record retained                       |
| [docs/superpowers/plans/2026-08-01-website-hardening.md](../../docs/superpowers/plans/2026-08-01-website-hardening.md)                                                     | Historical record retained                       |
| [docs/superpowers/plans/2026-08-08-centered-home-hero.md](../../docs/superpowers/plans/2026-08-08-centered-home-hero.md)                                                   | Historical record retained                       |
| [docs/superpowers/plans/2026-08-12-mobile-home-spacing-and-utility-dock.md](../../docs/superpowers/plans/2026-08-12-mobile-home-spacing-and-utility-dock.md)               | Historical record retained                       |
| [docs/superpowers/plans/2026-08-23-google-calendar-booking.md](../../docs/superpowers/plans/2026-08-23-google-calendar-booking.md)                                         | Historical record retained                       |
| [docs/superpowers/plans/2026-08-23-pages-newsletter-contact.md](../../docs/superpowers/plans/2026-08-23-pages-newsletter-contact.md)                                       | Historical record retained                       |
| [docs/superpowers/plans/2026-08-24-microsoft-apple-calendar-oauth.md](../../docs/superpowers/plans/2026-08-24-microsoft-apple-calendar-oauth.md)                           | Historical record retained                       |
| [docs/superpowers/plans/2026-09-15-compact-changelog.md](../../docs/superpowers/plans/2026-09-15-compact-changelog.md)                                                     | Historical record retained                       |
| [docs/superpowers/specs/2026-07-24-changelog-page-design.md](../../docs/superpowers/specs/2026-07-24-changelog-page-design.md)                                             | Historical record retained                       |
| [docs/superpowers/specs/2026-08-01-website-hardening-design.md](../../docs/superpowers/specs/2026-08-01-website-hardening-design.md)                                       | Historical record retained                       |
| [docs/superpowers/specs/2026-08-08-centered-home-hero-design.md](../../docs/superpowers/specs/2026-08-08-centered-home-hero-design.md)                                     | Historical record retained                       |
| [docs/superpowers/specs/2026-08-12-mobile-home-spacing-and-utility-dock-design.md](../../docs/superpowers/specs/2026-08-12-mobile-home-spacing-and-utility-dock-design.md) | Historical record retained                       |
| [docs/superpowers/specs/2026-08-23-google-calendar-booking-design.md](../../docs/superpowers/specs/2026-08-23-google-calendar-booking-design.md)                           | Historical record retained                       |
| [docs/superpowers/specs/2026-08-23-pages-newsletter-contact-design.md](../../docs/superpowers/specs/2026-08-23-pages-newsletter-contact-design.md)                         | Historical record retained                       |
| [docs/superpowers/specs/2026-08-24-microsoft-apple-calendar-oauth-design.md](../../docs/superpowers/specs/2026-08-24-microsoft-apple-calendar-oauth-design.md)             | Historical record retained                       |
| [scripts/README.md](../../scripts/README.md)                                                                                                                               | Updated guide or evidence index                  |
| [tests/README.md](../../tests/README.md)                                                                                                                                   | Updated guide or evidence index                  |
| [tools/oxlint/anti-slop/UPSTREAM.md](../../tools/oxlint/anti-slop/UPSTREAM.md)                                                                                             | Policy, specialist guide, or provenance retained |
| [tools/oxlint/anti-slop/vendor/eslint-stylistic/UPSTREAM.md](../../tools/oxlint/anti-slop/vendor/eslint-stylistic/UPSTREAM.md)                                             | Policy, specialist guide, or provenance retained |
