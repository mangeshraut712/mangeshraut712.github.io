import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

test('command palette hands off focus on navigation but restores it on Escape', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await gotoSiteReady(page);
  const toggle = page.locator('#search-toggle');
  const input = page.locator('#search-input');
  await toggle.focus();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(toggle).toBeFocused();

  await page.keyboard.press('ControlOrMeta+k');
  await expect(input).toBeFocused();
  await input.press('ArrowDown');
  await expect(page.locator('#search-results [aria-selected="true"]')).toHaveAttribute(
    'data-section',
    'skills'
  );
  await input.press('Enter');
  const skills = page.locator('#skills');
  await expect(skills).toBeFocused();
  await expect(skills).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(skills).not.toHaveAttribute('tabindex', '-1');
  expect(
    await skills.evaluate(
      el =>
        el.contains(document.activeElement) ||
        !!(el.compareDocumentPosition(document.activeElement) & Node.DOCUMENT_POSITION_FOLLOWING)
    )
  ).toBe(true);
});
