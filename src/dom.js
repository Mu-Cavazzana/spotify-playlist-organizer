// Small helpers to build the page.

import { AuthError } from './auth.js';
import { locale, t } from './i18n.js';
import { OrganizeError } from './organizer.js';
import { SpotifyError } from './spotify.js';

/** Creates an element. Text is always set as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node && name !== 'list') node[name] = value;
    else node.setAttribute(name, value);
  }
  node.append(...children.filter((child) => child !== null));
  return node;
}

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 21 21"/>',
  pin: '<path d="M9 3h6l-1 7 4 4H6l4-4z"/><path d="M12 14v7"/>',
  grip: '<path d="M5 8h14M5 12h14M5 16h14"/>',
};

export function icon(name) {
  const template = document.createElement('template');
  template.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return template.content.firstChild;
}

export const cover = (playlist) => (playlist.cover
  ? el('img', { className: 'cover', src: playlist.cover, alt: '', loading: 'lazy' })
  : el('div', { className: 'cover' }));

export const formatDate = (date) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(date));

export function messageOf(error) {
  if (error instanceof AuthError || error instanceof OrganizeError || error instanceof SpotifyError) return error.message;
  console.error(error);
  return t('Something unexpected happened. Reload the page and try again.');
}

/** Opens a dialog that closes with its button, with Esc or with a click outside. */
export function openDialog(title, ...content) {
  const dialog = el('dialog', { 'aria-label': title },
    el('h2', {}, title), ...content,
    el('div', { className: 'actions' }, el('button', { className: 'quiet', onclick: () => dialog.close() }, t('Close'))));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** The row of sorting options. `onPick(id)` also runs when Shuffle is picked again. */
export function sortChoices(sorts, selected, onPick) {
  return el('fieldset', { 'aria-label': t('New order') }, el('div', { className: 'choices' },
    ...Object.entries(sorts).map(([id, { label }]) => el('label', {},
      el('input', {
        type: 'radio',
        name: 'sort',
        value: id,
        checked: id === selected,
        // `click` covers mouse, touch and arrow keys, and unlike `change` it repeats.
        onclick: () => onPick(id),
      }),
      el('span', {}, t(label))))));
}

/** The bar with the summary and the actions, shared by one or several playlists. */
export class Dock {
  constructor({ image, onApply, onUndo, onStop }) {
    this.summary = el('p', { 'aria-live': 'polite' });
    this.progress = el('progress', { hidden: true, 'aria-label': t('Moves made') });
    this.applyButton = el('button', { onclick: onApply }, t('Apply'));
    this.undoButton = el('button', { className: 'quiet', hidden: true, onclick: onUndo }, t('Undo'));
    this.stopButton = el('button', { className: 'quiet', hidden: true, onclick: onStop }, t('Stop'));
    this.node = el('footer', { className: 'dock' }, this.progress, image, this.summary, this.stopButton, this.undoButton, this.applyButton);
  }

  say(text, detail) {
    this.summary.replaceChildren(el('strong', {}, text), el('span', {}, detail));
  }

  advance(done, total) {
    this.progress.max = total;
    this.progress.value = done;
  }

  update({ busy, canApply, canUndo }) {
    if (busy && this.stopButton.hidden) {
      this.stopButton.disabled = false;
      this.progress.removeAttribute('value');
    }
    this.applyButton.disabled = busy || !canApply;
    this.undoButton.hidden = busy || !canUndo;
    this.stopButton.hidden = !busy;
    this.progress.hidden = !busy;
  }
}

/** Explains a pause that Spotify asked for. An empty text means that it is over. */
export function pauseText(seconds, tn) {
  if (seconds <= 0) return '';
  const time = seconds < 90
    ? tn(seconds, '{n} second', '{n} seconds')
    : tn(Math.ceil(seconds / 60), '{n} minute', '{n} minutes');
  return t('Spotify asked for a pause of {time}. The work continues on its own after that.', { time });
}
