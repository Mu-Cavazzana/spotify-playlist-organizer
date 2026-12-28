import { ageColors, drawStrip } from './ages.js';
import { Auth, AuthError } from './auth.js';
import { OrganizeError, Organizer } from './organizer.js';
import { planMoves } from './planner.js';
import { searchPlaylists } from './search.js';
import { SORTS, sortedIndexes } from './sort.js';
import { Spotify } from './spotify.js';
import { coverTint } from './tint.js';
import { UndoStore } from './undo.js';

const CLIENT_ID = 'playlist-organizer:client-id';
const DASHBOARD = 'https://developer.spotify.com/dashboard';
const redirectUri = location.origin + location.pathname.replace(/index\.html$/, '');

const main = document.querySelector('#main');
const signOut = document.querySelector('#sign-out');
const app = { auth: null, spotify: null, organizer: null, undo: null, user: null, playlists: null, busy: false, visit: 0, shell: null };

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

const problem = (error, retry) => [
  el('h1', {}, 'That did not work'),
  el('p', { className: 'status error', role: 'alert' }, messageOf(error)),
  el('div', { className: 'actions' }, el('button', { onclick: retry }, 'Try again')),
];

// ---------- Playlists ----------

const cover = (playlist) => (playlist.cover
  ? el('img', { className: 'cover', src: playlist.cover, alt: '', loading: 'lazy' })
  : el('div', { className: 'cover' }));

const searchIcon = () => {
  const template = document.createElement('template');
  template.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/></svg>';
  return template.content.firstChild;
};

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

/** The list of playlists stays on the page. The stage beside it shows the open one. */
function buildShell() {
  const { playlists } = app;
  const list = el('ul', { className: 'playlists' });
  const status = el('p', { className: 'note', role: 'status' });
  const input = el('input', { type: 'search', id: 'search', autocomplete: 'off', spellcheck: false, 'aria-label': 'Search your playlists', placeholder: 'Search your playlists' });
  const mark = () => {
    for (const link of list.querySelectorAll('a')) {
      if (link.getAttribute('href') === `#${app.shell?.openId}`) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  const update = () => {
    const query = input.value.trim();
    const found = searchPlaylists(playlists, query);
    list.replaceChildren(...found.map(playlistItem));
    if (!playlists.length) status.textContent = 'You do not own any playlists yet. Create one in Spotify, then reload this page.';
    else if (!query) status.textContent = `${count(playlists.length, 'playlist')} that you own`;
    else if (found.length) status.textContent = `${count(found.length, 'playlist')} found`;
    else status.textContent = `No playlist of yours matches "${query}". Try fewer letters.`;
    mark();
  };
  input.addEventListener('input', update);
  const stage = el('section', { className: 'stage', 'aria-label': 'Playlist' });
  const node = el('div', { className: 'shell' },
    el('nav', { className: 'library', 'aria-label': 'Your playlists' },
      el('h2', {}, 'Your playlists'), el('label', { className: 'search' }, searchIcon(), input), status, list),
    stage);
  app.shell = {
    node,
    openId: null,
    /** Shows the stage content for one playlist, or the home view when `id` is empty. */
    open(id, content, dock = null) {
      this.openId = id || null;
      node.dataset.view = id ? 'playlist' : 'home';
      node.querySelector('.dock')?.remove();
      stage.replaceChildren(...content);
      if (dock) node.append(dock);
      stage.scrollTop = 0;
      mark();
    },
  };
  update();
}

// ---------- One playlist ----------

function songRow(song, place, color, moved) {
  const title = song.title || (song.unavailable ? 'Unavailable song' : 'Untitled');
  const detail = [song.artist, song.isLocal ? 'local file' : ''].filter(Boolean).join(', ');
  const age = el('span', { className: 'age' });
  age.style.background = color;
  const change = moved ? `${moved > 0 ? 'up' : 'down'} ${Math.abs(moved).toLocaleString('en')}` : '';
  return el('li', {}, age, el('span', { className: 'place' }, String(place + 1)),
    el('span', { className: 'name' }, el('b', { title }, title), el('span', {}, detail || '\u00a0')),
    el('span', { className: 'change' }, change),
    el('span', { className: 'date' }, song.addedAt ? dateFormat.format(new Date(song.addedAt)) : 'No date'));
}

class PlaylistView {
  sort = 'newest';

  constructor(playlist, songs) {
    this.playlist = playlist;
    this.controller = null;

    this.status = el('p', { className: 'status', role: 'status' });
    this.nowStrip = el('canvas', { role: 'img', 'aria-label': 'Current order, colored by date added' });
    this.afterStrip = el('canvas', { role: 'img', 'aria-label': 'New order, colored by date added' });
    this.list = el('ol', { className: 'songs' });
    this.showing = 'after';
    this.summary = el('p', { 'aria-live': 'polite' });
    this.progress = el('progress', { hidden: true, 'aria-label': 'Moves made' });
    this.applyButton = el('button', { onclick: () => this.apply() }, 'Apply');
    this.undoButton = el('button', { className: 'quiet', onclick: () => this.undo() }, 'Undo');
    this.stopButton = el('button', { className: 'quiet', hidden: true, onclick: () => this.stop() }, 'Stop');
    this.subtitle = el('span');

    this.choices = el('fieldset', { 'aria-label': 'New order' }, el('div', { className: 'choices' }, ...Object.entries(SORTS).map(([id, { label }]) => el('label', {},
        el('input', { type: 'radio', name: 'sort', value: id, checked: id === this.sort, onchange: () => { this.sort = id; this.say(''); this.preview(); } }),
        el('span', {}, label)))));

    const tab = (id, label) => el('button', {
      'aria-pressed': String(id === this.showing),
      onclick: ({ currentTarget }) => {
        this.showing = id;
        for (const button of currentTarget.parentElement.children) button.setAttribute('aria-pressed', String(button === currentTarget));
        this.fillList();
      },
    }, label);

    this.heading = el('header', { className: 'heading' },
      el('a', { className: 'back', href: '#' }, 'Back to playlists'),
      el('div', {}, cover(playlist), el('div', {},
        el('h1', {}, playlist.name),
        el('p', {}, this.subtitle, ' ', el('a', { href: playlist.url, target: '_blank', rel: 'noopener' }, 'Open in Spotify')))));
    this.nodes = [this.heading, el('div', { className: 'body' },
      this.choices,
      this.status,
      el('div', { className: 'strips' },
        el('span', {}, 'Now'), this.nowStrip,
        el('span', {}, 'After'), this.afterStrip,
        el('p', { className: 'note' }, 'Each stripe is a song, from the top of the playlist. Brighter means added more recently.')),
      el('div', { className: 'tabs', role: 'group', 'aria-label': 'Song list' }, tab('after', 'After'), tab('now', 'Now')),
      this.list)];
    this.dock = el('footer', { className: 'dock' }, this.progress, cover(playlist), this.summary, this.stopButton, this.undoButton, this.applyButton);
    coverTint(playlist.cover).then((color) => { if (color) this.heading.style.setProperty('--tint', color); });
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
    this.preview();
  }

  preview() {
    this.target = sortedIndexes(this.songs, this.sort);
    this.moves = planMoves(this.songs.map((_, index) => index), this.target).length;
    this.fillList();
    if (this.moves === 0) this.sum('Already in this order', 'Nothing to change');
    else this.sum(`${count(this.moves, 'move')} to ${SORTS[this.sort].label.replace(/^./, (letter) => letter.toLowerCase())}`, 'No song is added or removed');
    this.refresh();
  }

  sum(text, detail) {
    this.summary.replaceChildren(el('strong', {}, text), el('span', {}, detail));
  }

  fillList() {
    this.list.replaceChildren(...(this.showing === 'after'
      ? this.target.map((index, place) => songRow(this.songs[index], place, this.colors[index], index - place))
      : this.songs.map((song, place) => songRow(song, place, this.colors[place], 0))));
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
    this.sum('Stopping', 'The current move will finish first');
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
    this.sum('Checking the playlist', 'Keep this page open');
    this.refresh();
    const onProgress = ({ done, total, order }) => {
      this.progress.max = total;
      this.progress.value = done;
      if (!this.controller.signal.aborted) this.sum(`Move ${done} of ${total}`, 'Keep this page open');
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

const homeContent = () => [el('div', { className: 'empty' },
  el('h1', {}, 'Choose a playlist'),
  el('p', { className: 'note' }, 'You will see the new order before anything changes.'))];

async function route() {
  const visit = app.visit += 1;
  const id = decodeURIComponent(location.hash.slice(1));
  view = null;
  try {
    if (!app.shell) {
      show(el('section', { className: 'intro' }, el('p', { role: 'status' }, 'Loading your playlists.')));
      await loadPlaylists();
      if (visit !== app.visit) return; // the person already went somewhere else
      buildShell();
      show(app.shell.node);
      signOut.hidden = false;
    }
  } catch (error) {
    if (visit !== app.visit) return;
    if (error instanceof AuthError && !app.auth.signedIn) showSignIn(error.message);
    else show(el('section', { className: 'intro' }, ...problem(error, route)));
    return;
  }

  const playlist = app.playlists.find((item) => item.id === id);
  if (!playlist) {
    document.title = 'Playlist Organizer';
    app.shell.open('', homeContent());
    return;
  }
  app.shell.open(id, [el('p', { role: 'status' }, 'Loading songs.')]);
  try {
    const songs = await app.spotify.songs(id);
    if (visit !== app.visit) return;
    document.title = `${playlist.name} | Playlist Organizer`;
    view = new PlaylistView(playlist, songs);
    app.shell.open(id, view.nodes, view.dock);
    view.refresh(); // the strips need their size on the page
    scrollTo(0, 0);
  } catch (error) {
    if (visit !== app.visit) return;
    if (error instanceof AuthError && !app.auth.signedIn) {
      app.shell = null;
      showSignIn(error.message);
    } else {
      app.shell.open(id, [el('div', { className: 'body' }, el('a', { className: 'back', href: '#' }, 'Back to playlists'), ...problem(error, route))]);
    }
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
  Object.assign(app, { user: null, undo: null, organizer: null, playlists: null, shell: null });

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
