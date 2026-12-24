import { test, expect } from './helpers/isolated-test.js';
import AxeBuilder from '@axe-core/playwright';
import { gotoSiteReady } from './helpers/site.js';

test('visible button and contact labels are part of their accessible names', async ({ page }) => {
  await gotoSiteReady(page);
  const results = await new AxeBuilder({ page })
    .withRules(['label-content-name-mismatch'])
    .analyze();
  expect(results.violations).toEqual([]);
  await expect(page.getByRole('button', { name: 'View Competency Matrix & Radar' })).toBeAttached();
  const summary = page.locator('summary#arch-tree-toggle-btn');
  await expect(summary.locator('.diagram-show')).toHaveText('Show architecture diagram');
  await expect(summary.locator('.diagram-hide')).toBeHidden();
});
