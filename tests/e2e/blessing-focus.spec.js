import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

test('support dialogs contain focus and return it to the matching button', async ({ page }) => {
  await gotoSiteReady(page);
  await page.evaluate(() => {
    document.body.style.overflow = 'auto';
  });
  for (const key of ['ganesh', 'hanuman']) {
    const button = page.locator('[data-blessing="' + key + '"]');
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.locator('.blessing-modal-overlay');
    const close = dialog.locator('.blessing-modal-close');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.locator('.blessing-modal-yt-btn')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('auto');
  }
});

test('support dialog dismissal restores the clicked button and preserves a replacement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoSiteReady(page);
  const first = page.locator('[data-blessing="ganesh"]');
  const second = page.locator('[data-blessing="hanuman"]');
  await first.click();
  const close = page.locator('.blessing-modal-close');
  await expect(close).toBeFocused();
  await close.click();
  await expect(first).toBeFocused();
  await page.evaluate(() => document.querySelector('[data-blessing="hanuman"]').click());
  await expect(close).toBeFocused();
  await page.waitForTimeout(300);
  await expect(page.locator('.blessing-modal-overlay')).toHaveCount(1);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.mouse.click(3, 3);
  await expect(second).toBeFocused();
  await expect(page.locator('.blessing-modal-overlay')).toHaveCount(0);
});
