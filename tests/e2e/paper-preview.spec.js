import { expect, test } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

async function paperLink(page) {
  await gotoSiteReady(page, '/#publications');
  const link = page.locator('.publication-preview-link');
  await link.scrollIntoViewIfNeeded();
  await expect(link).toHaveAttribute('data-pub-preview-bound', '1');
  return link;
}

test('paper preview restores keyboard focus after each dismissal', async ({ page }) => {
  const link = await paperLink(page);
  const dialog = page.locator('#publication-modal');
  const close = dialog.getByRole('button', { name: 'Close paper preview' });
  for (const action of ['escape', 'button', 'overlay']) {
    await link.press(action === 'button' ? 'Space' : 'Enter');
    await expect(close).toBeFocused();
    await expect(dialog.locator('iframe')).toHaveAttribute('src', /RTFERS paper\.pdf#view=FitH$/);
    if (action === 'escape') await page.keyboard.press('Escape');
    if (action === 'button') await close.press('Enter');
    if (action === 'overlay') {
      await dialog.locator('.publication-modal-overlay').click({ position: { x: 5, y: 5 } });
    }
    await expect(dialog).toBeHidden();
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
  }
});

test('paper preview keeps the PDF destination for native link actions', async ({ page }) => {
  const link = await paperLink(page);
  await expect(link).toHaveAttribute('href', /RTFERS paper\.pdf$/);
  for (const modifier of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
    const handled = await link.evaluate((node, key) => {
      let prevented;
      node.addEventListener(
        'click',
        event => {
          prevented = event.defaultPrevented;
          event.preventDefault();
        },
        { once: true }
      );
      node.dispatchEvent(new MouseEvent('click', { [key]: true, cancelable: true, bubbles: true }));
      return prevented;
    }, modifier);
    expect(handled).toBe(false);
    await expect(page.locator('#publication-modal')).toBeHidden();
  }
});
