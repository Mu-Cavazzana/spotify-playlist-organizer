// Sorting rules. Every function returns the song indexes in their new order
// and never changes the list it receives.

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

const time = (song) => {
  const value = Date.parse(song.addedAt ?? '');
  return Number.isNaN(value) ? -Infinity : value; // very old playlists have no dates
};

const byText = (field) => (a, b) => {
  // Songs that Spotify returns without details go last.
  if (!a[field] || !b[field]) return Number(!a[field]) - Number(!b[field]);
  return collator.compare(a[field], b[field]);
};

const byNumber = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const SORTS = {
  newest: { label: 'Newest first', compare: (a, b) => byNumber(time(b), time(a)) },
  oldest: { label: 'Oldest first', compare: (a, b) => byNumber(time(a), time(b)) },
  title: { label: 'Title A–Z', compare: byText('title') },
  artist: { label: 'Artist A–Z', compare: byText('artist') },
};

/** Array.prototype.sort is stable, so ties keep their current relative order. */
export function sortedIndexes(songs, sortId) {
  const { compare } = SORTS[sortId];
  return songs.map((_, index) => index).sort((a, b) => compare(songs[a], songs[b]));
}
