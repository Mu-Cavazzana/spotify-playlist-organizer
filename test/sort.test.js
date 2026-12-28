import test from 'node:test';
import assert from 'node:assert/strict';
import { sortedIndexes } from '../src/sort.js';

const at = (addedAt, title = 't', artist = 'a') => ({ addedAt, title, artist });

test('newest first keeps the current order of songs with the same date', () => {
  const songs = [at('2026-01-01T00:00:00Z'), at('2026-02-01T00:00:00Z'), at('2026-02-01T00:00:00Z'), at('2026-03-01T00:00:00Z')];
  assert.deepEqual(sortedIndexes(songs, 'newest'), [3, 1, 2, 0]);
  assert.deepEqual(sortedIndexes(songs, 'oldest'), [0, 1, 2, 3]);
});

test('seconds matter: songs added on the same day are still told apart', () => {
  assert.deepEqual(sortedIndexes([at('2026-01-01T10:00:00Z'), at('2026-01-01T10:00:01Z')], 'newest'), [1, 0]);
});

test('songs without a date count as the oldest', () => {
  const songs = [at(null), at('2026-01-01T00:00:00Z'), at(null)];
  assert.deepEqual(sortedIndexes(songs, 'newest'), [1, 0, 2]);
  assert.deepEqual(sortedIndexes(songs, 'oldest'), [0, 2, 1]);
});

test('names ignore case and accents, and missing names go last', () => {
  const songs = [at(null, ''), at(null, 'zebra'), at(null, 'Água'), at(null, 'azul'), at(null, 'Beta')];
  assert.deepEqual(sortedIndexes(songs, 'title'), [2, 3, 4, 1, 0]);
});

test('songs by the same artist keep their current order', () => {
  const songs = [at(null, 'x', 'B'), at(null, 'z', 'a'), at(null, 'y', 'A'), at(null, 'w', '')];
  assert.deepEqual(sortedIndexes(songs, 'artist'), [1, 2, 0, 3]);
});

test('release date, duration and album leave songs without the detail at the end', () => {
  const songs = [
    { released: null, duration: null, album: '' },
    { released: '2020', duration: 200, album: 'B' },
    { released: '2024-05-01', duration: 100, album: 'a' },
    { released: '2024-04', duration: 300, album: 'C' },
  ];
  assert.deepEqual(sortedIndexes(songs, 'release'), [2, 3, 1, 0]);
  assert.deepEqual(sortedIndexes(songs, 'shortest'), [2, 1, 3, 0]);
  assert.deepEqual(sortedIndexes(songs, 'album'), [2, 1, 3, 0]);
});
