// Sorting rules. Every function returns the song indexes in their new order
// and never changes the list it receives.

import { shuffled } from './arrange.js';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const time = (song) => {
  const value = Date.parse(song.addedAt ?? '');
  return Number.isNaN(value) ? -Infinity : value; // very old playlists have no dates
};

const byNumber = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const known = (value) => value !== null && value !== undefined && value !== '';

/** Songs without the detail go last, whatever the direction. */
const byDetail = (field, compare) => (a, b) => {
  if (!known(a[field]) || !known(b[field])) return Number(!known(a[field])) - Number(!known(b[field]));
  return compare(a[field], b[field]);
};

export const SORTS = {
  newest: { label: 'Newest first', compare: (a, b) => byNumber(time(b), time(a)) },
  oldest: { label: 'Oldest first', compare: (a, b) => byNumber(time(a), time(b)) },
  title: { label: 'Title A–Z', compare: byDetail('title', collator.compare) },
  artist: { label: 'Artist A–Z', compare: byDetail('artist', collator.compare) },
  album: { label: 'Album A–Z', compare: byDetail('album', collator.compare) },
  // Spotify may know only the year or month, and those texts still compare correctly.
  release: { label: 'Latest releases', compare: byDetail('released', (a, b) => byNumber(b, a)) },
  shortest: { label: 'Shortest first', compare: byDetail('duration', byNumber) },
  shuffle: { label: 'Shuffle', compare: null },
};

/** Array.prototype.sort is stable, so ties keep their current relative order. */
export function sortedIndexes(songs, sortId) {
  const { compare } = SORTS[sortId];
  const indexes = songs.map((_, index) => index);
  if (!compare) return shuffled(indexes);
  return indexes.sort((a, b) => compare(songs[a], songs[b]));
}
