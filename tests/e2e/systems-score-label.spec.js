import { test, expect } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';

test('Systems overview cards use the full width on phones', async ({ page }) => {
  await gotoSite(page, '/systems.html');
  const grid = page.locator('#systems-overview-grid');
  await expect(grid.locator('article')).toHaveCount(2);
  for (const width of [320, 375, 390, 600, 1280]) {
    await page.setViewportSize({ width, height: 812 });
    await expect
      .poll(() =>
        grid.evaluate(node => {
          const cards = Array.from(node.children, child => child.getBoundingClientRect());
          const [first, second] = cards;
          const stacked = second.top >= first.bottom;
          const bounds = node.getBoundingClientRect();
          return (
            cards.every(
              card =>
                card.left >= bounds.left - 1 &&
                card.right <= bounds.right + 1 &&
                (!stacked || card.width >= bounds.width - 2)
            ) &&
            Math.abs(first.width - second.width) < 2 &&
            (innerWidth >= 600 || stacked)
          );
        })
      )
      .toBe(true);
  }
});

test('Systems preview links stay aligned and reflect the current section', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 860 });
  await gotoSite(page, '/#engineering');
  const section = page.locator('#engineering');
  const rows = section.locator('.systems-links > *');
  await expect(rows).toHaveCount(4);
  await expect(section.locator('h2')).toBeInViewport();
  const active = page.locator('#global-nav .nav-link.active');
  await expect(active).toHaveText('Systems');
  await expect(active).toHaveAttribute('href', 'systems.html');
  await expect(
    section.locator('.engineering-metric-item, .engineering-public-statement')
  ).toHaveCount(0);
  for (const width of [1512, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    const aligned = await rows.evaluateAll(items =>
      items.every(
        item =>
          item.clientWidth === item.parentElement.clientWidth &&
          item.scrollWidth <= item.clientWidth + 1
      )
    );
    expect(aligned).toBe(true);
  }
  const toggle = section.locator('#arch-tree-toggle-btn');
  await toggle.click();
  await expect(section.locator('#architecture-tree-container')).toBeVisible();
  await expect(toggle.locator('.diagram-hide')).toBeVisible();
  await toggle.press('Enter');
  await expect(section.locator('#architecture-tree-container')).toBeHidden();
});

test('systems performance tile describes the audit gate without invented metrics', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await gotoSite(page, '/systems.html');
  const tile = page.locator('#systems-telemetry-bento [data-tile="performance"]');
  await tile.scrollIntoViewIfNeeded();
  const panels = page.locator('#systems-metrics-grid');
  await expect(panels.locator('.systems-metric-panel')).toHaveCount(4);
  expect(
    await panels.evaluate(grid =>
      [...grid.children].every(panel => panel.offsetWidth >= grid.clientWidth - 2)
    )
  ).toBe(true);
  await expect(tile.locator('.systems-tile-metric')).toHaveText('100/100/100/100');
  await expect(tile.locator('.systems-tile-foot')).toContainText('audit mode');
  const fits = await tile.locator('.systems-tile-metric').evaluate(element => {
    return element.scrollWidth <= element.clientWidth + 1;
  });
  expect(fits).toBe(true);
});

test('systems telemetry labels average latency and does not invent missing samples', async ({
  page,
}) => {
  await gotoSite(page, '/systems.html');
  const results = await page.evaluate(async () => {
    const { renderTelemetryBento } = await import('./js/modules/systems-viz.js');
    const parse = snapshot => {
      const doc = new DOMParser().parseFromString(renderTelemetryBento(snapshot), 'text/html');
      return {
        latency: doc.querySelector('[data-tile="verification"] .systems-tile-metric').textContent,
        caption: doc.querySelector('[data-tile="verification"] .systems-tile-caption').textContent,
        agent: doc.querySelector('[data-tile="agent"] .systems-tile-metric').textContent,
      };
    };
    return {
      absent: parse({ status: 'ok' }),
      present: parse({ status: 'ok', avg_latency_ms: 42 }),
    };
  });
  expect(results.absent.latency).toBe('Not measured');
  expect(results.present.latency).toBe('42ms');
  expect(results.present.caption).toContain('Average');
  expect(results.present.agent).toBe('Local');
});

test('reading position follows content above the new section after leaving Systems', async ({
  page,
  browserName,
}) => {
  // Keep Safari desktop coverage. Other engines use our observer only on narrow screens.
  if (browserName !== 'webkit') {
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await gotoSite(page, '/#engineering');
  await expect(page.locator('html')).toHaveClass(/section-anchoring/);
  await page.waitForLoadState('load');
  await page.locator('#arch-tree-toggle-btn').click();
  const section = page.locator('#recommendations');
  const top = () =>
    section.evaluate(async node => {
      // Measure after the browser has delivered pending resize notifications.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return node.getBoundingClientRect().top;
    });
  await section.evaluate(node => node.scrollIntoView({ behavior: 'instant' }));
  await expect(section).toBeInViewport();
  // Let lazy content settle before isolating a second resize above the reader.
  await section.evaluate(async node => {
    let previous = node.offsetTop;
    let since = performance.now();
    while (performance.now() - since < 500) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (node.offsetTop !== previous) {
        previous = node.offsetTop;
        since = performance.now();
      }
    }
  });
  const start = await top();
  expect(start).toBeGreaterThanOrEqual(0);
  expect(start).toBeLessThan(200);
  const above = page.locator('#experience');
  await above.evaluate(node => {
    node.style.setProperty('transition', 'none', 'important');
    node.style.setProperty('min-height', node.offsetHeight + 1600 + 'px', 'important');
  });
  await expect.poll(async () => Math.abs((await top()) - start)).toBeLessThan(4);
  await above.evaluate(node => node.style.removeProperty('min-height'));
  await expect.poll(async () => Math.abs((await top()) - start)).toBeLessThan(4);
  await expect(section).toBeInViewport();
});
