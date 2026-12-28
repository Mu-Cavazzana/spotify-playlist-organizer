import test from 'node:test';
import assert from 'node:assert/strict';
import { fileName, separatorFor, toCsv } from '../src/csv.js';
import { findDuplicates } from '../src/duplicates.js';
import { toSong } from '../src/spotify.js';

const song = (title, artist, uri, extra = {}) => ({
  title, artist, uri, album: '', released: null, duration: null, addedAt: null, ...extra,
});

test('repeated songs are grouped by track, or by title and artist', () => {
  const groups = findDuplicates([
    song('One', 'A', 'u1'), song('Two', 'A', 'u2'), song('One', 'A', 'u1'), song('TWO', 'a', 'u3'), song('One', 'B', 'u4'), song('', '', null), song('', '', null),
  ]);
  assert.deepEqual(groups, [{ places: [0, 2], exact: true }, { places: [1, 3], exact: false }]);
});

test('the CSV protects commas, quotes and formulas', () => {
  const lines = toCsv([song('Hi, "you"', '=SUM(A1)', 'u', { duration: 185_000, released: '2026-05' })]).split('\r\n');
  assert.ok(lines[0].startsWith('\ufeffPosition,Title,'));
  assert.equal(lines[1], '1,"Hi, ""you""",\'=SUM(A1),,2026-05,3:05,,u');
});

test('Brazilian spreadsheets get semicolons', () => {
  assert.equal(separatorFor('pt-BR'), ';');
  assert.equal(separatorFor('en'), ',');
});

test('file names are safe', () => {
  assert.equal(fileName('AC/DC: "best"?'), 'AC DC best.csv');
  assert.equal(fileName('???'), 'playlist.csv');
});

test('tracks, episodes and unavailable songs are read', () => {
  const track = toSong({ item: { uri: 'u', name: 'N', duration_ms: 1000, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'Al', release_date: '2020' } } });
  assert.deepEqual([track.artist, track.album, track.released, track.duration], ['A, B', 'Al', '2020', 1000]);
  const episode = toSong({ item: { uri: 'e', name: 'E', release_date: '2021-02-03', show: { name: 'Show' } } });
  assert.deepEqual([episode.artist, episode.album, episode.released], ['Show', 'Show', '2021-02-03']);
  const gone = toSong({ item: null });
  assert.deepEqual([gone.uri, gone.title, gone.released, gone.unavailable], [null, '', null, true]);
});
