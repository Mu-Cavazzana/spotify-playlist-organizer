import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPlaylists } from '../src/search.js';

const playlists = ['Verão 2026', 'Warehouse Sessions', 'Sunset Warmup', 'verao antigo'].map((name) => ({ name }));
const find = (query) => searchPlaylists(playlists, query).map(({ name }) => name);

test('an empty search lists everything', () => {
  assert.equal(find('').length, 4);
  assert.equal(find('   ').length, 4);
});

test('case and accents do not matter', () => {
  assert.deepEqual(find('VERAO'), ['Verão 2026', 'verao antigo']);
  assert.deepEqual(find('verão'), ['Verão 2026', 'verao antigo']);
});

test('words can be partial and in any order', () => {
  assert.deepEqual(find('sess ware'), ['Warehouse Sessions']);
  assert.deepEqual(find('war'), ['Warehouse Sessions', 'Sunset Warmup']);
  assert.deepEqual(find('nothing'), []);
});
