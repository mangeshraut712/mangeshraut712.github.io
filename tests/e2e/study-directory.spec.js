import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';
import { caseStudies } from '../../src/js/modules/case-studies-data.js';
import { upstreamStudies } from '../../src/js/data/upstream-studies.js';

const all = [...caseStudies, ...upstreamStudies];

test('all studies are real links even without JavaScript', async ({ browser, baseURL }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
  try {
    await gotoSite(page, '/case-studies/');
    await expect(page.locator('.study-tools')).toBeHidden();
    const links = await page
      .locator('.study-list a')
      .evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
    expect(links.sort()).toEqual(all.map(study => `./${study.slug}.html`).sort());
  } finally {
    await page.close();
  }
});

for (const theme of ['light', 'dark']) {
  test(`case studies support combined filters, reset and return navigation in ${theme}`, async ({
    page,
  }) => {
    await page.addInitScript(value => localStorage.setItem('themeMode', value), theme);
    await gotoSite(page, '/case-studies/');
    const results = page.locator('.study-list li:visible');
    const search = page.locator('#study-search');
    await expect(search).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [844, 390],
      [1024, 768],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(() =>
          [
            document.documentElement,
            ...document.querySelectorAll('.study-directory, .study-list a, .study-tools'),
          ].every(node => node.scrollWidth <= node.clientWidth + 1)
        )
      ).toBe(true);
    }
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(results).toHaveCount(caseStudies.length);
    await search.fill('python RAG');
    await expect(results).toHaveCount(1);
    await expect(results).toContainText('HindAI');
    await page.getByRole('button', { name: 'Open source', exact: true }).click();
    await expect(results).toHaveCount(0);
    await expect(page.locator('#study-count')).toHaveText('No matching studies');
    await page.locator('#study-reset').click();
    await expect(search).toBeFocused();
    await expect(results).toHaveCount(all.length);
    await page.getByRole('button', { name: 'Open source', exact: true }).click();
    await expect(results).toHaveCount(upstreamStudies.length);
    await search.fill('carbon-design-system/carbon');
    await results.locator('a').click();
    await expect(page.locator('h1')).toHaveText(
      upstreamStudies.find(s => s.slug === 'carbon-datepicker').title
    );
    await page.getByRole('link', { name: 'All case studies', exact: true }).click();
    await expect(search).toBeVisible();
  });
}
