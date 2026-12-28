// Pinned songs and changes made by hand, on top of any sorting.

/** Finds the pinned songs in the current list. Pins whose song is gone are ignored. */
export function pinnedIndexes(songs, pins) {
  const taken = new Set();
  return pins.flatMap((key) => {
    const index = songs.findIndex((song, place) => song.key === key && !taken.has(place));
    if (index < 0) return [];
    taken.add(index);
    return [index];
  });
}

/** Puts the pinned songs first and keeps everything else in the given order. */
export function withPins(order, pinned) {
  const first = new Set(pinned);
  return [...pinned, ...order.filter((index) => !first.has(index))];
}

/** Moves one song by hand. Pinned songs stay among the pinned ones, and the others below them. */
export function moveByHand(order, from, to, pinnedCount) {
  const [low, high] = from < pinnedCount ? [0, pinnedCount - 1] : [pinnedCount, order.length - 1];
  const place = Math.min(high, Math.max(low, to));
  const next = [...order];
  next.splice(place, 0, ...next.splice(from, 1));
  return next;
}

/** Fisher-Yates shuffle, returned as a new list. */
export function shuffled(list, random = Math.random) {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** Remembers in this browser which songs are pinned in each playlist. */
export class PinStore {
  constructor(storage, userId) {
    this.storage = storage;
    this.prefix = `playlist-organizer:pins:${userId}:`;
  }

  load(playlistId) {
    try {
      const pins = JSON.parse(this.storage.getItem(this.prefix + playlistId));
      return Array.isArray(pins) ? pins : [];
    } catch {
      return [];
    }
  }

  save(playlistId, pins) {
    if (pins.length) this.storage.setItem(this.prefix + playlistId, JSON.stringify(pins));
    else this.storage.removeItem(this.prefix + playlistId);
  }
}
