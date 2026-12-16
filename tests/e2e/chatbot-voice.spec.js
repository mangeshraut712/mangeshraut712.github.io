import { test, expect } from './helpers/isolated-test.js';
import { gotoSite, openChatbot, sendChatbotDraft } from './helpers/site.js';

test.use({ serviceWorkers: 'block' });

// Keep microphone input synthetic, even when this suite targets the published site.
async function openWithSpeech(page, path = '/', theme = 'light', supported = true, hosted = false) {
  await page.addInitScript(
    ({ theme, supported }) => {
      localStorage.setItem('theme', theme);
      localStorage.setItem('portfolio-analytics-disabled', '1');
      const state = (window.speechTest = {
        starts: 0,
        stops: 0,
        tracks: [],
        spoken: [],
        turns: [],
        pending: false,
      });
      class Recognition {
        start() {
          state.starts++;
          state.current = this;
          if (state.failStart) throw new Error('Unavailable');
          queueMicrotask(() => this.onstart?.());
        }
        stop() {
          queueMicrotask(() => {
            if (state.lastWords) state.say(state.lastWords);
            this.onend?.();
          });
        }
        abort() {
          state.stops++;
        }
      }
      state.say = (...phrases) => {
        const results = phrases.map(text =>
          Object.assign([{ transcript: text }], { isFinal: true })
        );
        state.current.onresult?.({ resultIndex: 0, results });
      };
      for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) {
        Object.defineProperty(window, key, {
          configurable: true,
          value: supported ? Recognition : undefined,
        });
      }
      const devices = {};
      state.devices = devices;
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: devices });
      Object.defineProperty(devices, 'getUserMedia', {
        configurable: true,
        value: async () => {
          const ctx = (state.context ||= new AudioContext());
          const stream = ctx.createMediaStreamDestination().stream;
          state.tracks.push(...stream.getTracks());
          return stream;
        },
      });
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [{ lang: 'en-IN', name: 'Local test voice', voiceURI: 'test-india' }],
          addEventListener() {},
          cancel() {
            state.audio = null;
          },
          speak(utterance) {
            state.audio = utterance;
            state.spoken.push([utterance.text, utterance.voice?.voiceURI]);
          },
        },
      });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        configurable: true,
        value: class {
          constructor(text) {
            this.text = text;
          }
        },
      });
      const original = window.fetch.bind(window);
      window.fetch = async (url, options = {}) => {
        if (!String(url).endsWith('/api/chat') || options.method !== 'POST')
          return original(url, options);
        const payload = JSON.parse(options.body);
        state.turns.push(payload.message);
        if (state.pending)
          await new Promise((resolve, reject) => {
            state.release = resolve;
            options.signal.addEventListener(
              'abort',
              () => {
                state.aborted = true;
                reject(new DOMException('Aborted', 'AbortError'));
              },
              { once: true }
            );
          });
        const text = 'Let me show you **two projects**.';
        return new Response(
          JSON.stringify({ type: 'chunk', content: text }) +
            '\n' +
            JSON.stringify({ type: 'done', full_content: text, metadata: { model: 'fixture' } }) +
            '\n',
          { headers: { 'Content-Type': 'application/x-ndjson' } }
        );
      };
    },
    { theme, supported }
  );
  await page.route('**/api/chat/health', r => r.fulfill({ json: { online: true } }));
  await page.route('**/api/tts/health', r => r.fulfill({ json: { available: hosted } }));
  await gotoSite(page, path);
  await openChatbot(page);
  expect(await page.evaluate(() => window.speechTest?.devices === navigator.mediaDevices)).toBe(
    true
  );
}

async function startVoice(page) {
  await page.locator('#chatbot-plus-btn').click();
  await page.getByRole('menuitem', { name: 'Voice Mode', exact: true }).click();
  await expect(page.locator('[data-voice-status]')).toHaveText('Listening…');
}

async function assertMicReleased(page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => window.speechTest.tracks.filter(track => track.readyState === 'live').length
      )
    )
    .toBe(0);
}

async function controlsFit(page, selector) {
  const sizes = await page.locator(selector).evaluateAll(controls =>
    controls.map(el => {
      const r = el.getBoundingClientRect();
      return {
        w: r.width,
        h: r.height,
        visible:
          r.left >= 0 &&
          r.right <= innerWidth + 1 &&
          r.top >= 0 &&
          r.bottom <= innerHeight + 1 &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      };
    })
  );
  expect(sizes).toHaveLength(3);
  for (const size of sizes) {
    expect(size.visible).toBe(true);
    expect(size.w).toBeGreaterThanOrEqual(44);
    expect(size.h).toBeGreaterThanOrEqual(44);
  }
}

for (const [width, height, theme] of [
  [320, 568, 'light'],
  [390, 844, 'dark'],
  [844, 390, 'light'],
  [768, 1024, 'dark'],
  [1024, 768, 'light'],
  [1440, 900, 'dark'],
  [1440, 900, 'light'],
]) {
  test(
    'voice controls, playback, draft and microphone lifecycle at ' + width + 'px ' + theme,
    async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWithSpeech(page, width === 768 ? '/systems.html' : '/', theme);
      const input = page.locator('#chatbot-input');
      await input.fill('Original draft');
      await startVoice(page);
      const mute = page.locator('[data-voice-mute]');
      const end = page.locator('[data-voice-end]');
      await expect(end).toBeFocused();
      await expect
        .poll(() => page.evaluate(() => window.speechTest.tracks.length))
        .toBeGreaterThan(0);
      await controlsFit(page, '[data-voice-choice],[data-voice-end],[data-voice-mute]');
      await mute.click();
      await expect(mute).toHaveText('Unmute');
      await assertMicReleased(page);
      await mute.click();
      await expect(page.locator('[data-voice-status]')).toHaveText('Listening…');
      await page.locator('[data-voice-choice]').selectOption('test-india');
      await page.evaluate(() => window.speechTest.say('Tell me about projects'));
      await expect(page.locator('[data-voice-assistant]')).toHaveText(
        'Let me show you two projects.'
      );
      await assertMicReleased(page);
      expect(await page.evaluate(() => window.speechTest.spoken)).toEqual([
        ['Let me show you two projects.', 'test-india'],
      ]);
      await page.locator('[data-voice-orb]').click();
      await expect(page.locator('[data-voice-status]')).toHaveText('Listening…');
      await end.click();
      await expect(page.locator('#chatbot-plus-btn')).toBeFocused();
      await expect(input).toHaveValue('Original draft');
      await assertMicReleased(page);
      await input.press('Control+f');
      await page.locator('.chat-find input').fill('two projects');
      await expect(page.locator('.chat-find-hit')).toHaveCount(1);
      await page.locator('.chat-find input').press('Escape');
      const mic = page.locator('#chatbot-voice-btn');
      await mic.click();
      await page.evaluate(() => window.speechTest.say('New', 'words'));
      await expect(input).toHaveValue('Original draft New words');
      await mic.click();
      await controlsFit(page, '[data-dictation-action]');
      await page.locator('[data-dictation-action="discard"]').click();
      await expect(input).toHaveValue('Original draft');
      await assertMicReleased(page);
      expect(await page.evaluate(() => window.speechTest.turns.length)).toBe(1);
    }
  );
}

test('dictation review, polish, send and read aloud work without duplicate submissions', async ({
  page,
}) => {
  await openWithSpeech(page);
  await page.locator('#chatbot-voice-btn').click();
  await page.evaluate(() => window.speechTest.say('Make this clear'));
  await expect(page.locator('[data-dictation-action="polish"]')).toBeVisible();
  await page.locator('[data-dictation-action="polish"]').click();
  await expect(page.locator('#chatbot-input')).toHaveValue(/show you/);
  await expect(page.locator('.chatbot-send-btn')).toBeEnabled();
  await page.locator('#chatbot-voice-btn').click();
  await page.evaluate(() => window.speechTest.say('please'));
  await page.keyboard.press('Escape');
  await page.locator('[data-dictation-action="send"]').click();
  await page.getByRole('button', { name: 'Read Aloud', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop reading' })).toBeVisible();
  await page.locator('.chatbot-close-btn').click();
  expect(await page.evaluate(() => window.speechTest.audio === null)).toBe(true);
  expect(await page.evaluate(() => window.speechTest.turns.length)).toBe(2);
  await assertMicReleased(page);
});

test('muting a pending voice request cancels it and End resets mute and captions', async ({
  page,
}) => {
  await openWithSpeech(page);
  await startVoice(page);
  await page.evaluate(() => {
    window.speechTest.pending = true;
    window.speechTest.say('Wait for my request');
  });
  await expect.poll(() => page.evaluate(() => window.speechTest.turns.length)).toBe(1);
  await page.locator('[data-voice-mute]').click();
  await expect.poll(() => page.evaluate(() => window.speechTest.aborted)).toBe(true);
  await expect(page.locator('[data-voice-status]')).toHaveText('Muted');
  await page.locator('[data-voice-end]').click();
  await expect(page.locator('.user-message')).toHaveCount(0);
  await startVoice(page);
  await expect(page.locator('[data-voice-mute]')).toHaveText('Mute');
  await expect(page.locator('[data-voice-user]')).toBeEmpty();
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect(page.locator('#chatbot-voice-mode')).toBeHidden();
  await assertMicReleased(page);
});

test('voice and dictation handle permission denial, startup failure and stale results', async ({
  page,
}) => {
  await openWithSpeech(page);
  const status = page.locator('#chatbot-dictation-status');
  await startVoice(page);
  await page.evaluate(() => window.speechTest.current.onerror({ error: 'not-allowed' }));
  await expect(page.locator('#chatbot-voice-mode')).toBeHidden();
  await expect(status).toBeVisible();
  await expect(status).toContainText('denied');
  await page.locator('#chatbot-voice-btn').click();
  await page.evaluate(() => {
    const rec = window.speechTest.current;
    const stale = rec.onresult;
    rec.onerror({ error: 'audio-capture' });
    stale({ results: [[{ transcript: 'stale' }]] });
  });
  await expect(status).toContainText('No microphone');
  await expect(page.locator('#chatbot-input')).toHaveValue('');
  await page.evaluate(() => {
    window.speechTest.failStart = true;
  });
  await page.locator('#chatbot-plus-btn').click();
  await page.getByRole('menuitem', { name: 'Voice Mode' }).click();
  await expect(status).toContainText('Unable to start');
  await assertMicReleased(page);
});

test('unsupported speech leaves text chat usable', async ({ page }) => {
  await openWithSpeech(page, '/', 'light', false);
  await page.locator('#chatbot-voice-btn').click();
  await expect(page.locator('#chatbot-dictation-status')).toContainText('keyboard microphone');
  await sendChatbotDraft(page, 'Tell me about projects');
  await expect(page.locator('.assistant-message').last()).toContainText('two projects');
});

test('hold to dictate includes the last word on release and does not auto-send', async ({
  page,
}) => {
  await openWithSpeech(page);
  const mic = page.locator('#chatbot-voice-btn');
  const bounds = await mic.boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => {
    window.speechTest.lastWords = 'Captured on release';
  });
  await page.mouse.up();
  await expect(page.locator('#chatbot-input')).toHaveValue('Captured on release');
  await expect(page.locator('[data-dictation-action="discard"]')).toBeVisible();
  await assertMicReleased(page);
  expect(await page.evaluate(() => window.speechTest.turns)).toHaveLength(0);
});

test('hosted speech failure falls back to device audio and a completed reply resumes listening', async ({
  page,
}) => {
  await page.route('**/api/tts', route =>
    route.fulfill({ status: 503, json: { message: 'Unavailable' } })
  );
  await openWithSpeech(page, '/', 'light', true, true);
  await startVoice(page);
  await page.locator('[data-voice-choice]').selectOption('asteria');
  await page.evaluate(() => window.speechTest.say('Tell me about projects'));
  await expect.poll(() => page.evaluate(() => window.speechTest.spoken.length)).toBe(1);
  await page.evaluate(() => window.speechTest.audio.onend());
  await expect(page.locator('[data-voice-status]')).toHaveText('Listening…');
  await expect(page.locator('[data-voice-choice]')).toContainText('Local test voice');
  await page.keyboard.press('Escape');
  await expect(page.locator('#chatbot-voice-mode')).toBeHidden();
  await assertMicReleased(page);
});

test('a device voice skips hosted synthesis even when cloud voices are available', async ({
  page,
}) => {
  let uploads = 0;
  await page.route('**/api/tts', route => {
    uploads++;
    return route.abort();
  });
  await openWithSpeech(page, '/', 'light', true, true);
  await startVoice(page);
  const select = page.locator('[data-voice-choice]');
  await expect(select).toContainText('Luna · Cloud');
  await select.selectOption('test-india');
  await page.evaluate(() => window.speechTest.say('Tell me about projects'));
  await expect
    .poll(() => page.evaluate(() => window.speechTest.spoken))
    .toEqual([['Let me show you two projects.', 'test-india']]);
  expect(uploads).toBe(0);
  await page.locator('[data-voice-end]').click();
  await assertMicReleased(page);
});

test('voice mode waits for corrected words when the recognizer flushes a partial question', async ({
  page,
}) => {
  await openWithSpeech(page);
  await startVoice(page);
  await page.evaluate(() => {
    const state = window.speechTest;
    state.lastWords = 'Tell me about projects';
    state.current.onresult({
      resultIndex: 0,
      results: [Object.assign([{ transcript: 'Tell me' }], { isFinal: false })],
    });
  });
  await expect
    .poll(() => page.evaluate(() => window.speechTest.turns))
    .toEqual(['Tell me about projects']);
  await page.locator('[data-voice-end]').click();
  await assertMicReleased(page);
});

test('hosted voice plays the chosen MP3 and releases playback when interrupted', async ({
  page,
}) => {
  let payload;
  await page.route('**/api/tts', route => {
    payload = route.request().postDataJSON();
    return route.fulfill({ contentType: 'audio/mpeg', body: 'ID3' });
  });
  await openWithSpeech(page, '/', 'light', true, true);
  await page.evaluate(() => {
    window.Audio = class {
      constructor(url) {
        this.src = url;
      }
      play() {
        window.speechTest.playing = this.src.startsWith('blob:');
        return Promise.resolve();
      }
      pause() {
        window.speechTest.playing = false;
      }
    };
  });
  await startVoice(page);
  await page.locator('[data-voice-choice]').selectOption('orion');
  await page.evaluate(() => window.speechTest.say('Tell me about projects'));
  await expect.poll(() => page.evaluate(() => window.speechTest.playing)).toBe(true);
  expect(payload).toEqual({
    text: 'Let me show you two projects.',
    voice: 'orion',
    response_format: 'mp3',
  });
  await assertMicReleased(page);
  await page.locator('[data-voice-orb]').click();
  await expect(page.locator('[data-voice-status]')).toHaveText('Listening…');
  expect(
    await page.evaluate(() => [window.speechTest.playing, window.speechTest.spoken.length])
  ).toEqual([false, 0]);
  await page.locator('[data-voice-end]').click();
  await assertMicReleased(page);
});

test('a decoded hosted reply ends without starting another media load', async ({ page }) => {
  // WebKit routes in-memory media URLs through the local-only network filter.
  await page.route(/^blob:/, route => route.continue());
  // A quarter second of silent mono PCM keeps this test offline while exercising
  // the browser decoder, the native ended event and the blob URL lifecycle.
  const wav = Buffer.alloc(4044);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  await page.route('**/api/tts', route => route.fulfill({ contentType: 'audio/wav', body: wav }));
  await openWithSpeech(page, '/', 'light', true, true);
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    window.speechTest.events = [];
    HTMLMediaElement.prototype.play = function () {
      if (this.src.startsWith('blob:')) {
        this.muted = true;
        for (const name of ['playing', 'ended', 'error'])
          this.addEventListener(name, () => window.speechTest.events.push(name));
      }
      return play.call(this);
    };
  });
  await startVoice(page);
  await expect(page.locator('[data-voice-choice]')).toHaveValue('luna');
  await page.evaluate(() => window.speechTest.say('Tell me about projects'));
  await expect.poll(() => page.evaluate(() => window.speechTest.starts)).toBe(2);
  await page.locator('[data-voice-end]').click();
  expect(await page.evaluate(() => window.speechTest.events)).toEqual(['playing', 'ended']);
  expect(await page.evaluate(() => window.speechTest.spoken)).toEqual([]);
  await assertMicReleased(page);
});
