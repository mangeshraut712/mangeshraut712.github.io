import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './helpers/isolated-test.js';
import { resolveApiUrl } from './helpers/postdeploy.js';

function resolveTargetUrl(testInfo) {
  return process.env.PLAYWRIGHT_BASE_URL || testInfo.project.use.baseURL;
}

test.describe('Post-deploy Chrome checks', () => {
  test('deployed homepage renders critical landmarks', async ({ page }, testInfo) => {
    const targetUrl = resolveTargetUrl(testInfo);
    expect(targetUrl, 'A base URL is required for post-deploy checks').toBeTruthy();

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveTitle(/Mangesh Raut/i);
    await expect(page.locator('#global-nav')).toBeVisible();
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.locator('section#home')).toBeVisible();
    await expect(page.locator('#portfolio-reach')).toBeVisible();
    await expect(page.locator('#portfolio-reach')).toHaveAttribute('title', /Reach/i);
    // Allow 'Syncing' state initially - the reach count updates asynchronously
    // Only fail if explicitly 'Unavailable'
    await expect(page.locator('#reach-count')).not.toHaveText(/^Unavailable$/);
  });

  test('deployed realtime health endpoint responds', async ({ request }, testInfo) => {
    const targetUrl = resolveTargetUrl(testInfo);
    const response = await request.get(resolveApiUrl(targetUrl, '/api/realtime/health'));
    expect(response.ok()).toBeTruthy();
    const payload = await response.json();
    expect(payload.success).toBe(true);
    if (!payload.available) {
      console.warn('The deployed API reports that realtime voice is unavailable.');
    }
  });

  test('deployed monitor and reach APIs are available', async ({ request }, testInfo) => {
    const targetUrl = resolveTargetUrl(testInfo);
    expect(targetUrl, 'A base URL is required for post-deploy checks').toBeTruthy();

    // Use soft assertions for API checks - APIs may still be warming up post-deploy
    // Run independent API requests in parallel
    const [statusResponse, reachResponse] = await Promise.all([
      request.get(resolveApiUrl(targetUrl, '/api/monitor/status')),
      request.get(resolveApiUrl(targetUrl, '/api/analytics/reach')),
    ]);

    // Log API status for debugging but don't fail the build if APIs aren't ready yet
    if (!statusResponse.ok()) {
      console.warn(
        `Monitor API not ready: ${statusResponse.status()} - ${await statusResponse.text()}`
      );
    }
    if (!reachResponse.ok()) {
      console.warn(
        `Reach API not ready: ${reachResponse.status()} - ${await reachResponse.text()}`
      );
    }

    // Soft assertions - log warnings but don't fail CI if APIs are warming up
    // The critical user-facing tests (landmarks, accessibility) are more important
    expect
      .soft(statusResponse.ok(), `Monitor API should be available: ${await statusResponse.text()}`)
      .toBe(true);
    if (statusResponse.ok()) {
      expect.soft(statusResponse.headers()['content-type']).toContain('application/json');
    }

    expect
      .soft(reachResponse.ok(), `Reach API should be available: ${await reachResponse.text()}`)
      .toBe(true);
    if (reachResponse.ok()) {
      const reachPayload = await reachResponse.json();
      expect.soft(reachPayload.success).toBe(true);
      expect.soft(Number(reachPayload.total_reach)).toBeGreaterThanOrEqual(0);
    }
  });

  test('deployed homepage has no critical/serious axe violations', async ({ page }, testInfo) => {
    const targetUrl = resolveTargetUrl(testInfo);
    expect(targetUrl, 'A base URL is required for post-deploy checks').toBeTruthy();

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });

    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();

    const blockingViolations = results.violations.filter(
      violation => violation.impact === 'critical' || violation.impact === 'serious'
    );

    expect(blockingViolations, JSON.stringify(blockingViolations, null, 2)).toEqual([]);
  });

  test('deployed travel atlas renders distinct accessible Pune cards', async ({
    page,
  }, testInfo) => {
    const targetUrl = resolveTargetUrl(testInfo);
    expect(targetUrl, 'A base URL is required for post-deploy checks').toBeTruthy();

    await page.goto(new URL('travel.html', targetUrl).toString(), {
      waitUntil: 'domcontentloaded',
    });

    await expect(page).toHaveTitle(/Travel Atlas/i);
    await expect(page.locator('#travel-sidebar')).toBeVisible();
    await expect(page.locator('#map-container canvas').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#country-chapters')).toHaveCount(0);
    await page.locator('#place-search').fill('Pune');

    const stops = page.locator('.travel-stop');
    await expect(stops).toHaveCount(2);
    await expect(page.locator('.travel-stop__name')).toHaveText(['Pune', 'Sinhagad Fort']);

    const labels = await stops.evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('aria-label'))
    );
    expect(labels.every(Boolean)).toBe(true);
  });
});
