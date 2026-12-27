import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

test('contact copy reports refusal and permits a keyboard retry', async ({ page }) => {
  await gotoSiteReady(page);
  const button = page.locator('.contact-channel-copy-btn').first();
  const toast = page.locator('#shadcn-copy-toast');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Denied');
        },
      },
    });
    document.execCommand = () => false;
  });
  await button.press('Enter');
  await expect(toast).toContainText('Copy failed', { timeout: 3000 });
  await expect(toast.locator('svg')).toHaveCount(0);
  await expect(button).toBeFocused();
  await page.evaluate(() => {
    document.execCommand = () => true;
  });
  await button.press('Enter');
  await expect(toast).toHaveText(await button.getAttribute('data-copy-label'));
  await expect(button).toBeFocused();
});

test('repeated Enter while clipboard permission is pending starts one copy', async ({ page }) => {
  await gotoSiteReady(page);
  const button = page.locator('.contact-channel-copy-btn').first();
  await page.evaluate(() => {
    window.copyCalls = 0;
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: () => {
          window.copyCalls++;
          return new Promise(resolve => {
            window.finishCopy = resolve;
          });
        },
      },
    });
  });
  await button.press('Enter');
  await button.press('Enter');
  expect(await page.evaluate(() => window.copyCalls)).toBe(1);
  await page.evaluate(() => window.finishCopy());
  await expect(button).toHaveClass(/is-copied/);
  await expect(button).toBeFocused();
});
