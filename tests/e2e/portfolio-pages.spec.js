import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';
import { whoburnedmoreProfile as usage } from '../../src/js/data/whoburnedmore-data.js';

test.describe('portfolio page navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });
  test.afterEach(async ({ page }) => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    ).toBeLessThanOrEqual(1);
  });
  test('homepage footer follows the visitor’s year', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2028-01-01T12:00:00Z'));
    await gotoSite(page, '/');
    await expect(page.locator('.footer-copy')).toContainText(
      'Copyright © 2028 Mangesh Raut Archive'
    );
  });
  test('FAQ takes visitors directly to GitHub activity', async ({ page }) => {
    await gotoSite(page, '/');
    const item = page.locator('.faq-item').filter({ hasText: 'Where can I review' });
    await item.locator('summary').click();
    await item.getByRole('link', { name: 'GitHub Operating View' }).click();
    await expect(page.locator('#projects-refresh-btn')).toBeEnabled();
    await expect(page.locator('#stat-repos')).toHaveText(/^[1-9]/);
    await expect(page.locator('#stat-repos')).toBeInViewport();
  });
  test('Systems separates profiles and switches between model and cache data', async ({ page }) => {
    await gotoSite(page, '/systems.html#tokenization');
    await expect(page.locator('[data-usage-profiles] a')).toHaveCount(2);
    await expect(page.locator('[data-usage-profiles]')).toContainText(usage.lifetimeBurn);
    const models = page.locator('#token-tab-models');
    await models.click();
    await expect(models).toHaveAttribute('aria-selected', 'true');
    await models.press('ArrowRight');
    await expect(page.locator('#token-tab-cache')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.systems-token-cache-card').first()).toContainText(
      usage.cacheTelemetry[0].value
    );
  });
  test('Travel filters by place, expands, collapses and clears empty results', async ({ page }) => {
    const india = page.locator('#country-pills [data-country="India"]');
    await gotoSite(page, '/travel.html');
    await india.click();
    const stops = page.locator('.travel-stop');
    await expect(stops).toHaveCount(Number(await india.locator('strong').textContent()));
    const first = page.locator('.travel-stop__main').first();
    await first.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await first.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#place-search').fill('no such place xyz');
    await page.locator('[data-reset-travel]').click();
    await expect(india).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#place-search')).toHaveValue('');
    await expect(stops).toHaveCount(
      await page
        .locator('.country-pill strong')
        .evaluateAll(els => els.reduce((sum, el) => sum + Number(el.textContent), 0))
    );
  });
  test('Uses opens shared chapters and keeps the catalog usable', async ({ page }) => {
    await gotoSite(page, '/uses.html#keynote-slide-2');
    await expect(page.locator('#keynote-slide-2')).toBeVisible();
    await page.locator('#keynote-tab-2').press('End');
    await expect(page.locator('#keynote-slide-6')).toBeVisible();
    await expect(page).toHaveURL(/#keynote-slide-6$/);
    await page.locator('#uses-search').fill('Codex');
    await expect(page.locator('#uses-grid')).toContainText('Codex');
    await page.locator('#uses-search-clear').click();
    await expect(page.locator('#uses-search')).toHaveValue('');
  });
  test('Changelog can find the editor, model and linked commit', async ({ page }) => {
    await gotoSite(page, '/changelog.html');
    const input = page.locator('#changelog-search');
    const entry = page.locator('[data-id="2026-12-17-home-music"]');
    for (const term of ['Codex desktop', 'GPT-6', '6f23aea6']) {
      await input.fill(term);
      await expect(entry).toBeVisible();
    }
    await expect(page.locator('.changelog-entry:visible')).toHaveCount(1);
    await entry.locator('summary').click();
    await expect(entry.locator('.change-credit')).toContainText('Codex Desktop');
    await expect(entry.locator('.change-credit')).toContainText('GPT-6');
    await expect(entry.locator('.changelog-entry__commit')).toHaveAttribute(
      'href',
      /commit\/6f23aea6/
    );
    await page.locator('#changelog-reset').click();
    await expect(input).toHaveValue('');
  });
});

test('Changelog credits distinguish session settings from a recorded family', async ({ page }) => {
  await gotoSite(page, '/changelog.html?area=design&type=fix&q=gpt-6.3-astra+medium+cli');
  const search = page.locator('#changelog-search');
  await expect(search).toHaveValue('gpt-6.3-astra medium cli');
  const entry = page.locator('[data-id="85b74516"]');
  await expect(entry.locator('.change-credit')).toContainText('GPT-6.3 Astra');
  await expect(entry.locator('.change-credit')).toContainText('Codex Desktop');
  await entry.locator('summary').click();
  const details = entry.locator('.changelog-entry__attribution');
  await expect(details).toContainText('Medium');
  await expect(details).toContainText('GitHub CLI');
  await expect(details).toContainText('Coding session');
  await expect(entry.locator('.changelog-entry__commit')).toHaveAttribute(
    'href',
    'https://github.com/mangeshraut712/mangeshraut712.github.io/commit/85b74516'
  );
  await page.locator('#changelog-reset').click();
  await expect(page).not.toHaveURL(/\?/);
  await search.fill('f9a1dcf9');
  await expect(page.locator('.changelog-entry')).toHaveCount(2);
  await expect(page).toHaveURL(/q=f9a1dcf9/);
  await page.reload();
  await expect(page.locator('.changelog-entry')).toHaveCount(2);
  await expect(page.locator('.change-credit').first()).toContainText('GPT-6.3 Astra');
  await expect(page.locator('.change-credit').last()).toContainText('Model family');
  await expect(page.locator('.change-credit').last()).not.toContainText('Astra');
});

test('Changelog loads published commits, searches MCP credits and keeps the archive offline', async ({
  page,
}) => {
  const sha = 'cab12345'.repeat(5);
  const feed = '**/js/data/changelog-commits.json';
  await page.route(feed, route =>
    route.fulfill({
      json: [
        {
          id: sha,
          sha,
          date: '2026-12-25',
          title: 'Update <example>',
          type: 'fix',
          tags: ['other'],
          model: 'Example 3',
          ide: 'Test editor',
          cli: 'Test CLI',
          reasoning: 'Medium',
          mcp: 'Calendar',
          commitVerified: true,
          attributionSource: 'pull-request',
        },
      ],
    })
  );
  await gotoSite(page, '/changelog.html?q=cab12345+Calendar');
  const entry = page.locator('[data-id="' + sha + '"]');
  await expect(entry.locator('h3')).toHaveText('Update <example>');
  await entry.locator('summary').click();
  await expect(entry.locator('.changelog-entry__attribution')).toContainText('Calendar');
  await expect(entry.locator('.changelog-entry__attribution')).toContainText(
    'Pull request commits'
  );
  await page.unroute(feed);
  await page.route(feed, route => route.fulfill({ status: 503, body: 'offline' }));
  await gotoSite(page, '/changelog.html?q=85b74516');
  await expect(page.locator('[data-id="85b74516"]')).toBeVisible();
});
