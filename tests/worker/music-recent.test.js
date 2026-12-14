import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../workers/assistme-chat/src/index.js';

const env = { LASTFM_API_KEY: 'test-only-key', LASTFM_USERNAME: 'test-listener' };

function mockRecentTracks(t, { upstreamFailure = false } = {}) {
  const limits = [];
  let fallbackCalls = 0;
  const track = {
    name: 'Local test track',
    artist: { '#text': 'Local test artist' },
    resolved_artwork: 'https://example.test/cover.png',
  };
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    if (url.hostname === 'ws.audioscrobbler.com') {
      const method = url.searchParams.get('method');
      if (method === 'user.gettopartists') return Response.json({ topartists: { artist: [] } });
      assert.equal(method, 'user.getrecenttracks');
      const limit = url.searchParams.get('limit');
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
