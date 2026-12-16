# Field Notes authoring

The journal uses the existing portfolio article template, navigation, reading controls, and [design system](DESIGN.md). New posts should fit that experience without introducing article-specific colors or a second page layout.

## Sources and writing

- Review nearby articles in `src/js/modules/blog-data.js` before drafting. Keep the first-person engineering voice, reader promise, concise TL;DR, useful worked example, and clearly attributed sources.
- Research time-sensitive claims using original announcements and current help documentation. Record publication dates and the date of the editorial review. Keep regional, account, device, and product eligibility separate.
- Distinguish vendor measurements from independently measured results. Label hypothetical arithmetic, editorial diagrams, and design recommendations. Do not imply hands-on testing that did not happen.
- Link evidence near the claim and collect the primary links under `### Sources`. Use original analysis rather than copying announcement language. Add related journal reading where it helps.
- Include at least four second-level sections, a credited lead figure, a labeled explanatory diagram, and a useful table. The current audit accepts 950–2,200 words and derives reading time at 190 words per minute plus 1.5 minutes for figures and review.

## Canonical Markdown source

Starting with December 2026, write new posts in `content/blog/<slug>.md`. Existing inline articles remain in `src/js/modules/blog-data.js`; they do not need migration as part of a new post.

Use YAML frontmatter with `id`, `title`, `kicker`, `summary`, `readerPromise`, `pullQuote`, `highlights`, `tags`, `date`, and `updatedAt`. The ID must match the filename. Quote ISO calendar dates. Use the actual publication date; if an issue date differs, the existing renderer supports a separate `publishedAt` date. Do not backdate a new article to its announcement date.

The body uses the existing syntax in `src/js/modules/blog-markdown.js`: headings, links, lists, tables, and `:::figure`, `:::diagram`, or `:::framework` directives. Consult a neighboring article for directive fields. Leave a blank line between a table's final row and its closing `:::` so Markdown formatting does not absorb the delimiter into the table. Include a dated `## December 2026 evidence update` for the December issue, recording what was checked and any material limits.

Run `npm run build:blog-content` after editing Markdown. It generates the tracked `src/js/data/markdown-blog-posts.js` module and reading times. `blog-data.js` includes those posts in the same catalogue as older articles. Do not edit the generated module manually. `npm run check:blog-content` and the unit suite detect source drift; production prebuild regenerates the data first.

## Media and discovery

Prefer relevant original publisher media. Keep proportions with `fit: contain` or the existing native-size treatment, visible credit, and a link to the original page. Add provenance, dimensions, conversion details, and SHA-256 hashes to `src/assets/data/blog-media-sources.json`. Publisher rights remain with the publisher. Update [the media audit](BLOG_MEDIA_AUDIT.md) without rewriting historical records.

The build derives article pages, journal cards, related reading, structured metadata, feeds, and sitemap entries from the shared catalogue. Run `npm run assets:blog-catalog` to refresh the tracked catalogue and count module. Update the manually maintained AssistMe catalogue in `workers/assistme-chat/src/index.js`, its fallback response, the Python prompt in `api/config.py`, and the frontend question in `src/js/modules/chatbot.js`.

The 2026 archive currently contains 24 articles, exactly two per month from January through December. Its audit and archive range text live in `scripts/build/audit-blog-content.mjs` and `scripts/build/generate-blog-pages.mjs`. Change those expectations deliberately when extending the archive. Keep the README's current count accurate and dated records historical.

## Verification and publication

1. Run `npm run build:blog-content`, `npm run audit:blog-content`, `npm run assets:blog-catalog`, and the Markdown and catalogue unit tests.
2. Run the production build, quality checks, and repository test suites appropriate to the change. Inspect new article images, source links, table overflow, heading anchors, evidence navigation, search, feeds, and metadata.
3. Check new posts in light and dark mode at 375, 768, and 1440 pixels using the existing blog-reader and article-theme tests. Inspect table interiors as well as page overflow: a scroll container can hide a column even when the page fits. Prefer wrapping headers and readable cell spacing for simple tables; preserve horizontal scrolling for wider data. Check that the scroll hint appears only when needed, then focus the table region and use both horizontal arrow keys to reach the last column and return. Visually inspect the rendered pages; passing token checks does not replace looking at the result.
4. Update the changelog and relevant documentation with the actual changes and verification. Follow the user's current publication instructions. For this repository the owner has authorized direct pushes to `main`; do not create an unsolicited pull request.
5. After publication, verify the deployed commit and both article URLs. Report source or deployment limitations precisely rather than claiming checks that were not performed.

The authoring skill at `.agents/skills/portfolio-blog/SKILL.md` points here so editorial and build instructions have one maintained source.
