import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

test.use({ serviceWorkers: 'block' });

for (const width of [390, 1280]) {
  test(`project websites filter works with the offline catalog at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 854 });
    await page.route(/\/api\/github\/|api\.github\.com/, route => route.abort());
    await gotoSite(page, '/');
    const sites = page.locator('[data-project-lens="sites"]');
    await page.locator('#projects').scrollIntoViewIfNeeded();
    await expect(sites).toBeEnabled({ timeout: 8000 });
    await sites.click();
    await expect(sites).toHaveAttribute('aria-pressed', 'true');
    const cards = page.locator('#github-projects-container .showcase-project-card');
    await expect(cards.first()).toBeVisible();
    await expect(cards.locator('a.btn-demo')).toHaveCount(await cards.count());
    const search = page.locator('#project-search-input');
    await search.fill('Real-Time-Face-Emotion');
    await expect(cards).toHaveCount(1);
    await expect(cards.locator('a.btn-demo')).toHaveAttribute(
      'href',
      'https://mangeshraut712.github.io/Real-Time-Face-Emotion-Recognition-System/'
    );
    await search.fill('no-such-project-in-this-catalog');
    await page.locator('[data-projects-clear-filters]').click();
    await expect(search).toHaveValue('');
    await expect(page.locator('[data-project-lens="all"]')).toHaveAttribute('aria-pressed', 'true');
  });
}
