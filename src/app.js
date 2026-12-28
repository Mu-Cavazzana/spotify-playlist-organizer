import { ageColors, drawStrip } from './ages.js';
import { Auth, AuthError } from './auth.js';
import { OrganizeError, Organizer } from './organizer.js';
import { planMoves } from './planner.js';
import { searchPlaylists } from './search.js';
import { SORTS, sortedIndexes } from './sort.js';
import { Spotify } from './spotify.js';
import { UndoStore } from './undo.js';

const CLIENT_ID = 'playlist-organizer:client-id';
const DASHBOARD = 'https://developer.spotify.com/dashboard';
const redirectUri = location.origin + location.pathname.replace(/index\.html$/, '');

const main = document.querySelector('#main');
const signOut = document.querySelector('#sign-out');
const app = { auth: null, spotify: null, organizer: null, undo: null, user: null, playlists: null, query: '', busy: false, visit: 0 };

/** Creates an element. Text is always set as text, never as HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node && name !== 'list') node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.filter((child) => child !== null));
  return node;
}

const show = (...nodes) => main.replaceChildren(...nodes);
const count = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const messageOf = (error) => {
  if (error instanceof AuthError || error instanceof OrganizeError || error.name === 'SpotifyError') return error.message;
  console.error(error);
  return 'Something unexpected happened. Reload the page and try again.';
};

// ---------- Setup and sign in ----------

function showSetup() {
  signOut.hidden = true;
  const input = el('input', { type: 'text', id: 'client-id', autocomplete: 'off', spellcheck: false, value: localStorage.getItem(CLIENT_ID) ?? '' });
  const status = el('p', { className: 'status error', role: 'alert' });
  const save = (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!/^[0-9a-f]{32}$/i.test(value)) {
      status.textContent = 'That does not look like a Client ID. It has 32 letters and numbers, and you can copy it from your app in the Spotify dashboard.';
      input.focus();
      return;
    }
    localStorage.setItem(CLIENT_ID, value);
    start();
  };
  show(el('section', { className: 'intro' },
    el('h1', {}, 'Connect your own Spotify app'),
    el('p', {}, 'This page has no server and no shared account. It works through a free app that you create in your Spotify account, which needs Premium. You only do this once.'),
    el('ol', {},
      el('li', {}, 'Open the ', el('a', { href: DASHBOARD, target: '_blank', rel: 'noopener' }, 'Spotify dashboard'), ' and create an app.'),
      el('li', {}, 'Under Redirect URIs, add exactly ', el('code', {}, redirectUri)),
      el('li', {}, 'If asked which API you will use, choose Web API. Save, then copy the Client ID.')),
    el('form', { onsubmit: save },
      el('label', { htmlFor: 'client-id' }, 'Client ID'), input, status,
      el('button', { type: 'submit' }, 'Save Client ID')),
    el('p', { className: 'note' }, el('br'), 'Never paste the client secret here. It is not needed.')));
}

function showSignIn(problem = '') {
  signOut.hidden = true;
  const status = el('p', { className: 'status error', role: 'alert' }, problem);
  const signIn = async () => {
    try {
      location.assign(await app.auth.loginUrl());
    } catch (error) {
      status.textContent = messageOf(error);
    }
  };
  show(el('section', { className: 'intro' },
    el('h1', {}, 'Put your newest songs on top, for everyone'),
    el('p', {}, 'Sorting a playlist in Spotify only changes what you see. This page changes the real order, so everyone who opens your playlist sees it too.'),
    el('p', {}, 'Songs are only moved, never added or removed. Nothing changes until you press Apply.'),
    status,
    el('div', { className: 'actions' },
      el('button', { onclick: signIn }, 'Sign in with Spotify'),
      el('button', { className: 'quiet', onclick: showSetup }, 'Change Client ID'))));
}

function showProblem(error, retry) {
  if (error instanceof AuthError && !app.auth.signedIn) {
    showSignIn(error.message);
    return;
  }
  show(el('section', { className: 'intro' },
    el('h1', {}, 'That did not work'),
    el('p', { className: 'status error', role: 'alert' }, messageOf(error)),
    el('div', { className: 'actions' }, el('button', { onclick: retry }, 'Try again'))));
}

// ---------- Playlists ----------

const cover = (playlist) => (playlist.cover
  ? el('img', { className: 'cover', src: playlist.cover, alt: '', loading: 'lazy' })
  : el('div', { className: 'cover' }));

async function loadPlaylists() {
  app.user ??= await app.spotify.me();
  app.undo ??= new UndoStore(localStorage, app.user.id);
  app.organizer ??= new Organizer({ spotify: app.spotify, undo: app.undo });
  app.playlists = await app.spotify.myPlaylists(app.user.id);
}

const playlistItem = (playlist) => el('li', {},
  el('a', { href: `#${playlist.id}` }, cover(playlist), el('span', {},
    el('strong', {}, playlist.name),
    el('span', { className: 'note' }, playlist.count === null ? '' : count(playlist.count, 'song')))));

function showPlaylists() {
  document.title = 'Playlist Organizer';
  const { playlists } = app;
  if (!playlists.length) {
    show(el('h1', {}, 'Your playlists'), el('p', {}, 'You do not own any playlists yet. Create one in Spotify, then reload this page.'));
    return;
  }
  const list = el('ul', { className: 'playlists' });
  const status = el('p', { className: 'note', role: 'status' });
  const input = el('input', { type: 'search', id: 'search', autocomplete: 'off', spellcheck: false, value: app.query });
  const update = () => {
    app.query = input.value; // kept, so going back from a playlist returns to the same results
    const found = searchPlaylists(playlists, app.query);
    list.replaceChildren(...found.map(playlistItem));
    if (!app.query.trim()) status.textContent = `${count(playlists.length, 'playlist')}. Only the ones you own are listed.`;
    else if (found.length) status.textContent = `${count(found.length, 'playlist')} found.`;
    else status.textContent = `No playlist of yours matches "${app.query.trim()}". Try fewer letters.`;
  };
  input.addEventListener('input', update);
  update();
  show(el('h1', {}, 'Your playlists'),
    el('div', { className: 'search' }, el('label', { htmlFor: 'search' }, 'Search your playlists'), input), status, list);
}

// ---------- One playlist ----------

function songRow(song, place, color, moved) {
  const title = song.title || (song.unavailable ? 'Unavailable song' : 'Untitled');
  const detail = [song.artist, song.isLocal ? 'local file' : ''].filter(Boolean).join(', ');
  const age = el('span', { className: 'age' });
  age.style.background = color;
  const date = song.addedAt ? dateFormat.format(new Date(song.addedAt)) : 'No date';
  const side = el('span', { className: 'side' });
  if (moved) side.append(el('b', {}, moved > 0 ? `up ${moved.toLocaleString('en')}` : `down ${(-moved).toLocaleString('en')}`));
  side.append(date);
  return el('li', {}, age, el('span', { className: 'place' }, String(place + 1)),
    el('span', { className: 'name' }, el('span', { title }, title), el('small', {}, detail || '\u00a0')), side);
}

class PlaylistView {
  sort = 'newest';

  constructor(playlist, songs) {
    this.playlist = playlist;
    this.controller = null;

    this.status = el('p', { className: 'status', role: 'status' });
    this.nowStrip = el('canvas', { role: 'img', 'aria-label': 'Current order, colored by date added' });
    this.afterStrip = el('canvas', { role: 'img', 'aria-label': 'New order, colored by date added' });
    this.nowList = el('ol', { className: 'songs' });
    this.afterList = el('ol', { className: 'songs' });
    this.summary = el('p', { 'aria-live': 'polite' });
    this.progress = el('progress', { hidden: true, 'aria-label': 'Moves made' });
    this.applyButton = el('button', { onclick: () => this.apply() }, 'Apply');
    this.undoButton = el('button', { className: 'quiet', onclick: () => this.undo() }, 'Undo');
    this.stopButton = el('button', { className: 'quiet', hidden: true, onclick: () => this.stop() }, 'Stop');
    this.subtitle = el('span');

    this.choices = el('fieldset', {}, el('legend', {}, 'New order'),
      el('div', { className: 'choices' }, ...Object.entries(SORTS).map(([id, { label }]) => el('label', {},
        el('input', { type: 'radio', name: 'sort', value: id, checked: id === this.sort, onchange: () => { this.sort = id; this.say(''); this.preview(); } }),
        el('span', {}, label)))));

    const lists = el('div', { className: 'lists' },
      el('section', { className: 'now' }, el('h2', {}, 'Now'), this.nowList),
      el('section', { className: 'after' }, el('h2', {}, 'After you apply'), this.afterList));
    lists.dataset.show = 'after';
    const tab = (id, label) => el('button', {
      'aria-pressed': String(id === 'after'),
      onclick: ({ currentTarget }) => {
        lists.dataset.show = id;
        for (const button of currentTarget.parentElement.children) button.setAttribute('aria-pressed', String(button === currentTarget));
      },
    }, label);

    this.node = el('article', {},
      el('a', { className: 'back', href: '#' }, 'Back to playlists'),
      el('div', { className: 'heading' }, cover(playlist), el('div', {},
        el('h1', {}, playlist.name),
        el('p', { className: 'note' }, this.subtitle, ' ', el('a', { href: playlist.url, target: '_blank', rel: 'noopener' }, 'Open in Spotify')))),
      this.choices,
      this.status,
      el('div', { className: 'strips' },
        el('span', {}, 'Now'), this.nowStrip,
        el('span', {}, 'After'), this.afterStrip,
        el('p', { className: 'note' }, 'Each stripe is a song, starting from the top of the playlist. Brighter means added more recently.')),
      el('div', { className: 'tabs' }, tab('now', 'Now'), tab('after', 'After you apply')),
      lists,
      el('div', { className: 'bar' }, this.progress, this.summary, this.stopButton, this.undoButton, this.applyButton));
    this.load(songs);
  }

  say(text, kind = '') {
    this.status.className = `status ${kind}`;
    this.status.textContent = text;
  }

  load(songs) {
    this.songs = songs;
    this.colors = ageColors(songs);
    this.subtitle.textContent = `${count(songs.length, 'song')}.`;
    this.nowList.replaceChildren(...songs.map((song, place) => songRow(song, place, this.colors[place], 0)));
    this.preview();
  }

  preview() {
    this.target = sortedIndexes(this.songs, this.sort);
    this.moves = planMoves(this.songs.map((_, index) => index), this.target).length;
    this.afterList.replaceChildren(...this.target.map((index, place) => songRow(this.songs[index], place, this.colors[index], index - place)));
    this.summary.textContent = this.moves === 0
      ? 'This playlist is already in this order.'
      : `${count(this.moves, 'move')} to get there. No song is added or removed.`;
    this.refresh();
  }

  /** Redraws the strips and updates which buttons can be used. */
  refresh() {
    drawStrip(this.nowStrip, this.colors);
    drawStrip(this.afterStrip, this.target.map((index) => this.colors[index]));
    this.choices.disabled = app.busy;
    signOut.disabled = app.busy;
    this.applyButton.disabled = app.busy || this.moves === 0;
    this.undoButton.hidden = app.busy || !app.undo.matching(this.playlist.id, this.songs);
    this.stopButton.hidden = !app.busy;
    this.progress.hidden = !app.busy;
  }

  stop() {
    this.controller?.abort();
    this.stopButton.disabled = true;
    this.summary.textContent = 'Stopping after the current move.';
  }

  apply() {
    const { label } = SORTS[this.sort];
    return this.run((options) => app.organizer.apply({ ...options, target: this.target }),
      (total) => `Applied: ${label}. Checked with Spotify: the order is right and all ${count(total, 'song')} are there.`);
  }

  undo() {
    return this.run((options) => app.organizer.undoLast(options),
      (total) => `Undone. The previous order is back and all ${count(total, 'song')} are there.`);
  }

  async run(task, success) {
    if (app.busy) return;
    app.busy = true;
    this.controller = new AbortController();
    this.stopButton.disabled = false;
    this.say('');
    this.progress.removeAttribute('value');
    this.summary.textContent = 'Checking the playlist.';
    this.refresh();
    const onProgress = ({ done, total, order }) => {
      this.progress.max = total;
      this.progress.value = done;
      if (!this.controller.signal.aborted) this.summary.textContent = `Move ${done} of ${total}. Keep this page open.`;
      drawStrip(this.nowStrip, order.map((index) => this.colors[index]));
    };
    app.spotify.onWait = (seconds) => {
      this.say(seconds > 0 ? `Spotify asked for a pause of ${seconds < 90 ? count(seconds, 'second') : count(Math.ceil(seconds / 60), 'minute')}. The work continues on its own after that.` : '');
    };
    try {
      const { songs } = await task({ playlistId: this.playlist.id, songs: this.songs, onProgress, signal: this.controller.signal });
      this.say(success(songs.length), 'done');
      this.songs = songs;
    } catch (error) {
      this.say(messageOf(error), 'error');
      if (error.songs) this.songs = error.songs;
    }
    app.busy = false;
    app.spotify.onWait = () => {};
    this.load(this.songs);
    this.status.scrollIntoView({ block: 'nearest' });
  }
}

let view = null;

async function route() {
  const visit = app.visit += 1;
  const id = decodeURIComponent(location.hash.slice(1));
  view = null;
  show(el('p', { role: 'status' }, id ? 'Loading songs.' : 'Loading playlists.'));
  try {
    if (!app.playlists || !id) await loadPlaylists();
    if (visit !== app.visit) return; // the person already went somewhere else
    signOut.hidden = false;
    if (!id) {
      showPlaylists();
    } else {
      const playlist = app.playlists.find((item) => item.id === id);
      if (!playlist) {
        location.hash = '';
        return;
      }
      const songs = await app.spotify.songs(id);
      if (visit !== app.visit) return;
      document.title = `${playlist.name} | Playlist Organizer`;
      view = new PlaylistView(playlist, songs);
      show(view.node);
      view.refresh(); // the strips need their size on the page
    }
    main.focus({ preventScroll: true });
    scrollTo(0, 0);
  } catch (error) {
    if (visit === app.visit) showProblem(error, route);
  }
}

// ---------- Start ----------

async function start() {
  const { hostname } = location;
  if (hostname === 'localhost') {
    const url = new URL(location.href);
    url.hostname = '127.0.0.1';
    show(el('section', { className: 'intro' }, el('h1', {}, 'Open this page at 127.0.0.1'),
      el('p', {}, 'Spotify does not accept "localhost" for signing in. Use ', el('a', { href: url.href }, url.href), ' instead.')));
    return;
  }
  const clientId = localStorage.getItem(CLIENT_ID);
  if (!clientId) {
    showSetup();
    return;
  }
  app.auth = new Auth({ clientId, redirectUri, storage: sessionStorage });
  app.spotify = new Spotify({ auth: app.auth });
  Object.assign(app, { user: null, undo: null, organizer: null, playlists: null, query: '' });

  const params = new URLSearchParams(location.search);
  if (params.has('code') || params.has('error')) {
    history.replaceState(null, '', redirectUri); // the code works only once
    try {
      await app.auth.finishLogin(params);
    } catch (error) {
      showSignIn(messageOf(error));
      return;
    }
  }
  if (app.auth.signedIn) await route();
  else showSignIn();
}

signOut.addEventListener('click', () => {
  app.visit += 1;
  app.auth.signOut();
  history.replaceState(null, '', redirectUri);
  start();
});

let lastHash = location.hash;
addEventListener('hashchange', () => {
  if (location.hash === lastHash) return;
  if (app.busy) {
    history.replaceState(null, '', lastHash || redirectUri); // stay until the moves end
    return;
  }
  lastHash = location.hash;
  if (app.auth?.signedIn) route();
});
addEventListener('beforeunload', (event) => { if (app.busy) event.preventDefault(); });
addEventListener('resize', () => { if (view && !app.busy) view.refresh(); });

start();
