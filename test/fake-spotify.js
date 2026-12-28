// A small in-memory Spotify that answers the same requests as the real one.

export const song = (id, addedAt, extra = {}) => ({
  added_at: addedAt,
  added_by: { id: 'dj' },
  is_local: false,
  item: { uri: `spotify:track:${id}`, name: `Song ${id}`, type: 'track', artists: [{ name: `Artist ${id}` }] },
  ...extra,
});

const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });

export class FakeSpotify {
  constructor(items = [], playlists = []) {
    this.items = items;
    this.playlists = playlists;
    this.version = 1;
    this.requests = [];
    this.moves = 0;
    /** Tests can return a Response, or throw, to replace the normal answer. */
    this.intercept = () => undefined;
    this.staleReads = 0;
    this.previous = items;
  }

  fetch = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url);
    const request = {
      method: options.method ?? 'GET', path: pathname.replace('/v1', ''), query: searchParams,
      body: options.body && JSON.parse(options.body), headers: options.headers,
    };
    this.requests.push(request);
    const replaced = await this.intercept(request, this);
    if (replaced) return replaced;

    if (request.path === '/me') return reply(200, { id: 'dj', display_name: 'DJ' });
    if (request.path === '/me/playlists') return this.#page(this.playlists, searchParams);
    if (request.method === 'PUT' && request.path.endsWith('/items')) return this.#move(request.body);
    if (request.method === 'GET' && request.path.endsWith('/items')) {
      const stale = this.staleReads > 0;
      if (stale) this.staleReads -= 1;
      return this.#page(stale ? this.previous : this.items, searchParams);
    }
    // As observed in the real API, this differs from what a move returns.
    if (request.method === 'GET') return reply(200, { snapshot_id: `read-${this.version}` });
    return reply(405, {});
  };

  #page(list, query) {
    const offset = Number(query.get('offset') ?? 0);
    return reply(200, { total: list.length, items: list.slice(offset, offset + Number(query.get('limit'))) });
  }

  #move(body) {
    if ('uris' in body) throw new Error('A move must never send uris: it would replace the playlist.');
    const { range_start: start, range_length: length, insert_before: before } = body;
    const valid = start >= 0 && length >= 1 && start + length <= this.items.length && before >= 0 && before <= this.items.length;
    if (!valid || !body.snapshot_id) return reply(400, {});
    this.previous = this.items;
    const rest = [...this.items];
    const block = rest.splice(start, length);
    rest.splice(before > start ? before - length : before, 0, ...block);
    this.items = rest;
    this.version += 1;
    this.moves += 1;
    return reply(200, { snapshot_id: `moved-${this.version}` });
  }
}

export class MemoryStorage {
  data = new Map();

  getItem(key) { return this.data.get(key) ?? null; }

  setItem(key, value) { this.data.set(key, String(value)); }

  removeItem(key) { this.data.delete(key); }
}
