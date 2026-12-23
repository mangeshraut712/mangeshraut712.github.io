import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { streetStops, walkLimit } from '../../tools/cities/streets.js';

for (const [city, street] of [
  ['pune', 'Bajirao Road'],
  ['philly', 'Chestnut Street'],
]) {
  test(city + ' street destinations leave room to walk', () => {
    const { roads } = JSON.parse(
      readFileSync(new URL('../../src/assets/data/' + city + '.json', import.meta.url), 'utf8')
    );
    const stops = streetStops(roads);
    assert.ok(stops.has(street));
    for (const [name, { x, z }] of stops) {
      assert.ok(Math.max(Math.abs(x), Math.abs(z)) + 4 <= walkLimit, name);
    }
  });
}

test('clip crossings and omit streets outside the district', () => {
  const stops = streetStops([
    [
      [
        [-900, 0],
        [900, 0],
      ],
      1,
      'crossing',
    ],
    [
      [
        [700, 0],
        [700, 100],
      ],
      1,
      'outside',
    ],
  ]);
  assert.equal(stops.size, 1);
  assert.equal(stops.get('crossing').x, 0);
});
