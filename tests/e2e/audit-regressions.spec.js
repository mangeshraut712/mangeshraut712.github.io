import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

test.use({ viewport: { width: 375, height: 812 } });

test('music status changes do not resize the hero card', async ({ page }) => {
  await gotoSite(page, '/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(2000);
  const heights = await page.evaluate(() => {
    const status = document.querySelector('#status-text');
    const card = document.querySelector('#music-card .music-card-inner');
    status.textContent = 'Listening';
    const loading = card.getBoundingClientRect().height;
    status.textContent = 'Recently Played';
    return { loading, loaded: card.getBoundingClientRect().height };
  });
  expect(Math.abs(heights.loading - heights.loaded)).toBeLessThan(1);
});

test('mobile travel header has room for its places control', async ({ page }) => {
  await gotoSite(page, '/travel.html');
  await page.waitForLoadState('load');
  const result = await page.evaluate(() => {
    const panel = document.querySelector('#travel-sidebar-toggle').getBoundingClientRect();
    const brand = document.querySelector('.travel-nav__brand').getBoundingClientRect();
    return {
      width: panel.width,
      height: panel.height,
      gap: panel.left - brand.right,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(result.width).toBeGreaterThanOrEqual(80);
  expect(result.height).toBeGreaterThanOrEqual(44);
  expect(result.gap).toBeGreaterThan(0);
  expect(result.overflow).toBe(0);
});

test('calendar dates meet contrast requirements in light mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('themeMode', 'light');
    localStorage.setItem('theme', 'light');
  });
  await gotoSite(page, '/contact.html');
  await page.waitForLoadState('load');
  await expect(page.locator('#calendar-widget .day-cell:not(.empty)').first()).toBeVisible();
  const result = await new AxeBuilder({ page })
    .include('#calendar-widget')
    .withRules(['color-contrast'])
    .analyze();
  expect(result.violations).toEqual([]);
});

test('changelog search combines terms with type and area and resets from empty results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoSite(page, '/changelog.html');
  const search = page.getByRole('searchbox', { name: 'Search updates' });
  const entries = page.locator('.changelog-entry');
  await expect(entries.first()).toBeVisible();
  const total = await entries.count();
  await page.setViewportSize({ width: 320, height: 812 });
  const title = page.locator('.changelog-entry__title').first();
  await expect
    .poll(() => title.evaluate(el => el.getBoundingClientRect().right))
    .toBeLessThanOrEqual(320);
  await search.fill('palette Enter');
  await page.getByRole('button', { name: 'Fixes', exact: true }).click();
  await page.locator('#changelog-filters-toggle').click();
  await page.locator('#changelog-tag-filters [data-tag="design"]').click();
  await expect(page.locator('#changelog-filters-toggle')).toBeFocused();
  await expect(entries.first()).toBeVisible();
  await expect(
    page.locator('.changelog-entry:not([data-type="fix"][data-areas~="design"])')
  ).toHaveCount(0);
  await search.fill('zznoresultsforthisquery');
  await expect(page.locator('#changelog-results-label')).toHaveText('No matching updates');
  await page.locator('[data-reset-filters]').click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(entries).toHaveCount(total);
});
