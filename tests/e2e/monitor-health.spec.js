import { expect, test } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

async function openMonitor(page) {
  await gotoSite(page, '/monitor.html');
  await expect(page.locator('#public-status-title')).not.toHaveText(
    'Checking service availability'
  );
  await expect(page.locator('.status-refresh').first()).toBeEnabled();
}

for (const failure of ['offline', 'http', 'empty', 'malformed']) {
  test(`Run Checks recovers from ${failure} health data`, async ({ page }) => {
    let probes = 0;
    let mode = failure === 'offline' ? 'offline' : 'initial';
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (mode !== 'offline' && path === '/api/monitor/status') {
        probes++;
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
    await openMonitor(page);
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
      await expect(page.locator('#monitor-summary-text')).toContainText(
        'Backend health checks unavailable',
        { timeout: 1800 }
      );
      await expect(run).toBeFocused({ timeout: 1500 });
    }
    const previousProbes = probes;
    mode = 'recovered';
    await run.press('Enter');
    await expect(grid).toContainText('recovered', { timeout: 4000 });
    if (failure === 'http') expect(probes).toBeGreaterThan(previousProbes);
    await expect(run).toBeFocused({ timeout: 1500 });
    await expect(run).toBeEnabled();
  });
}

for (const hold of ['health', 'metrics']) {
  test('Manual health survives slower ' + hold, async ({ page }) => {
    let release,
      calls = 0,
      held = false;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/monitor/status')
        return route.fulfill({ json: { status: 'ok', checks: [] } });
      const initial = path === '/api/monitor/health' && ++calls === 1;
      if (
        (hold === 'health' && initial) ||
        (hold === 'metrics' && path === '/api/monitor/metrics')
      ) {
        held = true;
        await gate;
      }
      if (path !== '/api/monitor/health') return route.fulfill({ status: 503, json: {} });
      return route.fulfill({
        json: {
          status: 'healthy',
          checks: [{ name: initial ? 'earlier' : 'manual', status: 'healthy', message: 'ok' }],
        },
      });
    });
    await openMonitor(page);
    await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
    const grid = page.locator('#health-checks');
    try {
      await expect.poll(() => held && calls === 1).toBe(true);
      if (hold === 'metrics') await expect(grid).toContainText('earlier');
      await page.locator('#btn-run-health-checks').press('Enter');
      await expect(grid).toContainText('manual');
    } finally {
      release();
    }
    await expect(page.locator('.status-refresh').first()).toBeEnabled();
    await expect(grid).toContainText('manual', { timeout: 1200 });
  });
}

test('A later visibility refresh wins over an in-flight manual check', async ({ page }) => {
  let calls = 0,
    release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/monitor/status')
      return route.fulfill({ json: { status: 'ok', checks: [] } });
    if (path !== '/api/monitor/health') return route.fulfill({ status: 503, json: {} });
    const n = ++calls;
    if (n === 2) await gate;
    return route.fulfill({
      json: {
        status: 'healthy',
        checks: [{ name: 'response-' + n, status: 'healthy', message: 'ok' }],
      },
    });
  });
  await openMonitor(page);
  await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
  const grid = page.locator('#health-checks');
  const run = page.locator('#btn-run-health-checks');
  await expect(grid).toContainText('response-1');
  await expect(page.locator('.status-refresh').first()).toBeEnabled();
  try {
    await run.press('Enter');
    await expect.poll(() => calls).toBe(2);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(grid).toContainText('response-3');
    await expect(page.locator('.status-refresh').first()).toBeEnabled();
  } finally {
    release();
  }
  await expect(run).toBeEnabled();
  await expect(grid).toContainText('response-3', { timeout: 1500 });
});

test('a late failed discovery cannot undo a successful retry', async ({ page }) => {
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  let mode = 'offline';
  let healthCalls = 0;
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/monitor/status' && url.hostname === '127.0.0.1') {
      if (mode === 'retry') return route.fulfill({ json: { status: 'ok', checks: [] } });
      if (mode === 'delay') {
        mode = 'retry';
        await gate;
      }
    }
    if (url.pathname === '/api/monitor/health') {
      if (++healthCalls > 1) return route.fulfill({ status: 503, json: {} });
      return route.fulfill({
        json: { status: 'healthy', checks: [{ name: 'Recovered', status: 'healthy' }] },
      });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  await openMonitor(page);
  await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
  const grid = page.locator('#health-checks');
  await expect(grid).toContainText('Unable to load');
  const refresh = page.locator('.status-refresh').first();
  await expect(refresh).toBeEnabled();
  try {
    mode = 'delay';
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => mode).toBe('retry');
    await page.locator('#btn-run-health-checks').press('Enter');
    await expect(grid).toContainText('Recovered');
  } finally {
    release();
  }
  await expect(refresh).toBeEnabled();
  await expect(grid).toContainText('Recovered', { timeout: 1500 });
  expect(healthCalls).toBe(1);
  await expect(page.locator('#monitor-summary-text')).not.toContainText(
    'unavailable from this deployment'
  );
});

test('a refresh cannot republish old checks while the manual result is pending', async ({
  page,
}) => {
  let calls = 0,
    releaseMetrics,
    releaseManual;
  const metrics = new Promise(resolve => {
    releaseMetrics = resolve;
  });
  const manual = new Promise(resolve => {
    releaseManual = resolve;
  });
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/monitor/status')
      return route.fulfill({ json: { status: 'ok', checks: [] } });
    if (path === '/api/monitor/metrics') await metrics;
    if (path !== '/api/monitor/health') return route.fulfill({ status: 503, json: {} });
    const id = ++calls;
    if (id === 2) await manual;
    return route.fulfill({
      json: { status: 'healthy', checks: [{ name: 'check-' + id, status: 'healthy' }] },
    });
  });
  await openMonitor(page);
  await page.getByRole('tab', { name: 'Diagnostics', exact: true }).click();
  const grid = page.locator('#health-checks');
  try {
    await expect(grid).toContainText('check-1');
    await page.locator('#btn-run-health-checks').press('Enter');
    await expect.poll(() => calls).toBe(2);
    releaseMetrics();
    await expect(page.locator('.status-refresh').first()).toBeEnabled();
    await expect(grid).toContainText('Checking', { timeout: 1800 });
  } finally {
    releaseMetrics();
    releaseManual();
  }
  await expect(grid).toContainText('check-2');
});
