import test from 'node:test';
import assert from 'node:assert/strict';
import { moveByHand, pinnedIndexes, PinStore, shuffled, withPins } from '../src/arrange.js';
import { MemoryStorage } from './fake-spotify.js';

const songs = ['a', 'b', 'b', 'c'].map((key) => ({ key }));

test('pins are found in their own order, repeated songs one by one', () => {
  assert.deepEqual(pinnedIndexes(songs, ['c', 'b']), [3, 1]);
  assert.deepEqual(pinnedIndexes(songs, ['b', 'b', 'b']), [1, 2]);
});

test('pins of songs that left the playlist are ignored', () => {
  assert.deepEqual(pinnedIndexes(songs, ['gone', 'a']), [0]);
});

test('pinned songs go first and the rest keeps its order', () => {
  assert.deepEqual(withPins([3, 2, 1, 0], [1]), [1, 3, 2, 0]);
});

test('moving by hand never crosses the pinned songs', () => {
  assert.deepEqual(moveByHand([0, 1, 2, 3], 3, 1, 0), [0, 3, 1, 2]);
  assert.deepEqual(moveByHand([0, 1, 2, 3], 3, 0, 2), [0, 1, 3, 2]);
  assert.deepEqual(moveByHand([0, 1, 2, 3], 0, 3, 2), [1, 0, 2, 3]);
});

test('shuffling keeps every song exactly once', () => {
  const list = Array.from({ length: 50 }, (_, i) => i);
  assert.deepEqual(shuffled(list).sort((a, b) => a - b), list);
});

test('pins are remembered for each playlist, and bad data is ignored', () => {
  const storage = new MemoryStorage();
  const pins = new PinStore(storage, 'dj');
  pins.save('p', ['a']);
  assert.deepEqual([pins.load('p'), pins.load('q')], [['a'], []]);
  pins.save('p', []);
  assert.equal(storage.data.size, 0);
  storage.setItem('playlist-organizer:pins:dj:p', '{oops');
  assert.deepEqual(pins.load('p'), []);
});
