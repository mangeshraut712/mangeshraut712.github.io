import { expect, test } from './helpers/isolated-test.js';

for (const width of [375, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`utility controls remain reachable at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.addInitScript(mode => localStorage.setItem('themeMode', mode), theme);
      await page.goto('/contact.html');
      const controls = page.locator('#chatbot-toggle, #website-share-toggle, .a11y-toolbar__main');
      await expect(controls).toHaveCount(3);
      for (const control of await controls.all()) await expect(control).toBeVisible();
      const boxes = await controls.evaluateAll(nodes =>
        nodes.map(node => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        })
      );
      for (const box of boxes) {
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      if (width <= 768) {
        expect(
          Math.max(...boxes.map(box => box.y)) - Math.min(...boxes.map(box => box.y))
        ).toBeLessThan(2);
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            expect(Math.abs(boxes[i].x - boxes[j].x)).toBeGreaterThanOrEqual(44);
          }
        }
      }
      await page.locator('.a11y-toolbar__main').click();
      await expect(page.locator('.a11y-toolbar__panel')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    });
  }
}

test('normal loading does not register a service worker in modern browsers', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(3500);
  const scopes = await page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations()).map(registration => registration.scope)
  );
  expect(scopes).toEqual([]);
});

test('game difficulty waits for its deferred controls before accepting a tap', async ({ page }) => {
  let release;
  const ready = new Promise(resolve => {
    release = resolve;
  });
  await page.route('**/debug-runner.js*', async route => {
    await ready;
    await route.continue();
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/');
  await page.locator('.debug-runner-disclosure > summary').click();
  const hard = page.locator('#debug-seg-hard');
  await expect(hard).toBeDisabled();
  release();
  await expect(hard).toBeEnabled();
  await hard.click();
  await expect(hard).toHaveAttribute('aria-pressed', 'true');
});

test('runner keeps a paused game on return and remembers sound after reload', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#debug-runner-section');
  const disclosure = page.locator('.debug-runner-disclosure > summary');
  await disclosure.click();
  const play = page.locator('#runner-play');
  const sound = page.locator('#runner-sound');
  await expect(sound).toBeEnabled();
  await page
    .locator('.game-stage')
    .evaluate(stage => stage.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(sound).toBeInViewport({ ratio: 1 });
  await sound.click();
  await expect(sound).toHaveText('Sound off');
  await play.click();
  await expect(play).toHaveText('Pause');
  await expect(page.locator('#debug-seg-hard')).toBeDisabled();
  await expect(page.locator('#runner-distance')).not.toHaveText('0 m');
  await page.keyboard.press('p');
  await expect(play).toHaveText('Resume');
  const pausedAt = await page.locator('#runner-distance').innerText();
  await disclosure.click();
  await expect(play).toBeHidden();
  await disclosure.click();
  await expect(play).toHaveText('Resume');
  await expect(page.locator('#runner-distance')).toHaveText(pausedAt);
  await play.click();
  await expect(page.locator('#runner-distance')).not.toHaveText(pausedAt);
  await play.click();
  await page.locator('#runner-end').click();
  await expect(play).toHaveText('Play again');
  await expect(page.locator('#debug-seg-hard')).toBeEnabled();
  await page.reload();
  if (!(await disclosure.evaluate(el => el.parentElement.open))) await disclosure.press('Enter');
  await expect(sound).toHaveText('Sound off');
});

test('runner shows seconds at the finish and excludes time paused', async ({ page }) => {
  await page.goto('/');
  const disclosure = page.locator('.debug-runner-disclosure > summary');
  await disclosure.scrollIntoViewIfNeeded();
  await disclosure.press('Enter');
  await expect(page.locator('#debug-seg-hard')).toBeEnabled();
  await page.locator('#debug-seg-hard').press('Space');
  await page.locator('#runner-play').press('Enter');
  await expect(page.locator('#runner-status')).toHaveText('Running');
  await page.evaluate(() => {
    const game = window.debugRunnerGame;
    game.pause();
    game.startTime = game.pausedAt - 12500;
    game.pausedAt -= 7500;
    game.resume();
    game.win();
  });
  await expect(page.locator('#runner-status')).toHaveText(/Rooftop reached in 5\.0\d s/);
  await expect(page.locator('#runner-distance')).toHaveText('1,000 m');
  await expect(page.locator('#runner-progress')).toHaveJSProperty('value', 1000);
});
