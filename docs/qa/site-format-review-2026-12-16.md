# Site formatting review, 16 December 2026

The build contains 24 articles, 12 case studies, the blog archive, two retired article notices and eight other pages. The review covers each of these 47 pages in light and dark mode at 375, 768 and 1440 CSS pixels. Chrome and WebKit together produce 564 page views. The three redirects and the Google verification file have separate checks.

## Reproduce the review

Build the site with `npm run build`. Start `node scripts/utils/serve-dist.js` and run the following in a second terminal with Chrome and Playwright WebKit installed.

```sh
REVIEW_BASE=http://127.0.0.1:4180 REVIEW_ENGINES=both node scripts/qa/site-format-audit.mjs
```

Omit `REVIEW_BASE` to check GitHub Pages after deployment. The script uses the local build for the URL inventory. Each run writes JSON and screenshots to a fresh temporary directory unless `REVIEW_OUT` is set. Set `REVIEW_SHOTS=0` for measurements alone.

The audit checks the applied theme, document width, clipped headings and cells, table scroll regions, internal anchors, loaded images, article and case study borders, unrendered Markdown directives, runtime errors and axe findings in the main content. It opens all Monitor views. Very long pages use top, middle and end screenshots. Review the screenshots alongside the measurements. Live provider data can change between visits.

## Regression checks

- On the X algorithm article, focus the five-column table on a phone. Scroll to the last column and back with the arrow keys. Resize to desktop and check the hint disappears.
- Check the Portfolio score and Bug Tracker database name. The case study tests also cover 320 and 1024 pixels in both themes.
- On Monitor, check the active tab label, section descriptions and response charts in the stacked mobile layout.
- Select a calendar day with no events and check the action button, today's date and the selected date. Check all six WHOOP score colors on white and black. Check the Luma tag and contribution text while changing years.
- Open Systems tabs and Uses categories with the keyboard and check their accessible roles.
