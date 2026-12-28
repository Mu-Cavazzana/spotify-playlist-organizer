// Finds playlists by name, ignoring case, accents and word order.

const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function searchPlaylists(playlists, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return playlists.filter(({ name }) => {
    const text = plain(name);
    return words.every((word) => text.includes(word));
  });
}
