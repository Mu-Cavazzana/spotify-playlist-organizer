import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeSpotify, MemoryStorage, song } from './fake-spotify.js';
import { Organizer } from '../src/organizer.js';
import { sortedIndexes } from '../src/sort.js';
import { Spotify } from '../src/spotify.js';
import { UndoStore } from '../src/undo.js';

const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86400000).toISOString();
const oldestFirst = (n) => Array.from({ length: n }, (_, i) => song(i, day(i)));

function setup(items) {
  const server = new FakeSpotify(items);
  const sleeps = [];
  const sleep = async (ms) => { sleeps.push(ms); };
  const auth = { token: async () => 'token' };
  const spotify = new Spotify({ auth, fetch: server.fetch, sleep });
  const undo = new UndoStore(new MemoryStorage(), 'dj');
  const organizer = new Organizer({ spotify, undo, sleep });
  const apply = async (sort = 'newest', extra = {}) => {
    const songs = await spotify.songs('p');
    return organizer.apply({ playlistId: 'p', songs, target: sortedIndexes(songs, sort), ...extra });
  };
  const undoLast = async () => organizer.undoLast({ playlistId: 'p', songs: await spotify.songs('p') });
  return { server, spotify, organizer, undo, sleeps, apply, undoLast };
}

const uris = (items) => items.map((entry) => entry.item?.uri ?? null);
const puts = (server) => server.requests.filter((request) => request.method === 'PUT');

test('newest first is applied, checked and undone', async () => {
  const items = oldestFirst(120);
  const { server, apply, undoLast } = setup(items);
  const progress = [];
  const result = await apply('newest', { onProgress: ({ done, total }) => progress.push([done, total]) });
  assert.equal(result.moves, 61);
  assert.deepEqual(progress.at(-1), [61, 61]);
  assert.deepEqual(server.items, [...items].reverse());
  await undoLast();
  assert.deepEqual(server.items, items);
});

test('repeated, unavailable and local songs all survive', async () => {
  const local = { ...song('x', day(4)), is_local: true, item: { uri: 'spotify:local:a:b:c:1', name: 'Local', artists: [] } };
  const items = [song('a', day(0)), song('a', day(0)), song('a', day(2)), song('gone', day(3), { item: null }), local, song('n', null, { added_by: null })];
  const { server, apply, undoLast } = setup(items);
  await apply();
  assert.deepEqual(server.items, [local, items[3], items[2], items[0], items[1], items[5]]);
  await undoLast();
  assert.deepEqual(uris(server.items), uris(items));
});

test('playlists longer than one page work', async () => {
  const items = [...oldestFirst(450)].reverse();
  const { server, apply } = setup([...items.slice(5), ...items.slice(0, 5)]);
  assert.equal((await apply()).moves, 1);
  assert.deepEqual(server.items, items);
});

test('a playlist already in order is left alone', async () => {
  const { server, apply, undo } = setup([...oldestFirst(5)].reverse());
  assert.equal((await apply()).moves, 0);
  assert.equal(puts(server).length, 0);
  assert.equal(undo.load('p'), null);
});

test('nothing moves if the playlist changed after it was opened', async () => {
  const { server, spotify, organizer } = setup(oldestFirst(5));
  const songs = await spotify.songs('p');
  server.items = [...server.items, song('new', day(9))];
  await assert.rejects(
    organizer.apply({ playlistId: 'p', songs, target: sortedIndexes(songs, 'newest') }),
    (error) => /nothing was moved/.test(error.message) && error.songs.length === 6,
  );
  assert.equal(puts(server).length, 0);
});

test('a song added elsewhere during the process stops it', async () => {
  const { server, apply, undo, spotify } = setup(oldestFirst(20));
  server.intercept = ({ method }) => {
    if (method === 'PUT' && server.moves === 3) server.items = [...server.items, song('new', day(99))];
  };
  await assert.rejects(apply(), (error) => /changed somewhere else/.test(error.message)
    && /1 more song than before/.test(error.message) && error.songs.length === 21);
  assert.equal(puts(server).length, 4);
  assert.equal(undo.matching('p', await spotify.songs('p')), null);
});

test('an error midway stops, reports and can be undone or continued', async () => {
  for (const next of ['undo', 'continue']) {
    const items = oldestFirst(20);
    const { server, apply, undoLast } = setup(items);
    server.intercept = ({ method }) => (method === 'PUT' && server.moves === 4 ? new Response('{}', { status: 502 }) : undefined);
    await assert.rejects(apply(), (error) => error.moved === 4 && /4 of 11 moves/.test(error.message) && /No song is missing/.test(error.message));
    server.intercept = () => undefined;
    if (next === 'continue') {
      await apply();
      assert.deepEqual(server.items, [...items].reverse());
    }
    await undoLast();
    assert.deepEqual(server.items, items);
  }
});

test('a lost answer after a move that did happen is handled', async () => {
  const items = oldestFirst(10);
  const { server } = setup(items);
  let lost = false;
  const { fetch } = server;
  const flaky = async (url, options) => {
    const response = await fetch(url, options);
    if (options.method === 'PUT' && !lost) { lost = true; throw new TypeError('network'); }
    return response;
  };
  const spotify = new Spotify({ auth: { token: async () => 't' }, fetch: flaky });
  const songs = await spotify.songs('p');
  const undo = new UndoStore(new MemoryStorage(), 'dj');
  const organizer = new Organizer({ spotify, undo });
  await assert.rejects(organizer.apply({ playlistId: 'p', songs, target: sortedIndexes(songs, 'newest') }), /Could not reach Spotify.*use Undo to go back/);
  assert.equal(server.moves, 1);
  await organizer.undoLast({ playlistId: 'p', songs: await spotify.songs('p') });
  assert.deepEqual(server.items, items);
});

test('429 waits for Retry-After and continues', async () => {
  const items = oldestFirst(6);
  const { server, apply, sleeps } = setup(items);
  let refusals = 2;
  server.intercept = ({ method }) => {
    if (method !== 'PUT' || refusals === 0) return undefined;
    refusals -= 1;
    return new Response('{}', { status: 429, headers: refusals ? { 'Retry-After': '7' } : {} });
  };
  await apply();
  assert.deepEqual(sleeps, [7000, 5000]);
  assert.deepEqual(server.items, [...items].reverse());
});

test('a delayed read is not mistaken for a change', async () => {
  const items = oldestFirst(8);
  const { server, apply, sleeps } = setup(items);
  server.intercept = ({ method }) => { if (method === 'PUT') server.staleReads = 2; };
  await apply();
  assert.ok(sleeps.length > 0);
  assert.deepEqual(server.items, [...items].reverse());
});

test('a refused snapshot id is replaced by a current one', async () => {
  const items = oldestFirst(6);
  const { server, apply } = setup(items);
  server.intercept = ({ method, body }) => (method === 'PUT' && body.snapshot_id.startsWith('moved')
    ? new Response('{}', { status: 400 }) : undefined);
  await apply();
  assert.deepEqual(server.items, [...items].reverse());
});

test('Stop ends after the current move, even while waiting for Spotify', async () => {
  const items = oldestFirst(20);
  const { server, apply, undoLast } = setup(items);
  const controller = new AbortController();
  server.intercept = ({ method }) => {
    if (method !== 'PUT' || server.moves < 2 || controller.signal.aborted) return undefined;
    controller.abort();
    return new Response('{}', { status: 429, headers: { 'Retry-After': '3600' } });
  };
  await assert.rejects(apply('newest', { signal: controller.signal }), /Stopped\. 2 of 11 moves/);
  await undoLast();
  assert.deepEqual(server.items, items);
});

test('a failure before the first move keeps the previous Undo', async () => {
  const items = oldestFirst(8);
  const { server, apply, undoLast } = setup(items);
  await apply('newest');
  server.intercept = ({ method }) => (method === 'PUT' ? new Response('{}', { status: 403 }) : undefined);
  await assert.rejects(apply('oldest'), /0 of \d+ moves were confirmed.*Apply again when you are ready/);
  server.intercept = () => undefined;
  await undoLast();
  assert.deepEqual(server.items, items);
});

test('Undo is refused after a change made somewhere else', async () => {
  const { server, apply, undoLast } = setup(oldestFirst(6));
  await apply();
  server.items = [...server.items].reverse().slice(1);
  const before = puts(server).length;
  await assert.rejects(undoLast(), /cannot be undone/);
  assert.equal(puts(server).length, before);
});

test('nothing moves if Undo cannot be saved', async () => {
  const { server, apply, undo } = setup(oldestFirst(6));
  undo.storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(apply(), /Nothing was moved/);
  assert.equal(puts(server).length, 0);
});

test('requests only move songs, never send uris', async () => {
  const { server, apply } = setup(oldestFirst(30));
  await apply();
  for (const { body } of puts(server)) {
    assert.deepEqual(Object.keys(body), ['range_start', 'range_length', 'insert_before', 'snapshot_id']);
  }
  assert.ok(server.requests.every(({ method }) => method === 'GET' || method === 'PUT'));
});

test('an incomplete list is refused', async () => {
  const { server, spotify } = setup(oldestFirst(5));
  server.intercept = () => new Response(JSON.stringify({ total: 5, items: oldestFirst(4) }));
  await assert.rejects(spotify.songs('p'), /incomplete/);
});

test('only my playlists are listed', async () => {
  const { server, spotify } = setup([]);
  const mine = (i) => ({ id: `m${i}`, name: `Mine ${i}`, owner: { id: 'dj' }, images: null, items: { total: i } });
  server.playlists = [...Array.from({ length: 60 }, (_, i) => mine(i)), { id: 'o', name: 'Other', owner: { id: 'x' } }, null];
  const list = await spotify.myPlaylists('dj');
  assert.equal(list.length, 60);
  assert.deepEqual([list[59].name, list[59].count, list[59].cover], ['Mine 59', 59, null]);
});
