import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import worker from '../worker.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const pass = (claims = {}, key = privateKey) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: 'https://token.actions.githubusercontent.com', aud: 'filaoz', repository: 'elijahjohnsonaus-bot/filament', ref: 'refs/heads/main',
    workflow_ref: 'elijahjohnsonaus-bot/filament/.github/workflows/ebay.yml@refs/heads/main', nbf: now - 10, exp: now + 300, ...claims })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
};
const files = {
  'https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/main/public/index.html': '<h1>app</h1>',
  'https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/data/prices.json': '{"schema":2}',
};
const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u) => (String(u).includes('jwks') ? Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) : files[u] ? new Response(files[u], { headers: { etag: '"abc"' } }) : new Response('no', { status: 404 })); });
test.after(() => { globalThis.fetch = realFetch; });
const env = () => { const kv = new Map(); return { kv, DATA: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } }; };
const call = (path, init, e = env()) => worker.fetch(new Request('https://filament.example.workers.dev' + path, init), e);

test('serves the app and the prices, and says so when nothing changed', async () => {
  assert.equal(await (await call('/')).text(), '<h1>app</h1>');
  const r = await call('/prices.json');
  assert.equal(r.headers.get('content-type'), 'application/json');
  assert.equal((await call('/prices.json', { headers: { 'if-none-match': r.headers.get('etag') } })).status, 304);
  for (const p of ['/nope.html', '/../worker.js', '/data.json', '/stores/x.mjs']) assert.equal((await call(p)).status, 404, p);
});

test("only this repo's own eBay job can save eBay prices", async () => {
  const e = env();
  const post = (token, body) => call('/ebay.json', { method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body) }, e);
  const good = { schema: 2, groups: [{ t: 'PLA' }] };
  assert.equal((await post(null, good)).status, 403);
  assert.equal((await post('junk', good)).status, 403);
  assert.equal((await post(pass({}, other.privateKey), good)).status, 403);
  for (const claims of [{ repository: 'someone/else' }, { ref: 'refs/heads/x' }, { aud: 'other' }, { exp: 1 }, { workflow_ref: 'elijahjohnsonaus-bot/filament/.github/workflows/scan.yml@refs/heads/main' }]) assert.equal((await post(pass(claims), good)).status, 403, JSON.stringify(claims));
  assert.equal(e.kv.size, 0);
  assert.equal(await (await post(pass(), { test: true })).text(), 'test ok, nothing saved');
  assert.equal(e.kv.size, 0);
  assert.equal((await post(pass(), { schema: 2, groups: [] })).status, 400);
  assert.equal((await post(pass(), good)).status, 200);
  assert.deepEqual(await (await call('/ebay.json', {}, e)).json(), good);
});

test("AliExpress prices are kept apart from eBay's, and each only takes its own job's word", async () => {
  const e = env();
  const mine = { workflow_ref: 'elijahjohnsonaus-bot/filament/.github/workflows/aliexpress.yml@refs/heads/main' };
  const post = (path, claims) => call(path, { method: 'POST', headers: { authorization: 'Bearer ' + pass(claims) }, body: JSON.stringify({ schema: 2, groups: [{ t: path }] }) }, e);
  assert.deepEqual([(await post('/aliexpress.json', {})).status, (await post('/ebay.json', mine)).status, e.kv.size], [403, 403, 0]);
  assert.deepEqual([(await post('/aliexpress.json', mine)).status, (await post('/ebay.json', {})).status], [200, 200]);
  for (const p of ['/aliexpress.json', '/ebay.json']) assert.equal((await (await call(p, {}, e)).json()).groups[0].t, p);
  assert.equal((await call('/temu.json', {}, e)).status, 404);
});

test("answers eBay's account deletion check", async () => {
  const r = await call('/ebay/account-deletion?challenge_code=abc123');
  const want = createHash('sha256').update('abc123' + 'filaoz_ebay_account_deletion_check_0001' + 'https://filament.example.workers.dev/ebay/account-deletion').digest('hex');
  assert.deepEqual(await r.json(), { challengeResponse: want });
  assert.equal((await call('/ebay/account-deletion', { method: 'POST', body: '{}' })).status, 200);
  assert.equal((await call('/ebay/account-deletion')).status, 400);
});
