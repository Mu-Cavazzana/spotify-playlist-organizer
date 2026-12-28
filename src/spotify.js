// The only file that talks to the Spotify Web API.

import { t } from './i18n.js';

const API = 'https://api.spotify.com/v1';
const PAGE = 100;
const ITEM_FIELDS = 'total,items(added_at,added_by(id),is_local,item(uri,name,type,duration_ms,release_date,artists(name),album(name,release_date),show(name)))';

export class SpotifyError extends Error {
  name = 'SpotifyError';

  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

const MESSAGES = {
  401: () => t('Your session is no longer valid. Sign out and sign in again.'),
  403: () => t('Spotify did not allow this. Check that this account has Premium and is listed under User Management in your Spotify app, then sign in again.'),
  404: () => t('Spotify could not find this playlist. Go back and reload your playlists.'),
};

/** Someone pressed Stop while the app was waiting for Spotify. */
export class StoppedError extends Error {
  name = 'StoppedError';
}

/** Resolves after `ms`, or as soon as `signal` is aborted. */
export const wait = (ms, signal) => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

/** Turns an API entry into the small object used by the rest of the app. */
export function toSong({ added_at: addedAt, added_by: addedBy, is_local: isLocal, item }) {
  const artist = item?.artists?.map(({ name }) => name).filter(Boolean).join(', ') || item?.show?.name || '';
  return {
    // Moving keeps the date, so this identifies an entry before and after a move.
    key: [item?.uri ?? 'unavailable', addedAt ?? '', addedBy?.id ?? ''].join('|'),
    uri: item?.uri ?? null,
    title: item?.name ?? '',
    artist,
    album: item?.album?.name || item?.show?.name || '',
    released: item?.album?.release_date || item?.release_date || null,
    duration: item?.duration_ms || null,
    addedAt: addedAt ?? null,
    isLocal: Boolean(isLocal),
    unavailable: !item,
  };
}

export class Spotify {
  /** `onWait(seconds)` is called when Spotify asks for a pause, and `onWait(0)` when it is over. */
  constructor({ auth, fetch = globalThis.fetch.bind(globalThis), sleep = wait, onWait = () => {} }) {
    Object.assign(this, { auth, fetch, sleep, onWait });
  }

  async me() {
    return this.#request('/me');
  }

  /** Playlists owned by the signed-in user. */
  async myPlaylists(userId) {
    const playlists = [];
    for (let offset = 0, total = 1; offset < total; offset += 50) {
      const page = await this.#request(`/me/playlists?limit=50&offset=${offset}`);
      total = page.total;
      playlists.push(...page.items);
    }
    return playlists.filter((playlist) => playlist?.owner?.id === userId).map((playlist) => ({
      id: playlist.id,
      name: playlist.name || t('Untitled playlist'),
      cover: playlist.images?.[0]?.url ?? null,
      count: playlist.items?.total ?? null,
      url: `https://open.spotify.com/playlist/${encodeURIComponent(playlist.id)}`,
    }));
  }

  async snapshot(playlistId) {
    const { snapshot_id: id } = await this.#request(`/playlists/${encodeURIComponent(playlistId)}?fields=snapshot_id`);
    return id;
  }

  async songs(playlistId) {
    const songs = [];
    for (let offset = 0, total = 1; offset < total; offset += PAGE) {
      const query = new URLSearchParams({
        limit: PAGE, offset, additional_types: 'track,episode', fields: ITEM_FIELDS,
      });
      const page = await this.#request(`/playlists/${encodeURIComponent(playlistId)}/items?${query}`);
      total = page.total;
      // Positions are all that matters when moving. A gap here would shift every one of them.
      if (page.items.length !== Math.min(PAGE, Math.max(0, total - offset))) {
        throw new SpotifyError(t('Spotify returned an incomplete list of songs, so it is not safe to reorder it. Reload the playlist and try again.'));
      }
      songs.push(...page.items.map(toSong));
    }
    return songs;
  }

  /**
   * Moves a block of songs and returns the new snapshot id.
   * Never send `uris` here: that would replace the whole playlist.
   */
  async move(playlistId, { start, length, before }, snapshotId, signal) {
    const { snapshot_id: id } = await this.#request(`/playlists/${encodeURIComponent(playlistId)}/items`, {
      method: 'PUT',
      body: JSON.stringify({
        range_start: start, range_length: length, insert_before: before, snapshot_id: snapshotId,
      }),
    }, signal);
    return id;
  }

  async #request(path, options = {}, signal = undefined) {
    let renewed = false;
    let fallbackSeconds = 5;
    for (;;) {
      const token = await this.auth.token();
      let response;
      try {
        response = await this.fetch(API + path, {
          ...options,
          cache: 'no-store', // what is shown must be what Spotify has right now
          headers: { Authorization: `Bearer ${token}`, ...(options.body && { 'Content-Type': 'application/json' }) },
        });
      } catch {
        throw new SpotifyError(t('Could not reach Spotify. Check your connection and try again.'));
      }
      if (response.ok) return response.json();

      // Spotify rejected these before doing anything, so repeating them is safe.
      if (response.status === 401 && !renewed) {
        renewed = true;
        await this.auth.token({ renew: true });
      } else if (response.status === 429) {
        const asked = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);
        const seconds = asked >= 0 ? asked : fallbackSeconds;
        if (!(asked >= 0)) fallbackSeconds = Math.min(fallbackSeconds * 2, 60);
        this.onWait(seconds);
        if (!signal?.aborted) await this.sleep(seconds * 1000, signal);
        this.onWait(0);
        if (signal?.aborted) throw new StoppedError();
      } else {
        throw new SpotifyError(
          MESSAGES[response.status]?.() ?? t('Spotify had a problem (error {status}). Wait a moment and try again.', { status: response.status }),
          response.status,
        );
      }
    }
  }
}
