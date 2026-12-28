import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

async function selectTitle(page) {
  await gotoSiteReady(page);
  const title = page.locator('.hero-title').first();
  await expect(title).toBeVisible();
  await title.evaluate(element => {
    window.getSelection().selectAllChildren(element);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  const copy = page.getByRole('button', { name: 'Copy selected text' });
  await expect(copy).toBeVisible();
  return copy;
}

test('a refused copy keeps the selected text available for retry', async ({ page }) => {
  await page.addInitScript(() => {
    window.writes = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(text) {
          window.writes.push(text);
          if (window.writes.length === 1) throw new Error('Denied');
        },
      },
    });
  });
  const copy = await selectTitle(page);
  const text = await page.evaluate(() => window.getSelection().toString());
  await copy.click();
  const status = page.locator('#shadcn-copy-toast');
  await expect(status).toContainText('Could not copy');
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(text);
  await copy.press('Enter');
  await expect(status).toContainText('Copied');
  expect(await page.evaluate(() => window.writes)).toEqual([text, text]);
});

test('missing clipboard support leaves a manual copy option', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  const copy = await selectTitle(page);
  await copy.click();
  const toast = page.locator('#shadcn-copy-toast');
  await expect(toast).toContainText('Could not copy');
  await expect(toast.locator('.toast-check-icon')).toHaveCount(0);
  await expect(copy).toBeVisible();
});

test('a pending copy neither repeats nor dismisses a newer selection', async ({ page }) => {
  await page.addInitScript(() => {
    window.writes = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText(text) {
          window.writes.push(text);
          return new Promise(resolve => {
            window.finishCopy = resolve;
          });
        },
      },
    });
  });
  const copy = await selectTitle(page);
  await copy.click();
  await copy.click();
  await expect(copy).toHaveAttribute('aria-busy', 'true');
  const title = page.locator('.hero-title').first();
  await title.evaluate(element => {
    const selection = window.getSelection();
    selection.setBaseAndExtent(element.firstChild, 0, element.firstChild, 8);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => window.getSelection().toString())).toBe('Software');
  await page.evaluate(() => window.finishCopy());
  await expect(copy).not.toHaveAttribute('aria-busy', 'true');
  await expect(copy).toBeVisible();
  await expect(page.locator('#shadcn-copy-toast')).not.toBeVisible();
  expect(await page.evaluate(() => window.writes)).toHaveLength(1);
});
