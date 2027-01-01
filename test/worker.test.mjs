import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import worker from '../worker.js';
import { newPhone } from './phone.mjs';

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
  'https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/data/history/sunlu.json': '{"from":1,"v":{}}',
  'https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/main/public/sw.js': '// hi',
};
const pushed = []; // what the push services were given
let answer = 201; // and what they say
const realFetch = globalThis.fetch;
test.before(() => { globalThis.fetch = async (u, init) => (init?.method === 'POST' ? (pushed.push({ to: u, body: init.body }), new Response(null, { status: answer })) : String(u).includes('jwks') ? Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) : files[u] ? new Response(files[u], { headers: { etag: '"abc"' } }) : new Response('no', { status: 404 })); });
test.after(() => { globalThis.fetch = realFetch; });
const VAPID = JSON.stringify(generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }));
const env = () => {
  const kv = new Map();
  const DATA = { get: async (k, as) => { const v = kv.get(k) ?? null; return v && as === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) };
  return { kv, DATA, VAPID };
};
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

// ------------------------------------------------------------------ price alerts

const ours = { workflow_ref: 'elijahjohnsonaus-bot/filament/.github/workflows/alerts.yml@refs/heads/main' };
const job = (path, body, e, claims = ours) => call(path, { method: 'POST', headers: { authorization: 'Bearer ' + pass(claims) }, body: JSON.stringify(body) }, e);
const from = (body, e) => call('/alerts', { method: 'POST', body: JSON.stringify(body) }, e);
const alert = (x) => ({ id: 'a1', name: 'PETG, Black', at: 15, f: { m: ['PETG'], col: 'K', rolls: 1 }, made: '2027-01-02T00:00:00.000Z', ...x });

test('a phone sets alerts, hears that they are on, and gets its list back', async () => {
  const e = env();
  const me = newPhone();
  pushed.length = 0;
  const r = await from({ sub: me.sub, list: [alert({ extra: 'x' }), { id: 'deals', name: 'New deals', made: '2027-01-02T00:00:00.000Z' }] }, e);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).list, [alert(), { id: 'deals', name: 'New deals', made: '2027-01-02T00:00:00.000Z' }]);
  assert.deepEqual([pushed.length, pushed[0].to, me.read(pushed[0].body).notification.title], [1, me.sub.endpoint, 'Alerts are on']);
  assert.equal(me.read(pushed[0].body).notification.navigate, 'https://filament.example.workers.dev/');
  assert.equal((await from({ sub: me.sub, list: [alert({ at: 14 })] }, e)).status, 200);
  assert.equal(pushed.length, 1, 'only says so once');
  assert.deepEqual((await (await from({ sub: me.sub }, e)).json()).list.map((a) => a.at), [14]);
  assert.deepEqual((await (await from({ sub: newPhone().sub }, e)).json()).list, []);
  assert.equal((await (await from({ sub: me.sub, test: true }, e)).json()).sent, 201);
  assert.equal(me.read(pushed[1].body).notification.title, 'This is a test');
  assert.equal((await from({ sub: newPhone().sub, test: true }, e)).status, 404);
  await from({ sub: me.sub, list: [] }, e);
  assert.equal(e.kv.size, 0, 'deleting the last alert forgets the phone');
});

test('keeps nothing for a phone that cannot be reached, or for anything that is not one', async () => {
  const e = env();
  const { sub } = newPhone();
  answer = 403;
  const r = await from({ sub, list: [alert()] }, e);
  assert.deepEqual([r.status, await r.json()], [502, { error: 'push', status: 403 }]);
  answer = 201;
  pushed.length = 0;
  for (const body of [{}, { list: [alert()] }, { sub: { ...sub, endpoint: 'https://example.com/x' }, list: [alert()] }, { sub, list: 'x' }, { sub, list: [alert({ id: '../x' })] }, { sub, list: [alert({ name: '' })] }, { sub, list: [alert({ at: 'cheap' })] },
    { sub, list: [alert({ f: undefined })] }, { sub, list: [alert({ f: { q: 'x'.repeat(2000) } })] }, { sub, list: Array(21).fill(alert()) }]) assert.equal((await from(body, e)).status, 400, JSON.stringify(body).slice(0, 80));
  assert.equal((await call('/alerts', { method: 'POST', body: 'x'.repeat(40000) }, e)).status, 413);
  assert.equal((await call('/alerts', {}, e)).status, 405);
  assert.deepEqual([e.kv.size, pushed.length], [0, 0]);
  assert.equal((await from({ sub, list: [alert()] }, { ...e, VAPID: undefined })).status, 503);
  for (let i = 0; i < 25; i++) assert.equal((await from({ sub: newPhone().sub, list: [alert()] }, e)).status, 200);
  assert.equal((await from({ sub, list: [alert()] }, e)).status, 429, 'full');
});

test('only our own alerts job sees the alerts and sends messages, and it never sees an address', async () => {
  const e = env();
  const me = newPhone();
  await from({ sub: me.sub, list: [alert()] }, e);
  for (const path of ['/alerts/all', '/alerts/send', '/prices.json']) for (const claims of [{}, { ...ours, ref: 'refs/heads/x' }, { ...ours, repository: 'someone/else' }]) assert.equal((await job(path, {}, e, claims)).status, 403, path);
  assert.equal((await call('/alerts/all', {}, e)).status, 404);
  const text = await (await job('/alerts/all', {}, e)).text();
  assert.ok(!text.includes('push.apple.com') && !text.includes(me.sub.keys.auth));
  const [{ id, list, told }] = JSON.parse(text);
  assert.deepEqual([list, told], [[alert()], {}]);
  pushed.length = 0;
  const send = [{ id: 'a1', title: '$14.66 per kg: PETG, Black', body: 'Sovol PETG at Sovol.', open: '?show=x' }];
  assert.deepEqual(await (await job('/alerts/send', { id, send, told: { a1: { pk: 14.66 } } }, e)).json(), { sent: 1 });
  const { notification: n } = me.read(pushed[0].body);
  assert.deepEqual([n.title, n.navigate, n.tag], ['$14.66 per kg: PETG, Black', 'https://filament.example.workers.dev/?show=x', 'a1']);
  assert.deepEqual(JSON.parse(await (await job('/alerts/all', {}, e)).text())[0].told, { a1: { pk: 14.66 } });

  answer = 500; // a hiccup at the push service: remember nothing, so it's tried again
  assert.deepEqual(await (await job('/alerts/send', { id, send, told: { a1: { pk: 12 } } }, e)).json(), { sent: 0 });
  assert.deepEqual(JSON.parse(e.kv.get('told:' + id)), { a1: { pk: 14.66 } });
  answer = 410; // the app was deleted
  assert.deepEqual(await (await job('/alerts/send', { id, send, told: {} }, e)).json(), { gone: true, sent: 0 });
  assert.equal(e.kv.size, 0);
  answer = 201;
  assert.deepEqual(await (await job('/alerts/send', { id, send, told: {} }, e)).json(), { gone: true });
  assert.deepEqual(await (await job('/alerts/send', { id: 'nope', send, told: {} }, e)).json(), { gone: true });
});

test('serves new prices as soon as the job says they are there', async () => {
  const e = env();
  const ref = 'ab'.repeat(20);
  files[`https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/${ref}/prices.json`] = '{"schema":2,"new":1}';
  assert.equal(await (await call('/prices.json', {}, e)).text(), '{"schema":2}');
  for (const bad of [{}, { ref: 'main' }, { ref: '../x' }]) assert.equal((await job('/prices.json', bad, e)).status, 400);
  assert.equal(await (await job('/prices.json', { ref }, e)).text(), 'ok');
  assert.equal(await (await call('/prices.json', {}, e)).text(), '{"schema":2,"new":1}');
  assert.equal(await (await call('/history/sunlu.json', {}, e)).text(), '{"from":1,"v":{}}', "falls back to the branch when that version isn't there");
  assert.equal((await call('/history/nope.json', {}, e)).status, 404);
  assert.equal((await call('/history/../prices.json', {}, e)).status, 200);
  for (const p of ['/history/Sunlu.json', '/history/a/b.json', '/history/']) assert.equal((await call(p, {}, e)).status, 404, p);
  assert.equal((await call('/sw.js', {}, e)).headers.get('content-type'), 'text/javascript;charset=utf-8');
  const broken = { ...e, DATA: { ...e.DATA, get: async () => { throw new Error('KV is busy'); } } };
  assert.equal(await (await call('/prices.json', {}, broken)).text(), '{"schema":2}');
});
