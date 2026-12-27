import { expect, test } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

for (const failure of ['offline', 'http', 'empty', 'malformed']) {
  test(`Run Checks recovers from ${failure} health data`, async ({ page }) => {
    let mode = failure === 'offline' ? 'offline' : 'initial';
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (mode !== 'offline' && path === '/api/monitor/status') {
        return route.fulfill({ json: { status: 'ok', checks: [] } });
      }
      if (path !== '/api/monitor/health' || ['http', 'offline'].includes(mode)) {
        return route.fulfill({ status: 503, json: {} });
      }
      const checks =
        mode === 'empty'
          ? []
          : mode === 'malformed'
            ? [null]
            : [{ name: mode, status: 'healthy', message: 'ok' }];
      return route.fulfill({ json: { status: mode === 'empty' ? 'degraded' : 'healthy', checks } });
    });
    await gotoSite(page, '/monitor.html');
    await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
    const grid = page.locator('#health-checks');
    const run = page.locator('#btn-run-health-checks');
    if (failure !== 'offline') {
      await expect(grid).toContainText('initial');
      mode = failure;
      await run.press('Enter');
    }
    await expect(grid).toContainText('Unable to load health checks', { timeout: 4000 });
    await expect(run).toBeEnabled();
    if (failure === 'offline') {
      await expect(page.locator('#overall-status')).toContainText('Unavailable');
    } else {
      await expect(run).toBeFocused({ timeout: 1500 });
    }
    mode = 'recovered';
    await run.press('Enter');
    await expect(grid).toContainText('recovered', { timeout: 4000 });
    await expect(run).toBeFocused({ timeout: 1500 });
    await expect(run).toBeEnabled();
  });
}
