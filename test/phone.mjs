// A pretend phone for the tests: it has a push address and keys, and can read what's sent to it.
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';

// What a phone does with a message, written from the RFC and not from push.js.
const hmac = (key, ...data) => data.reduce((h, d) => h.update(d), createHmac('sha256', key)).digest();
function open(body, ecdh, auth) {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  const theirs = b.subarray(21, 21 + b[20]);
  const secret = hmac(hmac(auth, ecdh.computeSecret(theirs)), 'WebPush: info\0', ecdh.getPublicKey(), theirs, Buffer.from([1]));
  const prk = hmac(salt, secret);
  const d = createDecipheriv('aes-128-gcm', hmac(prk, 'Content-Encoding: aes128gcm\0\x01').subarray(0, 16), hmac(prk, 'Content-Encoding: nonce\0\x01').subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  const text = Buffer.concat([d.update(b.subarray(21 + b[20], -16)), d.final()]);
  assert.equal(text.at(-1), 2, 'one whole message');
  return text.subarray(0, -1).toString();
}
export function newPhone(endpoint = 'https://web.push.apple.com/' + randomBytes(20).toString('base64url')) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { sub: { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } }, read: (body) => JSON.parse(open(body, ecdh, auth)) };
}
