import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../workers/assistme-chat/src/index.js';

const origin = 'https://mangeshraut712.github.io';
const url = 'https://worker.local/api/tts';
const health = async env => (await worker.fetch(new Request(url + '/health'), env)).json();
function speak(env, data) {
  return worker.fetch(
    new Request(url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
    env
  );
}

test('only the Workers AI binding enables hosted voices and MP3 responses', async () => {
  const disabled = await health({ OPENROUTER_API_KEY: 'test-placeholder' });
  assert.equal(disabled.available, false);
  assert.deepEqual(disabled.voices, []);
  const calls = [];
  const env = {
    AI: {
      async run(...args) {
        calls.push(args);
        return new Response('ID3', { headers: { 'Content-Type': 'audio/mpeg' } });
      },
    },
  };
  const info = await health(env);
  assert.equal(info.available, true);
  assert.deepEqual(info.voices, ['luna', 'asteria', 'orion', 'angus']);
  assert.equal(calls.length, 0);
  for (const text of [null, ' ', {}, 'a'.repeat(info.maxCharacters + 1)]) {
    assert.equal((await speak(env, { text })).status, 400);
  }
  assert.equal(calls.length, 0);
  const response = await speak(env, { text: ' Hello ', model: 'other', voice: 'orion' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  assert.equal(await response.text(), 'ID3');
  assert.deepEqual(calls[0], [
    '@cf/deepgram/aura-1',
    { text: 'Hello', speaker: 'orion', encoding: 'mp3' },
    { returnRawResponse: true },
  ]);
  await speak(env, { text: 'Second', voice: 'unknown' });
  assert.equal(calls[1][1].speaker, info.voice);
});

test('quota exhaustion temporarily switches health and playback to the browser', async () => {
  let attempts = 0;
  const env = {
    AI: {
      async run() {
        attempts++;
        return new Response('quota exhausted', { status: 429 });
      },
    },
  };
  const response = await speak(env, { text: 'Hello' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).fallback, 'browser-speechSynthesis');
  assert.equal((await health(env)).available, false);
  assert.equal((await speak(env, { text: 'Again' })).status, 503);
  assert.equal(attempts, 1);
});
