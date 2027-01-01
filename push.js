// Phone notifications, sent by the Worker itself with nothing but WebCrypto. A phone that turns alerts on gives the app
// an address at its own push service (Apple's for an iPhone, Google's for most others) and two keys. Every message is
// signed, so that service knows it's from FilaOz (RFC 8292), and encrypted, so only that phone can read it (RFC 8291).

const enc = new TextEncoder();
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' };

export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// The half of the key pair that phones get to see, worked out from the half they don't.
export const publicKey = (jwk) => b64u(join(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y)));

// Proof that a message comes from this site, good for twelve hours at that one push service.
export async function login(endpoint, jwk, site, now = Date.now()) {
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d }, SIGN, false, ['sign']);
  return `vapid t=${text}.${b64u(await crypto.subtle.sign(SIGN, key, enc.encode(text)))}, k=${publicKey(jwk)}`;
}

async function hkdf(salt, secret, info, bytes) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: typeof info === 'string' ? enc.encode(info) : info }, key, bytes * 8));
}

// Encrypts a message for the phone with these keys. The salt and the one-off key pair are only ever passed in by a test.
export async function encrypt(text, keys, { salt = crypto.getRandomValues(new Uint8Array(16)), pair } = {}) {
  const theirs = unb64u(keys.p256dh);
  const own = pair || (await crypto.subtle.generateKey(CURVE, true, ['deriveBits']));
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, CURVE, false, []) }, own.privateKey, 256));
  const secret = await hkdf(unb64u(keys.auth), shared, join(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, 'Content-Encoding: aes128gcm\0', 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, secret, 'Content-Encoding: nonce\0', 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(enc.encode(text), new Uint8Array([2])))); // the 2 marks the end of the message
  const head = new Uint8Array(21);
  head.set(salt);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = ours.length;
  return join(head, ours, sealed);
}

// The push services that browsers use. Anything else isn't a phone.
const SERVICE = /(?:^|\.)(?:push\.apple\.com|fcm\.googleapis\.com|jmt17\.google\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function isPhone(sub) {
  try {
    const u = new URL(sub.endpoint);
    const key = unb64u(sub.keys.p256dh);
    return sub.endpoint.length < 1500 && u.protocol === 'https:' && !u.port && SERVICE.test(u.hostname) && key.length === 65 && key[0] === 4 && unb64u(sub.keys.auth).length === 16;
  } catch { return false; }
}

// Sends one message and returns the push service's answer: 201 is taken, 404 and 410 mean the phone is gone for good.
// The message is in the format newer iPhones show by themselves (Declarative Web Push). Everything else gets the same
// words through the app's sw.js.
export async function push(sub, { title, body, open, tag }, { jwk, site, ttl = 86400 }) {
  const message = { web_push: 8030, notification: { title, body, navigate: open, lang: 'en-AU', dir: 'ltr', ...(tag && { tag }) } };
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { authorization: await login(sub.endpoint, jwk, site), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' },
    body: await encrypt(JSON.stringify(message), sub.keys),
  });
  if (!res.ok) console.log(JSON.stringify({ push: res.status, at: new URL(sub.endpoint).hostname, said: (await res.text()).slice(0, 300) }));
  else await res.body?.cancel();
  return res.status;
}
