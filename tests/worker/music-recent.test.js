import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../workers/assistme-chat/src/index.js';
import { recentHistory } from '../../workers/assistme-chat/src/music-history.js';

const env = { LASTFM_API_KEY: 'test-only-key', LASTFM_USERNAME: 'test-listener' };

function mockRecentTracks(t, { upstreamFailure = false } = {}) {
  const limits = [];
  let fallbackCalls = 0;
  const track = {
    name: 'Local test track',
    artist: { '#text': 'Local test artist' },
    resolved_artwork: 'https://example.test/cover.png',
  };
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'ws.audioscrobbler.com') {
      assert.equal(options.method, 'POST');
      assert.equal(url.search, '');
      const params = new URLSearchParams(options.body);
      const method = params.get('method');
      if (method === 'user.gettopartists') return Response.json({ topartists: { artist: [] } });
      assert.equal(method, 'user.getrecenttracks');
      const limit = params.get('limit');
      limits.push(limit);
      if (upstreamFailure || !/^(?:[1-9]|1[0-9]|20)$/.test(limit)) {
        return new Response(null, { status: 400 });
      }
      const tracks = [track, { ...track, name: 'Second track' }];
      return Response.json({ recenttracks: { track: tracks } });
    }
    if (url.hostname === 'lastfm-last-played.biancarosa.com.br') {
      fallbackCalls += 1;
      return Response.json({ track });
    }
    assert.fail(`Unexpected provider request: ${url.hostname}`);
  });
  return { limits, fallbackCalls: () => fallbackCalls };
}

for (const [query, expected] of [
  ['', '10'],
  ['?limit=', '10'],
  ['?limit=%20', '10'],
  ['?limit=abc', '10'],
  ['?limit=Infinity', '10'],
  ['?limit=3.7', '3'],
  ['?limit=-5', '1'],
  ['?limit=25', '20'],
  ['?limit=5', '5'],
]) {
  test(`recent music sends limit ${expected} for ${query || 'missing limit'}`, async t => {
    const provider = mockRecentTracks(t);
    const request = new Request(`https://worker.local/api/music/recent${query}`);
    const res = await worker.fetch(request, env);
    assert.equal(res.status, 200);
    const result = await res.json();
    assert.deepEqual(provider.limits, [expected]);
    assert.equal(result.success, true);
    assert.equal(result.recenttracks.track.length, 2);
    assert.equal(provider.fallbackCalls(), 0);
  });
}

test('recent music keeps latest-song fallback when Last.fm fails', async t => {
  const provider = mockRecentTracks(t, { upstreamFailure: true });
  const res = await worker.fetch(new Request('https://worker.local/api/music/recent?limit=5'), env);
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.deepEqual(provider.limits, ['5']);
  assert.equal(result.source, 'latest-song');
  assert.equal(result.recenttracks.track.length, 1);
  assert.equal(provider.fallbackCalls(), 1);
});

test('observed history survives partial updates without promoting live songs to completed plays', async () => {
  const now = Date.UTC(2027, 1, 1);
  const url = 'https://worker.local/api/music/recent';
  let saved;
  const cache = {
    match: async () => saved?.clone(),
    put: async (_, value) => {
      saved = value;
    },
  };
  const played = (name, age) => ({
    name,
    artist: { '#text': 'Singer' },
    date: { uts: String(now / 1000 - age) },
  });
  const live = { name: 'Live', artist: { '#text': 'Singer' }, '@attr': { nowplaying: 'true' } };
  const get = async (tracks, at = now) =>
    (await recentHistory(url, tracks, null, at, cache)).map(t => t.name);
  assert.deepEqual(
    await get([played('B', 120), played('A', 60), played('B', 240), played('Old', 15 * 86400)]),
    ['A', 'B']
  );
  assert.deepEqual(await get([live]), ['Live', 'A', 'B']);
  assert.deepEqual(await get([played('C', 25)]), ['C', 'A', 'B']);
  assert.deepEqual(await get([]), ['C', 'A', 'B']);
  assert.deepEqual(await get([], now + 14 * 86400000), []);
});

test('a cold edge can show verified plays only within the retention period', async () => {
  const url = 'https://worker.local/api/music/recent';
  const plays = await recentHistory(url, [], null, Date.UTC(2026, 11, 17), null);
  assert.equal(plays.length, 6);
  assert.equal(new Set(plays.map(t => t.name)).size, 6);
  assert.ok(plays.every(t => t.date.uts && !t['@attr']));
  assert.deepEqual(await recentHistory(url, [], null, Date.UTC(2026, 11, 31), null), []);
});

test('artwork outages do not discard primary history', async t => {
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    if (new URL(input).hostname !== 'ws.audioscrobbler.com') throw new Error('Offline artwork');
    const method = new URLSearchParams(options.body).get('method');
    if (method === 'user.gettopartists') return Response.json({ topartists: { artist: [] } });
    if (method !== 'user.getrecenttracks') throw new Error('Offline artwork');
    return Response.json({
      recenttracks: { track: ['A', 'B'].map(name => ({ name, artist: { '#text': 'Artist' } })) },
    });
  });
  const result = await (
    await worker.fetch(new Request('https://worker.local/api/music/recent'), env)
  ).json();
  assert.deepEqual(
    result.recenttracks.track.map(t => t.name),
    ['A', 'B']
  );
});
