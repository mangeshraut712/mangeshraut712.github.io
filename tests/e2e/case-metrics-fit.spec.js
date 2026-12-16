import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';
import { caseStudies } from '../../src/js/modules/case-studies-data.js';
import { upstreamStudies } from '../../src/js/data/upstream-studies.js';

test('case-study metric values fit every case study on phones, tablets and desktop', async ({
  page,
}) => {
  test.setTimeout(180000);
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript(value => localStorage.setItem('themeMode', value), theme);
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 812 });
      for (const study of [...caseStudies, ...upstreamStudies]) {
        await gotoSite(page, `/case-studies/${study.slug}.html`);
        await page.waitForLoadState('load');
        await page.evaluate(() => document.fonts.ready);
        const overflowing = await page
          .locator('.case-study-metric strong')
          .evaluateAll(elements =>
            elements
              .filter(element => element.scrollWidth > element.clientWidth + 1)
              .map(element => element.textContent)
          );
        expect(overflowing, `${study.slug}: metric overflow at ${width}px in ${theme}`).toEqual([]);
      }
    }
  }
});
