// A cold edge can have no cached history during a Last.fm API outage.
// Distinct plays verified on https://www.last.fm/user/mbr63, 16 Dec 2026 (UTC).
// Use these only until they expire, never as live playback or listening statistics.
const lastfmCover = hash => 'https://lastfm-img.freetls.fastly.net/i/u/300x300/' + hash + '.jpg';
const observed = [
  // Last.fm returns the generic disc. Apple Music lists the same track on
  // Emraan Hashmi Sad Love Hits, album 6776613782, track 6776613802.
  [
    '10:55:50',
    'Woh Lamhe Woh Baatein',
    'Roop Kumar Rathod',
    'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f6/74/95/f67495b9-93c8-2cd7-4f89-5bf8f4ed8253/196874496732.jpg/600x600bb.jpg',
  ],
  ['10:50', 'Teri Deewani', 'Kailash Kher', lastfmCover('a044eba82e974d23af1ddf7493b9a21a')],
  [
    '10:37',
    'To Chalun - From "Border"',
    'Roop Kumar Rathod',
    lastfmCover('598faeef251f825a25580593dab204f5'),
  ],
  [
    '08:45',
    'Ganaraya - From "Eetha"',
    'Ajay-Atul',
    lastfmCover('a6738c65353184acc3da93778030a508'),
  ],
  [
    '08:41',
    'Joganiya - From "Eetha"',
    'Ajay-Atul',
    lastfmCover('a6738c65353184acc3da93778030a508'),
  ],
  [
    '08:35',
    'Sindoor Se - From "Eetha"',
    'Ajay-Atul',
    lastfmCover('a6738c65353184acc3da93778030a508'),
  ],
].map(([time, name, artist, cover]) => ({
  name,
  artist: { '#text': artist },
  date: { uts: String(Date.parse('2026-12-16T' + time + 'Z') / 1000) },
  resolved_artwork: cover,
}));

const retention = 14 * 86400;
function identity(track) {
  return JSON.stringify([
    track.artist?.['#text'] || track.artist?.name || track.artist,
    track.name,
  ]).toLowerCase();
}

// Store only timestamped scrobbles. An in-progress play can be skipped before
// Last.fm records it and must never be promoted into completed history.
export async function recentHistory(
  url,
  tracks,
  ctx,
  now = Date.now(),
  cache = globalThis.caches?.default
) {
  const key = new URL('/api/music/recent/history/mbr63', url).href;
  let previous = [];
  try {
    const stored = await cache?.match(key);
    if (stored) previous = await stored.json();
  } catch {
    // A cache miss or a disabled cache must not suppress the live track.
  }
  const nowPlaying = tracks.find(t => t?.['@attr']?.nowplaying === 'true');
  const known = [...tracks, ...previous, ...observed]
    .filter(t => {
      const age = now / 1000 - Number(t.date?.uts);
      return t.name && t.artist && t['@attr']?.nowplaying !== 'true' && age >= 0 && age < retention;
    })
    .sort((a, b) => Number(b.date.uts) - Number(a.date.uts));
  const unique = new Map();
  for (const track of known) {
    const id = identity(track);
    if (!unique.has(id)) unique.set(id, { ...track });
    else if (track.resolved_artwork) unique.get(id).resolved_artwork ||= track.resolved_artwork;
  }
  const history = [...unique.values()].slice(0, 20);
  if (cache && history.length && JSON.stringify(previous) !== JSON.stringify(history)) {
    const write = cache
      .put(
        key,
        Response.json(history, { headers: { 'Cache-Control': 'public, max-age=' + retention } })
      )
      .catch(() => {});
    if (ctx?.waitUntil) ctx.waitUntil(write);
    else await write;
  }
  if (nowPlaying) return [nowPlaying, ...history.filter(t => identity(t) !== identity(nowPlaying))];
  return history.length ? history : tracks;
}
