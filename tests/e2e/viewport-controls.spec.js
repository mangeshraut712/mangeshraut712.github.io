import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

for (const theme of ['light', 'dark']) {
  test(`currently tabs keep the full labels inside their buttons in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('themeMode', value), theme);
    await page.setViewportSize({ width: 320, height: 680 });
    await gotoSite(page, '/#contact', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const tabs = page.locator('.currently-tab');
    await expect(tabs).toHaveCount(3);
    for (const width of [320, 375, 390, 421, 768]) {
      await page.setViewportSize({ width, height: 812 });
      expect(
        await tabs.evaluateAll(buttons =>
          buttons
            .filter(button => {
              const bounds = button.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(button.querySelector('span'));
              const lines = [...range.getClientRects()];
              return (
                bounds.height < 44 ||
                (button.dataset.tab !== 'shows' && lines.length > 1) ||
                lines.some(
                  r =>
                    r.left < bounds.left - 1 ||
                    r.right > bounds.right + 1 ||
                    r.bottom > bounds.bottom + 1
                )
              );
            })
            .map(b => b.textContent.trim())
        ),
        `labels at ${width}px`
      ).toEqual([]);
    }
  });

  test(`Uses and Changelog search stay reachable after rotation in ${theme}`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('themeMode', value), theme);
    for (const path of ['/uses.html', '/changelog.html']) {
      await page.setViewportSize({ width: 390, height: 844 });
      await gotoSite(page, path, { waitUntil: 'load' });
      const toolbar = page.locator(path === '/uses.html' ? '.uses-toolbar' : '.changelog-search');
      await expect(page.locator('.a11y-toolbar__main')).toBeVisible();
      for (const [width, height] of [
        [844, 390],
        [915, 390],
        [820, 1180],
        [1024, 768],
        [1080, 810],
      ]) {
        await page.setViewportSize({ width, height });
        await expect
          .poll(() =>
            toolbar.evaluate(
              el =>
                el.scrollWidth <= el.clientWidth + 1 &&
                el.getBoundingClientRect().right <= innerWidth + 1
            )
          )
          .toBe(true);
        if (height <= 390) {
          await expect
            .poll(() =>
              toolbar.evaluate(
                el =>
                  el.getBoundingClientRect().right <=
                  document.querySelector('.a11y-toolbar__main').getBoundingClientRect().left
              )
            )
            .toBe(true);
          if (path === '/changelog.html') {
            await expect
              .poll(() =>
                page.locator('#changelog-search').evaluate(input => {
                  const r = input.getBoundingClientRect();
                  return document.elementFromPoint(r.right - 22, r.top + r.height / 2) === input;
                })
              )
              .toBe(true);
          }
        }
      }
    }
  });
}
