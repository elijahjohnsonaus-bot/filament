import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { b64u, encrypt, isPhone, login, publicKey, push, unb64u } from '../push.js';
import { newPhone } from './phone.mjs';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });

test('encrypts the way the standard does (the worked example in RFC 8291)', async () => {
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const xy = unb64u(pub);
  const pair = {
    publicKey: await crypto.subtle.importKey('raw', xy, CURVE, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(xy.slice(1, 33)), y: b64u(xy.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, CURVE, false, ['deriveBits']),
  };
  const body = await encrypt('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), pair });
  assert.equal(b64u(body), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

test('signs in to the push service as FilaOz', async () => {
  const now = Date.parse('2027-01-05T00:00:00Z');
  const head = await login('https://web.push.apple.com/QGuXc', jwk, 'https://filament.example.workers.dev', now);
  const [, text, sig, k] = head.match(/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/);
  assert.equal(k, publicKey(jwk));
  assert.equal(unb64u(k).length, 65);
  assert.ok(verify('sha256', Buffer.from(text), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  assert.deepEqual(JSON.parse(Buffer.from(text.split('.')[1], 'base64url')), { aud: 'https://web.push.apple.com', exp: now / 1000 + 43200, sub: 'https://filament.example.workers.dev' });
});

test('a phone can read its message, accents and dollar signs included', async () => {
  const phone = newPhone();
  const real = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, ...init }; return new Response(null, { status: 201 }); };
  try { assert.equal(await push(phone.sub, { title: '$14.66 per kg: “crème” PLA', body: 'x'.repeat(600), open: 'https://filament.example.workers.dev/?show=1', tag: 'a1' }, { jwk, site: 'https://filament.example.workers.dev' }), 201); } finally { globalThis.fetch = real; }
  assert.equal(sent.url, phone.sub.endpoint);
  assert.deepEqual([sent.method, sent.headers.ttl, sent.headers['content-encoding']], ['POST', '86400', 'aes128gcm']);
  assert.ok(sent.body.length < 4096, 'push services refuse anything bigger');
  const got = phone.read(sent.body);
  assert.equal(got.web_push, 8030);
  assert.deepEqual(got.notification, { title: '$14.66 per kg: “crème” PLA', body: 'x'.repeat(600), navigate: 'https://filament.example.workers.dev/?show=1', lang: 'en-AU', dir: 'ltr', tag: 'a1' });
});

test("only takes addresses at the browsers' own push services", () => {
  const { sub } = newPhone();
  const at = (endpoint) => isPhone({ ...sub, endpoint });
  for (const u of ['https://web.push.apple.com/x', 'https://fcm.googleapis.com/fcm/send/x', 'https://jmt17.google.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-sg2p.notify.windows.com/w/?token=x']) assert.ok(at(u), u);
  for (const u of ['http://web.push.apple.com/x', 'https://push.apple.com.evil.example/x', 'https://evilpush.apple.com/x', 'https://web.push.apple.com:8443/x', 'https://example.com/', 'nope', undefined]) assert.ok(!at(u), u);
  assert.ok(!isPhone({ endpoint: sub.endpoint }));
  assert.ok(!isPhone({ endpoint: sub.endpoint, keys: { ...sub.keys, auth: 'AAAA' } }));
  assert.ok(!isPhone({ endpoint: sub.endpoint, keys: { ...sub.keys, p256dh: sub.keys.auth } }));
  assert.ok(!isPhone(null));
});
