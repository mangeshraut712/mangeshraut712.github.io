# December Field Notes content review

Reviewed December 16, 2026. Two new posts extend the archive to 24 articles, two per month through December. Both use actual December 16 publication and editorial-review dates. Announcement dates remain separate in the prose.

## Source and claim mapping

| Article             | Primary evidence                                                                                                             | Scope                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| OpenAI Skydive      | [December 14 launch](https://openai.com/index/meet-skydive/)                                                                 | Computer-use interaction, scoped vendor timing comparison, launch platform, and retention distinctions |
| OpenAI Skydive      | [Mac help](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac)                                           | Account and device eligibility, permissions, stopping behavior, and shared allowance                   |
| Google Gemini Agent | [Consumer announcement](https://blog.google/innovation-and-ai/products/gemini-app/new-gemini-agent/)                         | Ongoing thread, background work, Activity, approvals, and separate Agent versus Live scope             |
| Google Gemini Agent | [Australia launch, December 15](https://blog.google/intl/en-au/products/explore-get-answers/the-new-gemini-agent-australia/) | Four-country personal-account rollout, age eligibility, device surfaces, and official image            |
| Google Gemini Agent | [November 17 security explanation](https://blog.google/security/how-geminis-defense-in-depth-approach-works/)                | Published layered controls; no claim of perfect security or independent validation                     |
| Google Gemini Agent | [November 16 privacy update](https://blog.google/innovation-and-ai/products/gemini-app/updated-controls/)                    | Distinct history and training controls; History off does not mean zero retention                       |

Google's main announcement HTML declares `datePublished: 2026-12-14T17:00:00+00:00`. Its Australia publication is dated December 15. The article uses those dates without inferring availability for India from the separate Live rollout. Business Workspace entitlements are outside the consumer article's scope.

## Editorial boundaries

Neither post claims hands-on product benchmarking. Skydive's timing budget uses explicitly invented step times and recovery costs. Gemini's workshop records and notification precision example are fictional inputs with visible denominators. The task-loop and task-state diagrams are labeled editorial models. Original analysis forms the main body; concise product facts link to the supporting publisher pages.

Both posts preserve the existing Field Notes metadata, article renderer, theme tokens, typography, table wrappers, figure credits, source navigation, and related reading. Publisher artwork is stored locally with hashes and proportions in the media manifest. The Markdown files are canonical; the generated JavaScript module is checked against them by the unit suite.

## Verification

The content and media audit passes for all 24 articles, with exactly two entries in each 2026 month. The production build, Markdown source-drift checks, catalogue knowledge tests, quality suite, strict repository doctor, and tracked-file secret scan pass. Both December posts appear in the generated journal, RSS (`rss.xml`), Atom (`feed.xml`), sitemap, and publication metadata.

The targeted browser run passes 22 tests in Chrome and Playwright WebKit (Desktop Safari profile). It includes journal search and filters, copy-link and reading progress behavior, integrity checks for both new posts, and the existing full article/case-study theme matrix. The matrix covers 36 pages at 375, 768, and 1440 pixels in light and dark mode: 216 page/theme/viewport combinations per browser. Twelve full-page screenshots of the new posts were captured for visual inspection, with figures, tables, diagrams, source navigation, and attribution checked separately.

The repository pre-commit hook runs its API, Worker, unit, and critical-browser suites before accepting publication. Remote CI and the deployed article URLs are checked after pushing; local checks alone do not establish deployment status.

## Live responsive review — December 16 follow-up

Both published December articles were inspected in Chrome at 375, 768, and 1440px in light and dark mode. The Gemini source-reconciliation table used 488px inside a 333px mobile scroll container, concealing its final column at the initial scroll position. Document overflow checks alone did not detect that reading issue.

The mobile reader now wraps table headings, uses 8px horizontal cell padding, and allows captions to use the full width. Desktop and tablet rules remain unchanged. Wider tables retain their horizontal scroll container. The authoring guide and design system now call out table interior overflow, and the existing article integrity tests assert that both December tables fit at 375px.

The production build was inspected across 24 browser states: two articles × three widths × two themes × Chrome and WebKit. Both tables measured 333px of content inside 333px containers on mobile in both browsers and themes. Screenshots were inspected for headings, figures, captions, tables, diagrams, and reading controls. The checks found no document overflow, raw formatting directives, missing section anchors, image failures, border-token mismatches, page JavaScript errors, or axe violations within the article main region. These automated checks supplement visual inspection; they do not establish exhaustive accessibility compliance.

The four targeted browser tests pass, including the table-fit regression checks. Production build and repository quality checks pass. The published revision and live responsive states are verified again after deployment.
