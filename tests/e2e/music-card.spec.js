import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './helpers/isolated-test.js';
import { gotoSiteReady } from './helpers/site.js';

const safeScreenshot = async (page, fileName) => {
  try {
    const outDir = path.resolve('artifacts/audit_screens');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    const filePath = path.isAbsolute(fileName) ? fileName : path.join(outDir, fileName);
    await page.screenshot({ path: filePath });
  } catch {
    // Graceful fallback for CI environments where local artifact dir does not exist
  }
};

test.describe('Apple Music Card — Permanent Compact Player & UX Polish', () => {
  test('renders permanent compact player with all controls visible and polished hover states', async ({
    page,
  }) => {
    await gotoSiteReady(page);

    const musicCard = page.locator('#music-card');
    await expect(musicCard).toBeVisible();

    // 1. Verify permanent compact card geometry (370px max width)
    const box = await musicCard.boundingBox();
    expect(box).toBeTruthy();
    expect(box.width).toBeLessThanOrEqual(380);
    expect(box.height).toBeGreaterThanOrEqual(75);

    // Album art should be prominent (~58px on desktop, ~50px on mobile)
    const artBox = await page.locator('.album-art-container').boundingBox();
    const viewport = page.viewportSize();
    const isMobile = viewport && viewport.width < 600;
    expect(artBox.width).toBeGreaterThanOrEqual(isMobile ? 48 : 56);
    expect(artBox.height).toBeGreaterThanOrEqual(isMobile ? 48 : 56);

    // Verify hero action buttons fit comfortably above the fold on desktop
    if (!isMobile && viewport) {
      const actionsBox = await page.locator('.hero-actions').boundingBox();
      expect(actionsBox.y + actionsBox.height).toBeLessThanOrEqual(
        Math.max(800, viewport.height * 0.85)
      );
    }

    // 2. Verify all core controls and elements are directly visible
    await expect(page.locator('#album-art')).toBeVisible();
    await expect(page.locator('#track-name')).toBeVisible();
    await expect(page.locator('#artist-name')).toBeVisible();
    await expect(page.locator('.status-badge')).toBeVisible();
    await expect(page.locator('#music-preview-btn')).toBeVisible();
    await expect(page.locator('#music-apple-link')).toBeVisible();
    const spotifyLink = page.locator('#music-spotify-link');
    await expect(spotifyLink).toBeVisible();
    await expect(page.locator('#music-scrubber-container')).toBeVisible();

    // Expand button should NOT be present
    await expect(page.locator('#music-expand-btn')).toHaveCount(0);

    // 3. Capture screenshot in Light mode
    await safeScreenshot(page, 'music_card_permanent_light.png');

    await expect(spotifyLink.locator('i')).toHaveCSS('color', 'rgb(30, 215, 96)');
    const hasHover = await page.evaluate(
      () => matchMedia('(hover: hover) and (pointer: fine)').matches
    );
    if (hasHover) {
      await spotifyLink.hover();
      await expect(spotifyLink.locator('.music-control-face')).toHaveCSS(
        'background-color',
        'rgb(30, 215, 96)'
      );
      await expect(spotifyLink.locator('i')).toHaveCSS('color', 'rgb(0, 0, 0)');
      await safeScreenshot(page, 'music_card_spotify_hover.png');
    } else {
      await expect(spotifyLink).toHaveAttribute('href', /^https:\/\/open\.spotify\.com\//);
      await spotifyLink.tap({ trial: true });
    }

    // 5. Test Dark theme toggle
    const themeBtn = page.locator('#theme-toggle');
    await expect(themeBtn).toBeVisible();
    await themeBtn.click();
    await page.waitForTimeout(400);
    await expect(musicCard).toBeVisible();
    await safeScreenshot(page, 'music_card_permanent_dark.png');

    if (hasHover) {
      await spotifyLink.hover();
      await expect(spotifyLink.locator('i')).toHaveCSS('color', 'rgb(0, 0, 0)');
      await safeScreenshot(page, 'music_card_spotify_hover_dark.png');
    } else {
      await expect(spotifyLink.locator('i')).toHaveCSS('color', 'rgb(30, 215, 96)');
      await spotifyLink.tap({ trial: true });
    }
  });

  test('permanent compact player renders cleanly on mobile viewports with no overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoSiteReady(page);

    const musicCard = page.locator('#music-card');
    await expect(musicCard).toBeVisible();

    const box = await musicCard.boundingBox();
    expect(box.width).toBeLessThanOrEqual(390);

    // Verify all primary elements are visible on mobile
    await expect(page.locator('#album-art')).toBeVisible();
    await expect(page.locator('#track-name')).toBeVisible();
    await expect(page.locator('#music-preview-btn')).toBeVisible();
    await expect(page.locator('#music-spotify-link')).toBeVisible();

    // Verify zero horizontal page overflow
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);

    await safeScreenshot(page, 'music_card_permanent_mobile.png');
  });
});
