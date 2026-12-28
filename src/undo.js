// Remembers, in this browser, the order a playlist had before the last change.

const PREFIX = 'playlist-organizer:undo:';

export const sameOrder = (a, b) => a.length === b.length && a.every((key, index) => key === b[index]);

/** Matches repeated songs one by one, so duplicates never get lost or mixed up. */
export function indexesIn(keys, reference) {
  const places = new Map();
  reference.forEach((key, index) => {
    if (!places.has(key)) places.set(key, []);
    places.get(key).push(index);
  });
  for (const list of places.values()) list.reverse();
  const indexes = keys.map((key) => places.get(key)?.pop());
  return keys.length === reference.length && !indexes.includes(undefined) ? indexes : null;
}

export class UndoStore {
  constructor(storage, userId) {
    this.storage = storage;
    this.prefix = `${PREFIX}${userId}:`;
  }

  /**
   * `original` is the list of song keys to go back to. `states` are the orders the
   * playlist may be in now, as indexes into `original`: the last confirmed order
   * and, while a move is being sent, the order right after it.
   */
  save(playlistId, { original, states, finished }) {
    this.storage.setItem(this.prefix + playlistId, JSON.stringify({ original, states, finished }));
  }

  load(playlistId) {
    try {
      return JSON.parse(this.storage.getItem(this.prefix + playlistId));
    } catch {
      return null;
    }
  }

  clear(playlistId) {
    this.storage.removeItem(this.prefix + playlistId);
  }

  /** The saved record, only if the playlist is still exactly as this app left it. */
  matching(playlistId, songs) {
    const record = this.load(playlistId);
    if (!record) return null;
    const keys = songs.map((song) => song.key);
    const untouched = record.states.some((state) => state.length === keys.length
      && state.every((index, position) => record.original[index] === keys[position]));
    return untouched ? record : null;
  }
}
