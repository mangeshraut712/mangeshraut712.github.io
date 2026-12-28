import { expect, test } from './helpers/isolated-test.js';

const pathPrefix = process.env.TEST_TARGET === 'github' ? '/mangeshrautarchive' : '';
const gotoSite = (page, path = '/') =>
  page.goto(`${pathPrefix}${path}`, { waitUntil: 'domcontentloaded' });

async function openShareDialog(page) {
  await page.waitForSelector('#website-share-toggle', { state: 'visible', timeout: 20_000 });
  await page.locator('#website-share-toggle').click();
  await expect(page.locator('#website-share-dialog')).toHaveClass(/active/);
  await page.waitForFunction(() => {
    const dialog = document.getElementById('website-share-dialog');
    if (!dialog?.classList.contains('active')) return false;
    return Number.parseFloat(getComputedStyle(dialog).opacity || '0') >= 0.85;
  });
}

test.describe('Share widget cross-browser', () => {
  test('repairs the share button when the accessibility toolbar is restored from an older state', async ({
    page,
  }) => {
    await gotoSite(page);

    await expect(page.locator('.a11y-toolbar')).toBeVisible();
    await expect(page.locator('#website-share-toggle')).toBeVisible();

    await page.locator('#website-share-toggle').evaluate(button => button.remove());
    await expect(page.locator('#website-share-toggle')).toHaveCount(0);

    await page.evaluate(async () => {
      await window.websiteShareWidget.ensureShareToggleReady();
    });

    await expect(page.locator('#website-share-toggle')).toBeVisible();
    await openShareDialog(page);
  });

  test('share card opens with QR, copy row, and the published-site label', async ({ page }) => {
    await gotoSite(page);

    await expect(page.locator('.a11y-toolbar')).toBeVisible();
    await openShareDialog(page);

    const card = page.locator('.website-share-card');
    await expect(card).toBeVisible();

    const cardBox = await card.boundingBox();
    expect(cardBox?.width ?? 0).toBeGreaterThan(300);
    expect(cardBox?.height ?? 0).toBeGreaterThan(400);

    await expect(page.locator('.website-share-qr')).toBeVisible();
    await expect(page.locator('#website-share-copy')).toBeVisible();
    await expect(page.locator('.website-share-origin')).toHaveText('Live on GitHub Pages');
    await expect(page.locator('.share-mirror-tab')).toHaveCount(0);

    const dialogState = await page.evaluate(() => {
      const dialog = document.getElementById('website-share-dialog');
      const style = dialog ? getComputedStyle(dialog) : null;
      return {
        active: dialog?.classList.contains('active'),
        display: style?.display,
        visibility: style?.visibility,
        opacity: style?.opacity,
      };
    });

    expect(dialogState.active).toBe(true);
    expect(dialogState.display).toBe('grid');
    expect(dialogState.visibility).toBe('visible');
    expect(Number.parseFloat(dialogState.opacity || '0')).toBeGreaterThan(0.85);
  });

  test('share card closes with escape', async ({ page }) => {
    await gotoSite(page);
    await openShareDialog(page);

    await page.keyboard.press('Escape');
    await expect(page.locator('#website-share-dialog')).not.toHaveClass(/active/);
  });

  test('QR code uses the published GitHub Pages URL', async ({ page }) => {
    await gotoSite(page);
    await openShareDialog(page);

    const initialSrc = await page.locator('.website-share-qr').getAttribute('src');
    expect(initialSrc).toContain(
      encodeURIComponent('https://mangeshraut712.github.io/mangeshrautarchive/')
    );

    expect(initialSrc).not.toContain(encodeURIComponent('https://mangeshraut.pro'));
    expect(initialSrc).not.toContain(encodeURIComponent('https://mraut.vercel.app'));
  });
});

test.describe('Share widget mobile layout', () => {
  test.use({ viewport: { width: 440, height: 956 }, isMobile: true, hasTouch: true });

  test('close button does not overlap the published-site label', async ({ page }) => {
    await gotoSite(page);
    await openShareDialog(page);

    const layout = await page.evaluate(() => {
      const close = document.querySelector('.website-share-close')?.getBoundingClientRect();
      const origin = document.querySelector('.website-share-origin')?.getBoundingClientRect();
      const hits = (a, b) =>
        a &&
        b &&
        !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
      return {
        overlapsOrigin: hits(close, origin),
        closeLeft: close?.left,
        originRight: origin?.right,
        clearance: close && origin ? close.left - origin.right : null,
        hasHeaderRow: !!document.querySelector('.website-share-card-top'),
      };
    });

    expect(layout.overlapsOrigin).toBe(false);
    expect(layout.hasHeaderRow).toBe(true);
    if (layout.clearance !== null) {
      expect(layout.clearance).toBeGreaterThanOrEqual(4);
    }
  });
});

test('share options wrap from the first reverse Tab and restore the opener', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  await gotoSite(page);
  await openShareDialog(page);
  const dialog = page.locator('#website-share-dialog');
  const close = dialog.getByRole('button', { name: 'Close share options' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const email = dialog.locator('[data-social="Email"]');
  await expect(email).toBeFocused();
  await expect(email).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await expect(close).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.locator('#website-share-toggle')).toBeFocused();
});

test('background controls cannot take focus from an open share dialog', async ({ page }) => {
  await gotoSite(page);
  await openShareDialog(page);
  await page.locator('#home-heading').focus();
  await expect(page.locator('#website-share-dialog :focus')).toHaveCount(1);
  await page.locator('.website-share-close').click();
  await page.locator('#home-heading').focus();
  await expect(page.locator('#home-heading')).toBeFocused();
});

test('a page shortcut cannot open a second overlay behind Share', async ({ page }) => {
  await gotoSite(page);
  await expect(page.locator('#search-toggle')).toHaveAttribute('data-lazy-module-bound', 'true');
  await openShareDialog(page);
  // Detect the capture-phase lazy loader synchronously, before it queues a click.
  const intercepted = await page.evaluate(
    () =>
      !document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })
      )
  );
  expect(intercepted).toBe(false);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('#search-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await openShareDialog(page);
  await page.keyboard.press('ControlOrMeta+k');
  const search = page.locator('#search-overlay');
  await expect(search).toHaveCount(1);
  expect(await search.evaluate(node => node.classList.contains('active'))).toBe(false);
  await page.keyboard.press('Escape');
  await expect(page.locator('#website-share-toggle')).toBeFocused();
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.locator('#search-input')).toBeFocused();
});

for (const source of ['shortcut', 'button']) {
  for (const closeEarly of [true, false]) {
    test(`a delayed search ${source} stays closed ${closeEarly ? 'after Share closes' : 'while Share is open'}`, async ({
      page,
    }) => {
      let release;
      const held = new Promise(resolve => {
        release = resolve;
      });
      await page.route('**/modules/search.js*', async r => {
        await held;
        await r.fallback();
      });
      await gotoSite(page);
      const share = page.locator('#website-share-toggle');
      await expect(share).toBeVisible();
      await expect(page.locator('#search-toggle')).toHaveAttribute(
        'data-lazy-module-bound',
        'true'
      );
      const load = page.waitForRequest('**/modules/search.js*', { timeout: 2500 });
      if (source === 'shortcut') await page.keyboard.press('ControlOrMeta+k');
      else await page.locator('#search-toggle').click();
      await load;
      await openShareDialog(page);
      await expect(page.locator('.website-share-close')).toBeFocused();
      if (closeEarly) {
        await page.keyboard.press('Escape');
        await expect(share).toBeFocused();
      }
      release();
      await expect(page.locator('#search-overlay')).toHaveCount(1);
      // Allow the deferred shortcut timer and its animation frame to run.
      await page.waitForTimeout(500);
      await expect(page.locator('#search-overlay')).not.toHaveClass(/active/);
      if (!closeEarly) await page.locator('.website-share-close').click();
      await expect(share).toBeFocused();
      await expect(page.locator('#search-input')).toBeHidden({ timeout: 1000 });
      await page.keyboard.press('ControlOrMeta+k');
      await expect(page.locator('#search-input')).toBeFocused({ timeout: 1800 });
    });
  }
}
