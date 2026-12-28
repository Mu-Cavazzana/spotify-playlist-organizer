// Several playlists at once: one order, one preview line for each, one Apply.

import { pinnedIndexes, withPins } from './arrange.js';
import { cover, Dock, el, messageOf, pauseText, sortChoices } from './dom.js';
import { number, t, tn } from './i18n.js';
import { planMoves } from './planner.js';
import { SORTS, sortedIndexes } from './sort.js';

export class BatchView {
  sort = 'newest';

  constructor(app, playlists) {
    this.app = app;
    this.controller = new AbortController();
    this.status = el('p', { className: 'status', role: 'status' });
    this.choices = sortChoices(SORTS, this.sort, (id) => {
      this.sort = id;
      this.status.textContent = '';
      this.plan();
    });
    this.dock = new Dock({ image: null, onApply: () => this.apply(), onUndo: () => this.undo(), onStop: () => this.stop() });
    this.items = playlists.map((playlist) => {
      const state = el('span', { className: 'note' }, t('Waiting'));
      const row = el('li', {}, cover(playlist), el('span', {}, el('strong', {}, playlist.name), state));
      return { playlist, state, row, songs: null, target: null, moves: 0 };
    });
    this.nodes = [el('div', { className: 'body batch' },
      el('a', { className: 'back', href: '#' }, t('Back to playlists')),
      el('h1', {}, t('Several playlists')),
      this.choices,
      this.status,
      el('ul', { className: 'playlists' }, ...this.items.map(({ row }) => row)))];
  }

  /** Reads the playlists one by one. Leaving the page stops it. */
  async load(isCurrent) {
    this.refresh();
    for (const item of this.items) {
      item.state.textContent = t('Reading');
      try {
        item.songs = await this.app.spotify.songs(item.playlist.id);
      } catch (error) {
        item.state.textContent = messageOf(error);
      }
      if (!isCurrent()) return;
      this.plan();
    }
    this.loaded = true;
    this.refresh();
  }

  plan() {
    for (const item of this.items) {
      if (item.songs) {
        const pinned = pinnedIndexes(item.songs, this.app.pins.load(item.playlist.id));
        item.target = withPins(sortedIndexes(item.songs, this.sort), pinned);
        item.moves = planMoves(item.songs.map((_, index) => index), item.target).length;
        const pins = pinned.length ? ` ${tn(pinned.length, '{n} pinned song stays on top.', '{n} pinned songs stay on top.')}` : '';
        item.state.textContent = (item.moves
          ? `${tn(item.moves, '{n} move to make', '{n} moves to make')}.`
          : `${t('Already in this order')}.`) + pins;
      }
    }
    this.refresh();
  }

  refresh() {
    const { busy, undo } = this.app;
    const moves = this.items.reduce((sum, item) => sum + item.moves, 0);
    this.choices.disabled = busy;
    if (!busy) {
      if (!this.loaded) this.dock.say(t('Reading your playlists'), t('Nothing changes yet'));
      else if (moves) this.dock.say(tn(moves, '{n} move to make', '{n} moves to make'), `${t(SORTS[this.sort].label)}. ${t('No song is added or removed.')}`);
      else this.dock.say(t('Already in this order'), t('Nothing to change'));
    }
    this.dock.update({
      busy,
      canApply: this.loaded && moves > 0,
      canUndo: this.loaded && this.items.some((item) => item.songs && undo.matching(item.playlist.id, item.songs)),
    });
  }

  stop() {
    this.controller.abort();
    this.dock.stopButton.disabled = true;
    this.dock.say(t('Stopping'), t('The current move will finish first'));
  }

  apply() {
    return this.run(
      (item) => item.moves > 0,
      (item, options) => this.app.organizer.apply({ ...options, target: item.target }),
      (n) => tn(n, 'Applied to {n} playlist and checked with Spotify. No song is missing.', 'Applied to {n} playlists and checked with Spotify. No song is missing.'),
    );
  }

  undo() {
    return this.run(
      (item) => item.songs && this.app.undo.matching(item.playlist.id, item.songs),
      (item, options) => this.app.organizer.undoLast(options),
      (n) => tn(n, 'Undone in {n} playlist. No song is missing.', 'Undone in {n} playlists. No song is missing.'),
    );
  }

  async run(applies, task, success) {
    const { app } = this;
    if (app.busy) return;
    this.controller = new AbortController();
    const { signal } = this.controller;
    const items = this.items.filter(applies);
    app.setBusy(true);
    this.status.className = 'status';
    this.status.textContent = '';
    this.refresh();
    app.spotify.onWait = (seconds) => { this.status.textContent = pauseText(seconds, tn); };

    const results = new Map();
    let failed = 0;
    for (const [place, item] of items.entries()) {
      this.dock.say(t('Playlist {done} of {total}', { done: number(place + 1), total: number(items.length) }), t('Keep this page open'));
      item.row.classList.add('working');
      const onProgress = ({ done, total }) => {
        this.dock.advance(place + done / total, items.length);
        item.state.textContent = t('Move {done} of {total}', { done: number(done), total: number(total) });
      };
      let goOn = true;
      try {
        ({ songs: item.songs } = await task(item, { playlistId: item.playlist.id, songs: item.songs, onProgress, signal }));
        results.set(item, t('Done and checked.'));
      } catch (error) {
        failed += 1;
        results.set(item, messageOf(error));
        item.songs = error.songs ?? item.songs;
        // Without a fresh reading Spotify is out of reach, so the next ones would fail too.
        goOn = Boolean(error.songs);
      }
      item.row.classList.remove('working');
      item.state.textContent = results.get(item);
      if (signal.aborted || !goOn) break;
    }

    app.setBusy(false);
    app.spotify.onWait = () => {};
    if (this.sort === 'shuffle') for (const item of this.items) item.moves = 0; // do not offer a new shuffle on its own
    else this.plan();
    for (const [item, text] of results) item.state.textContent = text;
    const done = results.size - failed;
    this.status.className = `status ${failed || done < items.length ? 'error' : 'done'}`;
    this.status.textContent = failed || done < items.length
      ? t('{done} of {total} playlists were finished. See the note on each one below.', { done: number(done), total: number(items.length) })
      : success(done);
    this.refresh();
    this.status.scrollIntoView({ block: 'nearest' });
  }
}
