import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

test('Contact prepares section disclosures independently of the main bootstrap', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 412, height: 823 } : { width: 1440, height: 900 });
  await page.route('**/js/core/bootstrap.js?*', route => route.abort());
  await gotoSite(page, '/#contact');
  const preview = page.locator('#experience-timeline');
  await expect(preview).toHaveAttribute('data-preview-bound', 'true');
  await expect(preview.locator('.experience-item.is-preview-hidden')).toHaveCount(3);
  const expand = page.locator('[data-preview-for="experience-timeline"] button');
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.scrollIntoViewIfNeeded();
  await expand.click();
  await expect(preview.locator('.experience-item.is-preview-hidden')).toHaveCount(0);
  await expect(expand).toHaveAttribute('aria-expanded', 'true');
});

test('Contact does not load homepage music until the visitor returns to Home', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 412, height: 823 } : { width: 1440, height: 900 });
  let musicRequests = 0;
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/js/modules/lastfm.js')) musicRequests += 1;
  });
  await gotoSite(page, '/#contact');
  await page.waitForLoadState('load');
  await page.waitForTimeout(3000);
  expect(musicRequests).toBe(0);
  if (isMobile) {
    await page.touchscreen.tap(10, 200);
  } else {
    await page.mouse.wheel(0, -20000);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(100);
  await expect.poll(() => musicRequests).toBeGreaterThan(0);
});

test('Contact defers offscreen section styles until the reader scrolls back', async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize(isMobile ? { width: 412, height: 823 } : { width: 1440, height: 900 });
  await gotoSite(page, '/#contact');
  await page.waitForTimeout(10_000);
  const aboutStyles = page.locator('link[data-lazy-style-key~="about"]');
  await expect(aboutStyles).not.toHaveAttribute('data-style-loaded', 'true');

  const contact = page.locator('#contact');
  const offset = () => contact.evaluate(el => el.getBoundingClientRect().top);
  const before = await offset();
  const x = (await contact.boundingBox()).x + 10;
  const y = Math.max(110, before + 15);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.waitForTimeout(1000);
  expect(Math.abs((await offset()) - before)).toBeLessThan(30);
  await expect(aboutStyles).not.toHaveAttribute('data-style-loaded', 'true');

  await page.locator('#about').evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
  await expect(aboutStyles).toHaveAttribute('data-style-loaded', 'true');
});
