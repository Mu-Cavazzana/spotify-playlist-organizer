// Login with Authorization Code + PKCE. There is no client secret anywhere.

import { t } from './i18n.js';

const ACCOUNTS = 'https://accounts.spotify.com';
export const SCOPES = ['playlist-read-private', 'playlist-modify-public', 'playlist-modify-private'];

const PENDING = 'playlist-organizer:login';
const SESSION = 'playlist-organizer:session';

export class AuthError extends Error {
  name = 'AuthError';
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

export async function challengeFor(verifier) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(hash));
}

export class Auth {
  #refreshing = null;

  /**
   * `storage` is sessionStorage in the app: tokens disappear when the tab closes.
   */
  constructor({ clientId, redirectUri, storage, fetch = globalThis.fetch.bind(globalThis), now = Date.now }) {
    Object.assign(this, { clientId, redirectUri, storage, fetch, now });
  }

  get signedIn() {
    return this.#session() !== null;
  }

  signOut() {
    this.storage.removeItem(SESSION);
  }

  /** Prepares a login and returns the Spotify address to open. */
  async loginUrl() {
    const verifier = randomText();
    const state = randomText();
    const challenge = await challengeFor(verifier);
    this.storage.setItem(PENDING, JSON.stringify({ verifier, state }));
    return `${ACCOUNTS}/authorize?${new URLSearchParams({
      client_id: this.clientId,
      response_type: 'code',
      redirect_uri: this.redirectUri,
      scope: SCOPES.join(' '),
      state,
      code_challenge_method: 'S256',
      code_challenge: challenge,
    })}`;
  }

  /** Finishes the login with the parameters Spotify added to the address. */
  async finishLogin(params) {
    const pending = JSON.parse(this.storage.getItem(PENDING) ?? 'null');
    this.storage.removeItem(PENDING);
    if (!pending || params.get('state') !== pending.state) {
      throw new AuthError(t('This login could not be verified. Sign in again from this page.'));
    }
    if (params.get('error') === 'access_denied') {
      throw new AuthError(t('Access was not granted. Sign in again and accept the permissions to continue.'));
    }
    if (!params.get('code')) {
      throw new AuthError(t('Spotify did not complete the login ({reason}). Sign in again.', { reason: params.get('error') ?? 'no code' }));
    }
    const response = await this.#requestToken({
      grant_type: 'authorization_code',
      code: params.get('code'),
      redirect_uri: this.redirectUri,
      code_verifier: pending.verifier,
    });
    if (!response.ok) {
      throw new AuthError(t('Spotify refused the login. Check that the Client ID and the redirect URI match your app in the Spotify dashboard, then sign in again.'));
    }
    this.#save(await response.json());
  }

  /** Returns a valid access token, renewing it when it is about to expire. */
  async token({ renew = false } = {}) {
    const session = this.#session();
    if (!session) throw new AuthError(t('Your session ended. Sign in again.'));
    if (!renew && session.expiresAt - this.now() > 60_000) return session.accessToken;
    // Simultaneous requests share one renewal, because a refresh token may work only once.
    this.#refreshing ??= this.#refresh(session).finally(() => { this.#refreshing = null; });
    return this.#refreshing;
  }

  async #refresh(session) {
    const response = await this.#requestToken({ grant_type: 'refresh_token', refresh_token: session.refreshToken });
    if (response.ok) return this.#save(await response.json(), session.refreshToken);
    const { error } = await response.json().catch(() => ({}));
    if (error === 'invalid_grant') {
      this.signOut();
      throw new AuthError(t('Your session expired. Sign in again.'));
    }
    throw new AuthError(t('Spotify could not renew your session right now. Wait a moment and try again.'));
  }

  async #requestToken(fields) {
    try {
      return await this.fetch(`${ACCOUNTS}/api/token`, {
        method: 'POST',
        body: new URLSearchParams({ client_id: this.clientId, ...fields }),
      });
    } catch {
      throw new AuthError(t('Could not reach Spotify. Check your connection and try again.'));
    }
  }

  #save(data, previousRefreshToken) {
    this.storage.setItem(SESSION, JSON.stringify({
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? previousRefreshToken,
      expiresAt: this.now() + data.expires_in * 1000,
    }));
    return data.access_token;
  }

  #session() {
    return JSON.parse(this.storage.getItem(SESSION) ?? 'null');
  }
}
