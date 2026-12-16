import { test, expect } from './helpers/isolated-test.js';
import { gotoSite, sitePath } from './helpers/site.js';

test('privacy guide, signup disclosures and site analytics choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoSite(page, '/blog/');
  await page.locator('.newsletter-privacy a').click();
  await expect(page.locator('#newsletter')).toHaveAttribute('open', '');
  await page.locator('#guide').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#guide')).toBeFocused();
  await page.locator('#guide').click();
  await page.locator('#analytics-link').click();
  const toggle = page.getByRole('switch', { name: 'Allow site analytics' });
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(page.locator('#feedback')).toContainText('Analytics off');
  await page.reload();
  await expect(toggle).not.toBeChecked();
  const requests = [];
  page.on('request', req => {
    if (/googletagmanager\.com\/gtag|_vercel\/insights|\/analytics\/track/.test(req.url()))
      requests.push(req.url());
  });
  await gotoSite(page, '/', { waitUntil: 'load' });
  await page.mouse.move(30, 40);
  await expect(page.locator('footer .visitor-links a[href="privacy.html"]')).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem('portfolio_shared_session_id_v1'))
  ).toBeNull();
  await page.locator('footer .visitor-links a[href="privacy.html"]').click();
  await page.locator('#analytics summary').click();
  await expect(toggle).not.toBeChecked();
  expect(requests).toEqual([]);
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(
    await page.evaluate(() => localStorage.getItem('portfolio-analytics-disabled'))
  ).toBeNull();
});

test('reading settings apply on other pages and reset independently of analytics', async ({
  page,
}) => {
  await gotoSite(page, '/accessibility.html');
  await page.evaluate(() => localStorage.setItem('portfolio-analytics-disabled', '1'));
  await page.locator('#contrast').selectOption('1');
  await page.locator('#motion').selectOption('1');
  await page.locator('#text').selectOption('1.4');
  for (const route of ['/accessibility.html', '/privacy.html', '/case-studies/']) {
    await gotoSite(page, route, { waitUntil: 'load' });
    const root = page.locator('html');
    await expect(root).toHaveClass(/high-contrast/);
    await expect(root).toHaveClass(/reduce-motion/);
    await expect(root).toHaveCSS('font-size', '22.4px');
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        route + ' ' + width
      ).toBe(true);
    }
  }
  await gotoSite(page, '/accessibility.html');
  await page.locator('#reset').click();
  await expect(page.locator('#contrast')).toHaveValue('system');
  await expect(page.locator('#text')).toHaveValue('1');
  expect(await page.evaluate(() => localStorage.getItem('portfolio-analytics-disabled'))).toBe('1');
});

test('storage restrictions keep privacy text and theme switching usable', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('blocked');
      },
    })
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await gotoSite(page, '/privacy.html#analytics');
  await expect(page.getByRole('switch')).toBeDisabled();
  await expect(page.locator('#feedback')).toContainText('blocked');
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await gotoSite(page, '/accessibility.html');
  await page.locator('#text').selectOption('1.25');
  await expect(page.locator('#feedback')).toContainText('Couldn’t save');
  await expect(page.locator('#text')).toHaveValue('1');
});

test('travel settings links are reachable clear of the floating controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoSite(page, '/travel.html', { waitUntil: 'load' });
  await expect(page.locator('#travel-timeline .travel-stop').first()).toBeVisible();
  await page
    .locator('#travel-timeline .visitor-links a[href="accessibility.html"]')
    .click({ timeout: 8000 });
  await expect(page).toHaveURL(url => url.pathname === sitePath('/accessibility.html'));
});
