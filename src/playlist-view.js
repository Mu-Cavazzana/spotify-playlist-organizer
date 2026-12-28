// One open playlist: preview, changes by hand, tools, Apply and Undo.

import { ageColors, drawStrip } from './ages.js';
import { moveByHand, pinnedIndexes, withPins } from './arrange.js';
import { fileName, separatorFor, toCsv } from './csv.js';
import { cover, Dock, el, formatDate, icon, messageOf, openDialog, pauseText, sortChoices } from './dom.js';
import { startDrag } from './drag.js';
import { findDuplicates } from './duplicates.js';
import { language, number, t, tn } from './i18n.js';
import { planMoves } from './planner.js';
import { SORTS, sortedIndexes } from './sort.js';
import { coverTint } from './tint.js';
import { indexesIn } from './undo.js';

const KEYS = { ArrowUp: -1, ArrowDown: 1, Home: -Infinity, End: Infinity };

export class PlaylistView {
  sort = 'newest';

  showing = 'after';

  /** The order to apply when it does not come from a sort: shuffled or changed by hand. */
  custom = null;

  edited = false;

  /** `app` gives access to Spotify, the stores and the busy state of the page. */
  constructor(app, playlist, songs) {
    this.app = app;
    this.playlist = playlist;
    this.pins = app.pins.load(playlist.id);

    this.status = el('p', { className: 'status', role: 'status' });
    this.live = el('p', { className: 'hidden-text', 'aria-live': 'assertive' });
    this.nowStrip = el('canvas', { role: 'img', 'aria-label': t('Current order, colored by date added') });
    this.afterStrip = el('canvas', { role: 'img', 'aria-label': t('New order, colored by date added') });
    this.list = el('ol', { className: 'songs' });
    this.subtitle = el('span');
    this.choices = sortChoices(SORTS, this.sort, (id) => this.pick(id));
    this.resetButton = el('button', { className: 'plain', onclick: () => this.pick(this.sort) }, t('Discard my changes'));
    this.dock = new Dock({
      image: cover(playlist),
      onApply: () => this.apply(),
      onUndo: () => this.undo(),
      onStop: () => this.stop(),
    });

    const tab = (id, label) => el('button', {
      'aria-pressed': String(id === this.showing),
      onclick: ({ currentTarget }) => {
        this.showing = id;
        for (const button of currentTarget.parentElement.children) button.setAttribute('aria-pressed', String(button === currentTarget));
        this.fillList();
      },
    }, label);

    this.heading = el('header', { className: 'heading' },
      el('a', { className: 'back', href: '#' }, t('Back to playlists')),
      el('div', {}, cover(playlist), el('div', {},
        el('h1', {}, playlist.name),
        el('p', {}, this.subtitle, ' ', el('a', { href: playlist.url, target: '_blank', rel: 'noopener' }, t('Open in Spotify'))))));
    this.nodes = [this.heading, el('div', { className: 'body' },
      this.choices,
      this.status,
      el('div', { className: 'strips' },
        el('span', {}, t('Now')), this.nowStrip,
        el('span', {}, t('After')), this.afterStrip,
        el('p', { className: 'note' }, t('Each stripe is a song, from the top of the playlist. Brighter means added more recently.'))),
      el('div', { className: 'list-head' },
        el('div', { className: 'tabs', role: 'group', 'aria-label': t('Song list') }, tab('after', t('After')), tab('now', t('Now'))),
        this.resetButton,
        el('div', { className: 'tools' },
          el('button', { className: 'plain', onclick: () => this.showDuplicates() }, t('Find repeated songs')),
          el('button', { className: 'plain', onclick: () => this.download() }, t('Download list')))),
      this.live,
      this.list)];
    coverTint(playlist.cover).then((color) => { if (color) this.heading.style.setProperty('--tint', color); });
    this.load(songs);
  }

  /** True when songs were moved by hand and that order was not applied. */
  get unsaved() {
    return this.edited && this.moves > 0;
  }

  say(text, kind = '') {
    this.status.className = `status ${kind}`;
    this.status.textContent = text;
  }

  // ---------- The order shown in the preview ----------

  load(songs) {
    // Keep a shuffled or hand-made order while the songs are still the same ones.
    const wanted = this.custom?.map((index) => this.songs[index].key);
    this.custom = wanted ? indexesIn(wanted, songs.map((song) => song.key)) : null;
    this.edited &&= this.custom !== null;
    this.songs = songs;
    this.colors = ageColors(songs);
    this.subtitle.textContent = `${tn(songs.length, '{n} song', '{n} songs')}.`;
    if (!this.custom && this.sort === 'shuffle') this.shuffle();
    this.preview();
  }

  pick(id) {
    this.sort = id;
    this.custom = null;
    this.edited = false;
    this.say('');
    if (id === 'shuffle') this.shuffle();
    this.preview();
  }

  shuffle() {
    this.custom = withPins(sortedIndexes(this.songs, 'shuffle'), pinnedIndexes(this.songs, this.pins));
  }

  preview() {
    const pinned = pinnedIndexes(this.songs, this.pins);
    this.pinned = pinned.length;
    this.target = withPins(this.custom ?? sortedIndexes(this.songs, this.sort), pinned);
    this.moves = planMoves(this.songs.map((_, index) => index), this.target).length;
    this.fillList();
    if (this.moves === 0) {
      this.dock.say(t('Already in this order'), t('Nothing to change'));
    } else {
      const order = this.edited ? t('Your own order') : t(SORTS[this.sort].label);
      this.dock.say(t('Not on Spotify yet'), `${order}. ${tn(this.moves, '{n} move to make', '{n} moves to make')}.`);
    }
    this.refresh();
  }

  togglePin(index) {
    const place = this.target.indexOf(index);
    const keys = this.target.slice(0, this.pinned).map((pinned) => this.songs[pinned].key);
    if (place < this.pinned) keys.splice(place, 1);
    else keys.push(this.songs[index].key);
    if (this.custom) this.custom = [...this.target];
    this.savePins(keys);
    this.preview();
  }

  savePins(keys) {
    this.pins = keys;
    try {
      this.app.pins.save(this.playlist.id, keys);
    } catch {
      this.say(t('This browser could not save your pinned songs. They stay pinned until you close the page.'), 'error');
    }
  }

  moveSong(from, to) {
    this.target = moveByHand(this.target, from, to, this.pinned);
    if (from < this.pinned) this.savePins(this.target.slice(0, this.pinned).map((index) => this.songs[index].key));
    else [this.custom, this.edited] = [[...this.target], true];
    this.say('');
    this.preview();
  }

  // ---------- The list ----------

  songRow(index, place) {
    const song = this.songs[index];
    const after = this.showing === 'after';
    const title = song.title || (song.unavailable ? t('Unavailable song') : t('Untitled'));
    const detail = [song.artist, song.isLocal ? t('local file') : ''].filter(Boolean).join(', ');
    const age = el('span', { className: 'age' });
    age.style.background = this.colors[index];
    const moved = after ? index - place : 0;
    let change = '';
    if (moved > 0) change = t('up {n}', { n: number(moved) });
    if (moved < 0) change = t('down {n}', { n: number(-moved) });

    const row = el('li', {}, age, el('span', { className: 'place' }, String(place + 1)),
      el('span', { className: 'name' }, el('b', { title }, title), el('span', {}, detail || '\u00a0')),
      el('span', { className: 'change' }, change),
      el('span', { className: 'date' }, song.addedAt ? formatDate(song.addedAt) : t('No date')));
    if (after) {
      const isPinned = place < this.pinned;
      row.dataset.group = isPinned ? 'pinned' : 'rest';
      row.append(
        el('button', {
          className: 'pin', disabled: this.app.busy, 'aria-pressed': String(isPinned), 'aria-label': t('Pin {title} to the top', { title }), title: isPinned ? t('Unpin') : t('Pin to the top'), onclick: () => this.togglePin(index),
        }, icon('pin')),
        el('button', {
          className: 'grip',
          disabled: this.app.busy,
          'aria-label': t('Move {title}. Use the arrow keys.', { title }),
          title: t('Drag to move'),
          onpointerdown: (event) => this.drag(event, row),
          onkeydown: (event) => this.moveWithKeys(event, place, title),
        }, icon('grip')),
      );
    }
    return row;
  }

  fillList() {
    const order = this.showing === 'after' ? this.target : this.songs.map((_, index) => index);
    this.list.classList.toggle('editable', this.showing === 'after');
    this.list.replaceChildren(...order.map((index, place) => this.songRow(index, place)));
  }

  drag(event, row) {
    if (event.button !== 0 || this.app.busy) return;
    const stage = this.list.closest('.stage');
    const ownScroll = getComputedStyle(stage).overflowY === 'auto';
    startDrag(event, {
      row,
      list: this.list,
      scroller: ownScroll ? stage : document.scrollingElement,
      onDrop: (from, to) => this.moveSong(from, to),
      onCancel: () => this.fillList(),
    });
  }

  moveWithKeys(event, place, title) {
    const step = KEYS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const [low, high] = place < this.pinned ? [0, this.pinned - 1] : [this.pinned, this.songs.length - 1];
    const to = Math.min(high, Math.max(low, place + step));
    if (to === place) return;
    this.moveSong(place, to);
    this.list.children[to].querySelector('.grip').focus();
    this.live.textContent = t('{title}, position {n}', { title, n: number(to + 1) });
  }

  // ---------- Tools ----------

  showDuplicates() {
    const groups = findDuplicates(this.songs);
    const list = el('ul', { className: 'repeated' }, ...groups.map(({ places, exact }) => {
      const song = this.songs[places[0]];
      const positions = new Intl.ListFormat(language === 'pt' ? 'pt-BR' : 'en').format(places.map((place) => number(place + 1)));
      return el('li', {}, el('b', {}, song.title), el('span', { className: 'note' }, song.artist),
        el('span', {}, t('Positions {positions}', { positions }), exact ? '' : ` (${t('different releases')})`));
    }));
    openDialog(t('Repeated songs'),
      el('p', { className: 'note' }, groups.length
        ? t('These are the positions in the current order. Nothing is removed: to do that, use Spotify.')
        : t('No song appears more than once in this playlist.')),
      list);
  }

  download() {
    const locale = language === 'pt' ? 'pt-BR' : navigator.language;
    const url = URL.createObjectURL(new Blob([toCsv(this.songs, separatorFor(locale))], { type: 'text/csv' }));
    el('a', { href: url, download: fileName(this.playlist.name) }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  // ---------- Apply and Undo ----------

  /** Redraws the strips and updates which controls can be used. */
  refresh() {
    const { busy, undo } = this.app;
    drawStrip(this.nowStrip, this.colors);
    drawStrip(this.afterStrip, this.target.map((index) => this.colors[index]));
    this.choices.disabled = busy;
    this.resetButton.hidden = busy || !this.edited;
    for (const button of this.list.querySelectorAll('button')) button.disabled = busy;
    this.dock.update({ busy, canApply: this.moves > 0, canUndo: undo.matching(this.playlist.id, this.songs) !== null });
  }

  stop() {
    this.controller?.abort();
    this.dock.stopButton.disabled = true;
    this.dock.say(t('Stopping'), t('The current move will finish first'));
  }

  apply() {
    const order = this.edited ? t('Your own order') : t(SORTS[this.sort].label);
    return this.run((options) => this.app.organizer.apply({ ...options, target: this.target }),
      (total) => `${t('Applied: {order}.', { order })} ${tn(total, 'Checked with Spotify: the order is right and the {n} song is there.', 'Checked with Spotify: the order is right and all {n} songs are there.')} ${t('To see it in the Spotify app, sort the playlist by Custom order.')}`);
  }

  undo() {
    return this.run((options) => this.app.organizer.undoLast(options),
      (total) => tn(total, 'Undone. The previous order is back and the {n} song is there.', 'Undone. The previous order is back and all {n} songs are there.'));
  }

  async run(task, success) {
    const { app } = this;
    if (app.busy) return;
    this.controller = new AbortController();
    const { signal } = this.controller;
    app.setBusy(true);
    this.say('');
    this.dock.say(t('Checking the playlist'), t('Keep this page open'));
    this.refresh();
    const onProgress = ({ done, total, order }) => {
      this.dock.advance(done, total);
      if (!signal.aborted) this.dock.say(t('Move {done} of {total}', { done: number(done), total: number(total) }), t('Keep this page open'));
      drawStrip(this.nowStrip, order.map((index) => this.colors[index]));
    };
    app.spotify.onWait = (seconds) => this.say(pauseText(seconds, tn));
    let { songs } = this;
    try {
      ({ songs } = await task({ playlistId: this.playlist.id, songs, onProgress, signal }));
      this.say(success(songs.length), 'done');
    } catch (error) {
      this.say(messageOf(error), 'error');
      songs = error.songs ?? songs;
    }
    app.setBusy(false);
    app.spotify.onWait = () => {};
    this.load(songs);
    this.status.scrollIntoView({ block: 'nearest' });
  }
}
