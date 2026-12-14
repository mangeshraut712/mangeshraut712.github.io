import { expect, test } from './helpers/isolated-test.js';
import { gotoSite } from './helpers/site.js';
import AxeBuilder from '@axe-core/playwright';

for (const [width, theme] of [
  [375, 'light'],
  [1440, 'dark'],
]) {
  test(`selected work navigation and Quick Look at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await gotoSite(page, '/');
    const root = page.locator('#selected-work');
    const strip = root.locator('#work-strip');
    const position = root.locator('.work-position');
    const cover = root.getByRole('button', { name: /Quick look at/ });
    await expect(position).toHaveText('1 / 3');
    if (width < 1024) await page.locator('.hero-work-shortcut a').click();
    await expect(root).toBeInViewport();
    await expect(cover).toHaveCount(1);
    await expect(cover).toHaveAccessibleName('Quick look at HindAI');
    await cover.click();
    const dialog = page.getByRole('dialog', { name: 'HindAI' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close preview' })).toBeFocused();
    await expect(dialog.locator('.work-stack')).toContainText('Gemma');
    await expect(dialog.locator('.work-source')).toHaveAttribute(
      'href',
      /github.com\/mangeshraut712\/Hindai$/
    );
    await expect(dialog.locator('.work-read')).toHaveAttribute(
      'href',
      /case-studies\/hindai.html$/
    );
    const audit = await new AxeBuilder({ page })
      .include('#work-dialog')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(cover).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(position).toHaveText('2 / 3');
    await expect(cover).toHaveAccessibleName('Quick look at CES Energy Analytics');
    await root.getByRole('button', { name: 'Next project' }).click();
    await expect(position).toHaveText('3 / 3');
    await cover.click();
    await expect(root.locator('.work-source')).toHaveCount(0);
    await expect(root.locator('.work-read')).toHaveAttribute(
      'href',
      /case-studies\/bug-tracker.html$/
    );
    await root.getByRole('button', { name: 'Close preview' }).click();
    await expect(cover).toBeFocused();
    await strip.press('ArrowRight');
    await expect(position).toHaveText('1 / 3');
    await root.getByRole('button', { name: 'Previous project' }).click();
    await expect(position).toHaveText('3 / 3');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBe(0);
  });
}

test.describe('static portfolio', () => {
  test.use({ javaScriptEnabled: false });
  test('project covers are usable case study links without scripts', async ({ page }) => {
    await gotoSite(page, '/');
    const covers = page.locator('#work-strip a.work-cover');
    await expect(covers).toHaveCount(3);
    await expect(page.locator('#selected-work a:not([href])')).toHaveCount(0);
    await expect(page.locator('.work-controls')).toBeHidden();
    await covers.first().click();
    await expect(page).toHaveURL(/case-studies\/hindai.html$/);
    await expect(page.locator('h1')).toContainText('HindAI');
  });
});
