import { expect, test } from './helpers/isolated-test.js';
import { gotoSite, gotoSiteReady, openChatbot } from './helpers/site.js';

test('voice initialization and selection survive blocked preference storage', async ({ page }) => {
  await page.addInitScript(() => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key === 'assistme_voice') throw new DOMException('Storage blocked', 'SecurityError');
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === 'assistme_voice') throw new DOMException('Storage full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
  });
  await gotoSite(page, '/');
  await openChatbot(page);
  const selectedVoice = await page.evaluate(async () => {
    const { voiceModeService } = await import('/js/services/VoiceModeService.js');
    voiceModeService.setVoice('asteria');
    return voiceModeService.selectedVoice;
  });
  expect(selectedVoice).toBe('asteria');
});

test('voice preferences ignore stale IDs and tolerate a denied storage getter', async ({
  page,
}) => {
  await gotoSite(page, '/');
  const result = await page.evaluate(async () => {
    const { default: VoiceModeService } = await import('/js/services/VoiceModeService.js');
    localStorage.setItem('assistme_voice', 'retired-voice');
    const stale = new VoiceModeService().selectedVoice;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Storage blocked', 'SecurityError');
      },
    });
    const voice = new VoiceModeService();
    voice.setVoice('orion');
    return { stale, selected: voice.selectedVoice };
  });
  expect(result).toEqual({ stale: 'luna', selected: 'orion' });
});

test('hero and music controls keep 44px targets and stop decorative motion', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await gotoSiteReady(page, '/');

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      cardHeight: document.querySelector('#music-card').getBoundingClientRect().height,
      statusBelowArtist:
        document.querySelector('.status-row').getBoundingClientRect().top >=
        document.querySelector('#artist-name').getBoundingClientRect().bottom,
      controlsRightOfDetails:
        document.querySelector('.music-header-meta').getBoundingClientRect().left >=
        document.querySelector('#track-name').getBoundingClientRect().right,

      controls: [
        ...document.querySelectorAll(
          '#name-pronounce-btn, #vibe-coder-badge, #portfolio-reach, .music-card-service-link'
        ),
      ].map(element => {
        const rect = element.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      }),
    }));
    expect(layout.overflow).toBe(false);
    expect(layout.cardHeight).toBeLessThan(128);
    expect(layout.statusBelowArtist).toBe(true);
    expect(layout.controlsRightOfDetails).toBe(true);
    expect(layout.controls).toHaveLength(6);
    expect(
      layout.controls.every(({ width: controlWidth, height }) => controlWidth >= 44 && height >= 44)
    ).toBe(true);
  }

  const motion = await page.evaluate(() => {
    document.querySelector('#music-card')?.classList.add('is-playing', 'is-audio-previewing');
    document.querySelector('#playing-indicator')?.classList.add('active');
    return [...document.querySelectorAll('#album-art, #playing-indicator span')].map(
      element => getComputedStyle(element).animationName
    );
  });
  expect(motion).toEqual(['none', 'none', 'none', 'none']);
});

test('music artwork rotates when playing and pauses when idle', async ({ page }) => {
  await page.route('**/api/music/recent?*', route =>
    route.fulfill({
      json: {
        recenttracks: {
          track: [
            {
              name: 'Motion check',
              artist: { '#text': 'Test artist' },
              '@attr': { nowplaying: 'true' },
            },
          ],
        },
      },
    })
  );
  await gotoSiteReady(page, '/');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(async theme => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.classList.toggle('dark', theme === 'dark');
        const { default: music } = await import('/js/modules/lastfm.js');
        music.setHeroMusicState('playing');
      }, theme);
      const sample = () =>
        page.locator('#album-art').evaluate(el => ({
          transform: getComputedStyle(el).transform,
          duration: getComputedStyle(el).animationDuration,
          iterations: getComputedStyle(el).animationIterationCount,
        }));
      await page.waitForTimeout(350);
      const before = await sample();
      await page.waitForTimeout(350);
      const after = await sample();
      expect(after.duration).toBe('8s');
      expect(after.iterations).toBe('infinite');
      expect(after.transform).not.toBe(before.transform);
      await page.screenshot({ path: `artifacts/motion-${width}-${theme}.png` });
      await page.evaluate(() => document.documentElement.classList.add('reduce-motion'));
      await expect(page.locator('#album-art')).toHaveCSS('animation-name', 'none');
      await expect(page.locator('#playing-indicator span').first()).toHaveCSS(
        'animation-name',
        'none'
      );
      await page.evaluate(() => document.documentElement.classList.remove('reduce-motion'));
      await expect(page.locator('#album-art')).toHaveCSS('animation-iteration-count', 'infinite');
    }
  }
  const start = await page.evaluate(async () => {
    const { default: music } = await import('/js/modules/lastfm.js');
    music.setHeroMusicState('idle');
    const artwork = document.querySelector('#album-art');
    const idle = getComputedStyle(artwork).animationPlayState;
    music.setHeroMusicState('playing');
    const playing = getComputedStyle(artwork).animationPlayState;
    // A short PCM WAV exercises real media play, pause, and ended events without network audio.
    const samples = 8000;
    const bytes = new Uint8Array(44 + samples * 2);
    const view = new DataView(bytes.buffer);
    const label = (offset, text) =>
      [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    label(0, 'RIFF');
    view.setUint32(4, bytes.length - 8, true);
    label(8, 'WAVE');
    label(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 8000, true);
    view.setUint32(28, 16000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    label(36, 'data');
    view.setUint32(40, samples * 2, true);
    music.currentPreviewUrl = `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
    await music.toggleAudioPreview();
    const previewing = getComputedStyle(artwork).animationPlayState;
    return { idle, playing, previewing };
  });
  expect(start).toEqual({ idle: 'paused', playing: 'running', previewing: 'running' });
  const paused = await page.evaluate(async () => {
    const { default: music } = await import('/js/modules/lastfm.js');
    await music.toggleAudioPreview();
    music.setHeroMusicState('idle');
    return getComputedStyle(document.querySelector('#album-art')).animationPlayState;
  });
  expect(paused).toBe('paused');
  await expect(page.locator('#music-preview-btn')).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(async () => {
    const { default: music } = await import('/js/modules/lastfm.js');
    await music.toggleAudioPreview();
  });
  await expect(page.locator('#music-preview-btn')).toHaveAttribute('aria-pressed', 'false', {
    timeout: 10000,
  });
  await expect(page.locator('#music-card')).not.toHaveClass(/is-audio-previewing/);
});

test('tab favicon tracks system theme independently of the page theme', async ({ page }) => {
  for (const path of ['/', '/systems.html', '/uses.html']) {
    await page.emulateMedia({ colorScheme: 'light' });
    await gotoSite(page, path);
    const icon = page.locator('link[data-system-favicon]');
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute('href', /favicon-light-20261101b\.png$/);
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.theme = 'dark';
    });
    await expect(icon).toHaveAttribute('href', /favicon-light-20261101b\.png$/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(icon).toHaveAttribute('href', /favicon-dark-20261101b\.png$/);
    const response = await page.request.get(await icon.getAttribute('href'));
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(icon).toHaveAttribute('href', /favicon-light-20261101b\.png$/);
  }
});

test('repeated track payloads preserve shelf nodes and track changes refresh them', async ({
  page,
}) => {
  await gotoSiteReady(page, '/');
  await page.waitForFunction(() => window.lastFmService?.currently?.recentContainer);
  const results = await page.evaluate(() => {
    const music = window.lastFmService;
    const shelf = music.currently.recentContainer;
    const records = [];
    for (const [name, artist] of [
      ['a|b', 'c'],
      ['a', 'b|c'],
      ['🎵', 'Artist'],
    ]) {
      for (const playing of [true, false]) {
        const track = {
          name,
          artist: { '#text': artist },
          '@attr': { nowplaying: String(playing) },
        };
        music.applyRecentPayload({ tracks: [track] }, 'test');
        const node = shelf.firstElementChild;
        music.applyRecentPayload({ tracks: [structuredClone(track)] }, 'test');
        records.push(
          node === shelf.firstElementChild &&
            node.querySelector('h4').textContent === name &&
            node.querySelector('p').textContent === artist &&
            node.classList.contains('is-now-playing') === playing
        );
      }
    }
    return records;
  });
  expect(results).toEqual(Array(6).fill(true));
});

test('home music buttons share a theme surface without the project explorer', async ({ page }) => {
  await gotoSiteReady(page, '/');
  await expect(page.locator('#home #project-explorer')).toHaveCount(0);
  await expect(page.locator('#projects')).toHaveCount(1);
  await page.mouse.move(0, 0);
  const apple = page.locator('#music-apple-link .music-control-face');
  const spotify = page.locator('#music-spotify-link .music-control-face');
  await expect(spotify).toBeVisible();
  for (const dark of [false, true]) {
    await page.evaluate(enabled => {
      document.documentElement.classList.toggle('dark', enabled);
      document.documentElement.dataset.theme = enabled ? 'dark' : 'light';
    }, dark);
    const surface = dark ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)';
    await expect(apple).toHaveCSS('background-color', surface);
    await expect(spotify).toHaveCSS('background-color', surface);
    await expect(spotify).toHaveCSS(
      'border-color',
      await apple.evaluate(el => getComputedStyle(el).borderColor)
    );
    await expect(spotify.locator('i')).toHaveCSS('color', 'rgb(30, 215, 96)');
  }
});

test('partial music refresh keeps distinct completed plays behind the live song', async ({
  page,
}) => {
  const tracks = ['One', 'Two', 'Two', 'Three', 'Four', 'Five', 'Six'].map((name, i) => ({
    name,
    artist: { '#text': 'Artist' },
    date: { uts: String(Math.floor(Date.now() / 1000) - 60 * i - 10) },
  }));
  await page.route('**/api/music/recent*', route =>
    route.fulfill({ json: { recenttracks: { track: tracks } } })
  );
  await gotoSiteReady(page, '/');
  await page.locator('#currently-section').scrollIntoViewIfNeeded();
  await page.waitForFunction(
    () =>
      window.lastFmService?.currently?.recentContainer &&
      document.querySelector('#currently-section')?.dataset.currentlyInit === 'true'
  );
  await page.locator('#currently-tab-music').click();
  const cards = page.locator('#recent-tracks-container .recent-track-card');
  await expect(cards.locator('h4')).toHaveText(['One', 'Two', 'Three', 'Four', 'Five', 'Six']);
  const musicNote = page.locator('#music-note');
  await expect(musicNote).toBeHidden();
  const toggle = page.getByRole('button', { name: 'Notes for Two by Artist', exact: true });
  await toggle.click();
  await expect(musicNote).toContainText('Last played');
  await expect(musicNote).toContainText('Three · Artist');
  await cards
    .nth(1)
    .locator('img')
    .evaluate(img => {
      img.src = 'assets/images/currently/cid.jpg';
    });
  await expect(musicNote.locator('img')).toHaveAttribute('src', /cid.jpg$/);
  await toggle.focus();
  const snapshot = await page.evaluate(() => {
    const service = window.lastFmService;
    const live = { name: 'Two', artist: { '#text': 'Artist' }, '@attr': { nowplaying: 'true' } };
    service.applyRecentPayload({ source: 'latest-song', tracks: [live] }, 'proxy');
    return Array.from(service.currently.recentContainer.querySelectorAll('h4'), h => h.textContent);
  });
  expect(snapshot).toEqual(['Two', 'One', 'Three', 'Four', 'Five', 'Six']);
  await expect(page.locator('#music-content')).toBeVisible();
  await expect(toggle).toBeFocused();
  await expect(musicNote.locator('h4')).toHaveText('Two');
  await expect(musicNote).toContainText('Now Playing');
  await expect(musicNote).not.toContainText('Last played');
  await expect(musicNote).toContainText('One · Artist');
  await page.locator('#music-content input[type=search]').fill('missing');
  await expect(musicNote).toBeHidden();
  await expect(page.locator('#music-content output')).toHaveText('No matching tracks');
});
