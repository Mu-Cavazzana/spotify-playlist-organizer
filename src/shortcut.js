// Installs the page as an app, which gives it a desktop icon and lets it open
// without the local server. Chrome and Edge support this on Windows, macOS and Linux.

import { el, openDialog } from './dom.js';
import { t } from './i18n.js';

let offer = null;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // offered only when the person asks for it
  offer = event;
});

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches;

/** Saves the files in the browser, so the shortcut also works with the server off. */
async function saveForOffline() {
  await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
}

export function showShortcut() {
  const status = el('p', { className: 'status', role: 'status' });
  const create = async ({ currentTarget }) => {
    const button = currentTarget;
    button.disabled = true;
    try {
      await saveForOffline();
    } catch {
      status.textContent = t('The files could not be saved in this browser. Check that the local server is running and try again.');
      button.disabled = false;
      return;
    }
    if (offer) {
      const { outcome } = await offer.prompt();
      offer = null;
      if (outcome === 'accepted') {
        status.textContent = t('Shortcut created. You can now open the app from its icon, even with the server off.');
        return;
      }
      button.disabled = false;
      status.textContent = t('Nothing was created. You can try again from the browser menu, with the option to install this page.');
      return;
    }
    status.textContent = t('Almost there. Open the browser menu and choose the option to install this page as an app. It exists in Chrome and Edge.');
    button.disabled = false;
  };
  openDialog(t('Desktop shortcut'),
    el('p', {}, t('This turns the page into an app with its own icon. It opens with two clicks and does not need the local server.')),
    el('p', { className: 'note' }, t('When you update the project, open the app once with the server running to get the new version.')),
    status,
    el('div', { className: 'actions' }, el('button', { onclick: create }, t('Create shortcut'))));
}
