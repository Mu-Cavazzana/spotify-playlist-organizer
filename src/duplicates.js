// Finds songs that appear more than once. It only reports them.

const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/**
 * Returns groups of places (0-based). `exact` groups repeat the same Spotify track;
 * the others share title and artist but are different releases.
 */
export function findDuplicates(songs) {
  const groups = new Map();
  songs.forEach((song, place) => {
    if (!song.title) return;
    const name = song.artist ? `${plain(song.title)}|${plain(song.artist)}` : song.uri;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(place);
  });
  return [...groups.values()].filter((places) => places.length > 1).map((places) => ({
    places,
    exact: new Set(places.map((place) => songs[place].uri)).size === 1,
  }));
}
