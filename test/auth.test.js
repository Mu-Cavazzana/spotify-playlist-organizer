import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryStorage } from './fake-spotify.js';
import { Auth, challengeFor, SCOPES } from '../src/auth.js';

const answer = (status, body) => async () => new Response(JSON.stringify(body), { status });
const tokens = { access_token: 'one', refresh_token: 'r1', expires_in: 3600 };

function setup(fetch) {
  const clock = { now: 0 };
  const auth = new Auth({
    clientId: 'client', redirectUri: 'http://127.0.0.1:5500/', storage: new MemoryStorage(), fetch, now: () => clock.now,
  });
  return { auth, clock };
}

async function signIn(auth) {
  const state = new URL(await auth.loginUrl()).searchParams.get('state');
  await auth.finishLogin(new URLSearchParams({ code: 'c', state }));
}

test('the PKCE challenge matches the example in RFC 7636', async () => {
  assert.equal(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});

test('the login asks only for the needed permissions and never sends a secret', async () => {
  let body;
  const { auth } = setup(async (url, options) => { body = options.body; return answer(200, tokens)(); });
  const { searchParams } = new URL(await auth.loginUrl());
  assert.equal(searchParams.get('scope'), SCOPES.join(' '));
  assert.equal(searchParams.get('code_challenge_method'), 'S256');
  await auth.finishLogin(new URLSearchParams({ code: 'c', state: searchParams.get('state') }));
  assert.equal(await challengeFor(body.get('code_verifier')), searchParams.get('code_challenge'));
  assert.equal(body.has('client_secret'), false);
  assert.equal(await auth.token(), 'one');
});

test('a login with the wrong state is refused', async () => {
  const { auth } = setup(answer(200, tokens));
  await auth.loginUrl();
  await assert.rejects(auth.finishLogin(new URLSearchParams({ code: 'c', state: 'forged' })), /could not be verified/);
  assert.equal(auth.signedIn, false);
});

test('an old token is renewed once, and a new refresh token replaces the old one', async () => {
  const sent = [];
  const { auth, clock } = setup(async (url, { body }) => {
    sent.push(body.get('refresh_token'));
    return answer(200, sent.length === 1 ? tokens : { access_token: `t${sent.length}`, refresh_token: 'r2', expires_in: 3600 })();
  });
  await signIn(auth);
  clock.now = 3_590_000;
  assert.deepEqual(await Promise.all([auth.token(), auth.token()]), ['t2', 't2']);
  clock.now = 9_000_000;
  await auth.token();
  assert.deepEqual(sent, [null, 'r1', 'r2']);
});

test('an expired session signs out, a temporary failure does not', async () => {
  let next = answer(200, tokens);
  const { auth, clock } = setup((...args) => next(...args));
  await signIn(auth);
  clock.now = 4_000_000;
  next = answer(503, {});
  await assert.rejects(auth.token(), /right now/);
  assert.equal(auth.signedIn, true);
  next = answer(400, { error: 'invalid_grant' });
  await assert.rejects(auth.token(), /expired/);
  assert.equal(auth.signedIn, false);
});
