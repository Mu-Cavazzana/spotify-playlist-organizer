// Applies a new order to a playlist, one checked move at a time.
//
// The snapshot id Spotify returns after a move is not the one it returns when the
// playlist is read again, so it cannot reveal changes made elsewhere. This file
// compares the songs themselves instead.

import { t, tn } from './i18n.js';
import { applyMove, planMoves } from './planner.js';
import { StoppedError, wait } from './spotify.js';
import { indexesIn, sameOrder } from './undo.js';

const RECHECK_DELAYS = [500, 1500, 3000];

export class OrganizeError extends Error {
  name = 'OrganizeError';

  /**
   * `songs` is the playlist as last read, or null if it could not be read.
   * `moved` is how many moves were confirmed before the problem.
   */
  constructor(message, { songs = null, moved = 0 } = {}) {
    super(message);
    Object.assign(this, { songs, moved });
  }
}

const keysOf = (songs) => songs.map((song) => song.key);

export class Organizer {
  constructor({ spotify, undo, sleep = wait }) {
    Object.assign(this, { spotify, undo, sleep });
  }

  /**
   * Puts the playlist in the order given by `target` (indexes into `songs`).
   * `songs` is the list the person saw; if the playlist differs, nothing is moved.
   */
  async apply({ playlistId, songs, target, onProgress = () => {}, signal }) {
    const interrupted = this.undo.matching(playlistId, songs);
    const keys = keysOf(songs);
    // After an interruption, Undo must still lead back to where it all started.
    const original = interrupted && !interrupted.finished ? interrupted.original : keys;
    return this.#run({ playlistId, songs, target, original, onProgress, signal });
  }

  /** Puts the playlist back in the order it had before the last change. */
  async undoLast({ playlistId, songs, onProgress = () => {}, signal }) {
    const record = this.undo.matching(playlistId, songs);
    if (!record) {
      throw new OrganizeError(t('The playlist has changed since the last time it was organized here, so it cannot be undone. Nothing was moved.'), { songs });
    }
    const result = await this.#run({
      playlistId, songs, target: indexesIn(record.original, keysOf(songs)), original: record.original, onProgress, signal,
    });
    this.undo.clear(playlistId);
    return result;
  }

  async #run({ playlistId, songs, target, original, onProgress, signal }) {
    const startKeys = keysOf(songs);
    const fresh = await this.spotify.songs(playlistId);
    if (!sameOrder(keysOf(fresh), startKeys)) {
      throw new OrganizeError(t('The playlist changed after you opened it, so nothing was moved. Check the new preview and apply again.'), { songs: fresh });
    }

    let order = startKeys.map((_, index) => index);
    const moves = planMoves(order, target);
    const base = indexesIn(startKeys, original);
    const remember = (states, finished) => this.undo.save(playlistId, {
      original, states: states.map((state) => state.map((index) => base[index])), finished,
    });
    const previous = this.undo.load(playlistId);
    const forget = () => (previous ? this.undo.save(playlistId, previous) : this.undo.clear(playlistId));
    const matches = (list, state) => list.length === state.length
      && state.every((index, position) => startKeys[index] === list[position].key);

    let snapshotId = await this.spotify.snapshot(playlistId);
    // Reading a long playlist takes many requests. Check after every move when it
    // is short, and every few moves when it is long.
    const checkEvery = Math.max(1, Math.ceil(songs.length / 200));
    let moved = 0;

    try {
      for (const move of moves) {
        if (signal?.aborted) throw new StoppedError();
        const next = applyMove(order, move);
        this.#rememberSafely(() => remember([order, next], false), moved, songs);
        snapshotId = await this.#move(playlistId, move, snapshotId, signal);
        order = next;
        moved += 1;
        if (moved % checkEvery === 0 && moved < moves.length) await this.#confirm(playlistId, order, matches);
        onProgress({ done: moved, total: moves.length, order });
      }
      const final = await this.#confirm(playlistId, order, matches);
      if (moves.length) this.#rememberSafely(() => remember([order], true), moved, final);
      return { songs: final, moves: moves.length };
    } catch (error) {
      if (error instanceof OrganizeError && error.final) throw error;
      throw await this.#explain({ error, playlistId, startKeys, remember, forget, moved, total: moves.length });
    }
  }

  async #move(playlistId, move, snapshotId, signal) {
    try {
      return await this.spotify.move(playlistId, move, snapshotId, signal);
    } catch (error) {
      if (error.status !== 400) throw error;
      // Spotify refused the snapshot id, so nothing moved. Ask for a current one, once.
      return this.spotify.move(playlistId, move, await this.spotify.snapshot(playlistId), signal);
    }
  }

  /** Before the first move Undo must be guaranteed. Later, a failure to save must not stop the work. */
  #rememberSafely(save, moved, songs) {
    try {
      save();
    } catch {
      if (moved > 0) return;
      const error = new OrganizeError(t('This browser could not save the current order, so Undo would not work. Free some space or allow site data, then try again. Nothing was moved.'), { songs });
      error.final = true;
      throw error;
    }
  }

  /** Reads the playlist and checks it. Spotify can take a moment to show a move. */
  async #confirm(playlistId, order, matches) {
    for (let attempt = 0; ; attempt += 1) {
      const songs = await this.spotify.songs(playlistId);
      if (matches(songs, order)) return songs;
      if (attempt === RECHECK_DELAYS.length) {
        throw new OrganizeError(t('The playlist was changed somewhere else while it was being organized.'));
      }
      await this.sleep(RECHECK_DELAYS[attempt]);
    }
  }

  /** Something went wrong midway: read the real state, keep Undo useful and say what happened. */
  async #explain({ error, playlistId, startKeys, remember, forget, moved, total }) {
    const reason = error instanceof StoppedError ? t('Stopped.') : error.message;
    const progress = t('{moved} of {total} moves were confirmed.', { moved, total });
    let songs;
    try {
      songs = await this.spotify.songs(playlistId);
    } catch {
      return new OrganizeError(`${reason} ${progress} ${t('The playlist could not be read again. Check your connection and reload the playlist.')}`, { moved });
    }
    const state = indexesIn(keysOf(songs), startKeys);
    if (!state) {
      const difference = songs.length - startKeys.length;
      let detail = t('Some songs were swapped for others.');
      if (difference > 0) detail = tn(difference, 'The playlist has {n} more song than before.', 'The playlist has {n} more songs than before.');
      if (difference < 0) detail = tn(-difference, 'The playlist has {n} fewer song than before.', 'The playlist has {n} fewer songs than before.');
      return new OrganizeError(`${reason} ${progress} ${detail} ${t('This app only moves songs, so the change came from somewhere else. Check the list below and apply again if you want.')}`, { songs, moved });
    }
    const changed = state.some((index, position) => index !== position);
    // If nothing really moved, the previous Undo is still the right one.
    this.#rememberSafely(changed ? () => remember([state], false) : forget, 1, songs);
    const undo = changed ? t('Apply again to finish, or use Undo to go back.') : t('Apply again when you are ready.');
    return new OrganizeError(`${reason} ${progress} ${t('No song is missing.')} ${undo}`, { songs, moved });
  }
}
