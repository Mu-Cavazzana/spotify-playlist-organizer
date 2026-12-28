// Starts the page: setup, sign in, list of playlists and navigation.

import { PinStore } from './arrange.js';
import { Auth, AuthError } from './auth.js';
import { BatchView } from './batch-view.js';
import { cover, el, icon, messageOf } from './dom.js';
import { language, setLanguage, t, tn } from './i18n.js';
import { Organizer } from './organizer.js';
import { PlaylistView } from './playlist-view.js';
import { searchPlaylists } from './search.js';
import { isInstalled, showShortcut } from './shortcut.js';
import { Spotify } from './spotify.js';
import { UndoStore } from './undo.js';

const CLIENT_ID = 'playlist-organizer:client-id';
const DASHBOARD = 'https://developer.spotify.com/dashboard';
const SEVERAL = 'several';
const redirectUri = location.origin + location.pathname.replace(/index\.html$/, '');

const main = document.querySelector('#main');
const menu = document.querySelector('.menu');
const signOut = document.querySelector('#sign-out');
const languageButton = document.querySelector('#language');

const app = {
  auth: null,
  spotify: null,
  organizer: null,
  undo: null,
  pins: null,
  playlists: null,
  shell: null,
  selected: new Set(),
  busy: false,
  visit: 0,
  setBusy(busy) {
    this.busy = busy;
    signOut.disabled = busy;
    languageButton.disabled = busy;
    this.shell?.setBusy(busy);
  },
};

const show = (...nodes) => main.replaceChildren(...nodes);

// ---------- Setup and sign in ----------

function showSetup() {
  signOut.hidden = true;
  const input = el('input', { type: 'text', id: 'client-id', autocomplete: 'off', spellcheck: false, value: localStorage.getItem(CLIENT_ID) ?? '' });
  const status = el('p', { className: 'status error', role: 'alert' });
  const save = (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!/^[0-9a-f]{32}$/i.test(value)) {
      status.textContent = t('That does not look like a Client ID. It has 32 letters and numbers, and you can copy it from your app in the Spotify dashboard.');
      input.focus();
      return;
    }
    localStorage.setItem(CLIENT_ID, value);
    start();
  };
  show(el('section', { className: 'intro' },
    el('h1', {}, t('Connect your own Spotify app')),
    el('p', {}, t('This page has no server and no shared account. It works through a free app that you create in your Spotify account, which needs Premium. You only do this once.')),
    el('ol', {},
      el('li', {}, t('Create an app here:'), ' ', el('a', { href: DASHBOARD, target: '_blank', rel: 'noopener' }, t('Spotify dashboard'))),
      el('li', {}, t('Under Redirect URIs, add exactly'), ' ', el('code', {}, redirectUri)),
      el('li', {}, t('If asked which API you will use, choose Web API. Save, then copy the Client ID.'))),
    el('form', { onsubmit: save },
      el('label', { htmlFor: 'client-id' }, 'Client ID'), input, status,
      el('button', { type: 'submit' }, t('Save Client ID'))),
    el('p', { className: 'note' }, el('br'), t('Never paste the client secret here. It is not needed.'))));
}

function showSignIn(problemText = '') {
  signOut.hidden = true;
  const status = el('p', { className: 'status error', role: 'alert' }, problemText);
  const signIn = async () => {
    try {
      location.assign(await app.auth.loginUrl());
    } catch (error) {
      status.textContent = messageOf(error);
    }
  };
  show(el('section', { className: 'intro' },
    el('h1', {}, t('Put your newest songs on top, for everyone')),
    el('p', {}, t('Sorting a playlist in Spotify only changes what you see. This page changes the real order, so everyone who opens your playlist sees it too.')),
    el('p', {}, t('Songs are only moved, never added or removed. Nothing changes until you press Apply.')),
    status,
    el('div', { className: 'actions' },
      el('button', { onclick: signIn }, t('Sign in with Spotify')),
      el('button', { className: 'quiet', onclick: showSetup }, t('Change Client ID')))));
}

const problem = (error, retry) => [
  el('h1', {}, t('That did not work')),
  el('p', { className: 'status error', role: 'alert' }, messageOf(error)),
  el('div', { className: 'actions' }, el('button', { onclick: retry }, t('Try again'))),
];

const sessionEnded = (error) => error instanceof AuthError && !app.auth.signedIn;

// ---------- Playlists ----------

async function loadPlaylists() {
  const user = await app.spotify.me();
  app.undo = new UndoStore(localStorage, user.id);
  app.pins = new PinStore(localStorage, user.id);
  app.organizer = new Organizer({ spotify: app.spotify, undo: app.undo });
  app.playlists = await app.spotify.myPlaylists(user.id);
}

/** The list of playlists stays on the page. The stage beside it shows the open one. */
function buildShell() {
  const { playlists, selected } = app;
  let selecting = false;
  let openId = null;
  const list = el('ul', { className: 'playlists' });
  const status = el('p', { className: 'note', role: 'status' });
  const input = el('input', {
    type: 'search', id: 'search', autocomplete: 'off', spellcheck: false, 'aria-label': t('Search your playlists'), placeholder: t('Search your playlists'),
  });
  const review = el('button', { className: 'review', onclick: () => { location.hash = SEVERAL; } });

  const details = (playlist) => [cover(playlist), el('span', {},
    el('strong', {}, playlist.name),
    el('span', { className: 'note' }, playlist.count === null ? '' : tn(playlist.count, '{n} song', '{n} songs')))];

  const updateReview = () => {
    review.hidden = !selecting;
    review.disabled = app.busy || selected.size === 0;
    review.textContent = selected.size ? tn(selected.size, 'Preview {n} playlist', 'Preview {n} playlists') : t('Select playlists above');
  };

  const item = (playlist) => {
    if (!selecting) {
      const link = el('a', { href: `#${playlist.id}` }, ...details(playlist));
      if (playlist.id === openId) link.setAttribute('aria-current', 'true');
      return el('li', {}, link);
    }
    const box = el('input', {
      type: 'checkbox',
      checked: selected.has(playlist.id),
      disabled: app.busy,
      onchange: () => {
        if (box.checked) selected.add(playlist.id);
        else selected.delete(playlist.id);
        updateReview();
        // The open preview no longer matches the selection.
        if (location.hash === `#${SEVERAL}`) location.hash = '';
      },
    });
    return el('li', {}, el('label', {}, box, ...details(playlist)));
  };

  const update = () => {
    const query = input.value.trim();
    const found = searchPlaylists(playlists, query);
    list.replaceChildren(...found.map(item));
    if (!playlists.length) status.textContent = t('You do not own any playlists yet. Create one in Spotify, then reload this page.');
    else if (!query) status.textContent = tn(playlists.length, '{n} playlist that you own', '{n} playlists that you own');
    else if (found.length) status.textContent = tn(found.length, '{n} playlist found', '{n} playlists found');
    else status.textContent = t('No playlist of yours matches "{query}". Try fewer letters.', { query });
    updateReview();
  };
  input.addEventListener('input', update);

  const selectButton = el('button', {
    className: 'plain',
    hidden: playlists.length < 2,
    onclick: () => {
      selecting = !selecting;
      selected.clear();
      selectButton.textContent = selecting ? t('Cancel') : t('Select several');
      if (!selecting && location.hash === `#${SEVERAL}`) location.hash = '';
      update();
    },
  }, t('Select several'));

  const stage = el('section', { className: 'stage', 'aria-label': 'Playlist' });
  const node = el('div', { className: 'shell' },
    el('nav', { className: 'library', 'aria-label': t('Your playlists') },
      el('div', { className: 'library-head' }, el('h2', {}, t('Your playlists')), selectButton),
      el('label', { className: 'search' }, icon('search'), input), status, list, review),
    stage);
  app.shell = {
    node,
    /** Shows the stage content for one view, or the home view when `id` is empty. */
    open(id, content, dock = null) {
      openId = id || null;
      node.dataset.view = id ? 'playlist' : 'home';
      node.querySelector('.dock')?.remove();
      stage.replaceChildren(...content);
      if (dock) node.append(dock);
      stage.scrollTop = 0;
      for (const link of list.querySelectorAll('a')) {
        if (link.getAttribute('href') === `#${openId}`) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    },
    setBusy(busy) {
      selectButton.disabled = busy;
      for (const box of list.querySelectorAll('input')) box.disabled = busy;
      updateReview();
    },
  };
  update();
}

// ---------- Navigation ----------

let view = null;

const homeContent = () => [el('div', { className: 'empty' },
  el('h1', {}, t('Choose a playlist')),
  el('p', { className: 'note' }, t('You will see the new order before anything changes.')))];

function openView(id, title, next) {
  document.title = `${title} | Playlist Organizer`;
  view = next;
  app.shell.open(id, view.nodes, view.dock.node);
  view.refresh(); // the strips need their size on the page
  scrollTo(0, 0);
}

async function route() {
  const visit = app.visit += 1;
  const isCurrent = () => visit === app.visit; // false when the person already went somewhere else
  const id = decodeURIComponent(location.hash.slice(1));
  view = null;
  try {
    if (!app.shell) {
      show(el('section', { className: 'intro' }, el('p', { role: 'status' }, t('Loading your playlists.'))));
      await loadPlaylists();
      if (!isCurrent()) return;
      buildShell();
      show(app.shell.node);
      signOut.hidden = false;
    }
  } catch (error) {
    if (!isCurrent()) return;
    if (sessionEnded(error)) showSignIn(error.message);
    else show(el('section', { className: 'intro' }, ...problem(error, route)));
    return;
  }

  if (id === SEVERAL && app.selected.size) {
    const batch = new BatchView(app, app.playlists.filter((item) => app.selected.has(item.id)));
    openView(id, t('Several playlists'), batch);
    await batch.load(isCurrent);
    return;
  }

  const playlist = app.playlists.find((item) => item.id === id);
  if (!playlist) {
    document.title = 'Playlist Organizer';
    app.shell.open('', homeContent());
    return;
  }
  app.shell.open(id, [el('p', { role: 'status' }, t('Loading songs.'))]);
  try {
    const songs = await app.spotify.songs(id);
    if (isCurrent()) openView(id, playlist.name, new PlaylistView(app, playlist, songs));
  } catch (error) {
    if (!isCurrent()) return;
    if (sessionEnded(error)) {
      app.shell = null;
      showSignIn(error.message);
    } else {
      app.shell.open(id, [el('div', { className: 'body' }, el('a', { className: 'back', href: '#' }, t('Back to playlists')), ...problem(error, route))]);
    }
  }
}

// ---------- Start ----------

async function start() {
  if (location.hostname === 'localhost') {
    const url = new URL(location.href);
    url.hostname = '127.0.0.1';
    show(el('section', { className: 'intro' }, el('h1', {}, t('Open this page at 127.0.0.1')),
      el('p', {}, t('Spotify does not accept "localhost" for signing in. Use this address instead:'), ' ', el('a', { href: url.href }, url.href))));
    return;
  }
  const clientId = localStorage.getItem(CLIENT_ID);
  if (!clientId) {
    showSetup();
    return;
  }
  app.auth = new Auth({ clientId, redirectUri, storage: sessionStorage });
  app.spotify = new Spotify({ auth: app.auth });
  app.playlists = null;
  app.shell = null;
  app.selected.clear();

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

function setUpFrame() {
  document.documentElement.lang = language === 'pt' ? 'pt-BR' : 'en';
  document.querySelector('#legal').textContent = t('Independent open source project. Not affiliated with or endorsed by Spotify.');

  languageButton.textContent = language === 'pt' ? 'English' : 'Português';
  languageButton.lang = language === 'pt' ? 'en' : 'pt-BR';
  languageButton.addEventListener('click', () => {
    setLanguage(language === 'pt' ? 'en' : 'pt');
    location.reload();
  });

  const shortcut = document.querySelector('#shortcut');
  shortcut.textContent = t('Create desktop shortcut');
  shortcut.hidden = isInstalled() || !('serviceWorker' in navigator);
  shortcut.addEventListener('click', showShortcut);

  signOut.textContent = t('Sign out');
  signOut.addEventListener('click', () => {
    app.visit += 1;
    app.auth.signOut();
    history.replaceState(null, '', redirectUri);
    start();
  });

  addEventListener('click', (event) => {
    if (!event.target.closest('.menu > summary')) menu.open = false;
  });
  addEventListener('keydown', (event) => { if (event.key === 'Escape') menu.open = false; });
}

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
addEventListener('beforeunload', (event) => { if (app.busy || view?.unsaved) event.preventDefault(); });
addEventListener('resize', () => { if (view && !app.busy) view.refresh(); });

setUpFrame();
start();
