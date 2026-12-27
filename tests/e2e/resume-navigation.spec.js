import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

for (const key of ['Tab', 'Shift+Tab']) {
  test(`resume menu keeps the hero tab order on ${key}`, async ({ page, browserName }) => {
    await gotoSiteReady(page);
    const toggle = page.locator('#resume-dropdown-toggle');
    const items = page.locator('#resume-dropdown-menu .resume-dropdown-item');
    const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+' + key : key;

    // Use the closed toggle as the reference for this viewport and keyboard configuration.
    await toggle.press(tab);
    const neighbor = await page.evaluateHandle(() => document.activeElement);
    expect(
      await neighbor.evaluate(el => el !== document.body && el.id !== 'resume-dropdown-toggle')
    ).toBe(true);

    await toggle.press('Enter');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(items.last()).toBeFocused();
    await page.keyboard.press(tab);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(await neighbor.evaluate(el => document.activeElement === el)).toBe(true);
  });
}

test('opening the resume menu preserves End before the first paint', async ({ page }) => {
  await gotoSiteReady(page);
  await page.locator('#resume-dropdown-toggle').evaluate(async toggle => {
    toggle.focus();
    toggle.click();
    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await new Promise(resolve => requestAnimationFrame(resolve));
  });
  await expect(page.locator('#resume-dropdown-menu .resume-dropdown-item').last()).toBeFocused();
});
