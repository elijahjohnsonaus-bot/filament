// The FilaOz worker (Cloudflare, name: filament).
//  /                       the app, straight from public/ on main, so a push to main is live in a couple of minutes
//  /prices.json            shop prices, from the data branch. POST: our own job says which version is the newest
//  /history/<store>.json   what a store's prices used to be, from the same place
//  /ebay.json              eBay prices. GET for the app; POST only from this repo's own GitHub job. Kept in KV, never in the repo
//  /aliexpress.json        AliExpress prices, the same way
//  /alerts                 a phone's price alerts. They're kept in KV, under a hash of the phone's push address
//  /alerts/all, /send      for our own job (alerts.mjs): what the alerts are, and the messages to send
//  /ebay/account-deletion  the endpoint eBay makes every developer have (we keep no eBay user data, so it only acknowledges)
import { isPhone, push } from './push.js';

const REPO = 'elijahjohnsonaus-bot/filament';
const TYPES = { html: 'text/html;charset=utf-8', js: 'text/javascript;charset=utf-8', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', json: 'application/json', woff2: 'font/woff2', txt: 'text/plain;charset=utf-8' };
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
// Not a secret: eBay only uses it to check that the person filling in its form runs this address.
const EBAY_VERIFY = 'filaoz_ebay_account_deletion_check_0001';
const TTL = { ebay: 18 * 3600, aliexpress: 36 * 3600 }; // old listings expire by themselves. eBay insists on it
// The app is public, so there's a limit to what a stranger can have it keep.
const MOST_PHONES = 25;
const MOST_ALERTS = 20;

const sources = (branch, path) => [
  `https://raw.githubusercontent.com/${REPO}/${branch}/${path}`,
  `https://cdn.jsdelivr.net/gh/${REPO}@${branch}/${path}`, // backup if GitHub's raw host is busy
];

async function fromRepo(branch, path, ttl) {
  for (const url of sources(branch, path)) {
    try {
      const r = await fetch(url, { cf: { cacheTtlByStatus: { '200-299': ttl, '300-599': 0 }, cacheEverything: true } });
      if (r.ok) return r;
      await r.body?.cancel();
    } catch { /* try the next one */ }
  }
  return null;
}

// Pass a file on, or answer "nothing new" when the browser already has this exact version.
function send(req, r, type, age) {
  const headers = { ...SAFE, 'content-type': type, 'cache-control': `public, max-age=${age}` };
  const tag = (r.headers.get('etag') || '').replace(/^W\//, '');
  if (tag) headers.etag = `W/${tag}`;
  if (tag && (req.headers.get('if-none-match') || '').replace(/^W\//, '') === tag) { r.body?.cancel(); return new Response(null, { status: 304, headers }); }
  return new Response(r.body, { headers });
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// A GitHub Actions job can prove which repo and branch it runs for with a signed, short-lived token.
async function fromOurJob(req, name, now = Date.now() / 1000) {
  try {
    const [h, p, s] = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').split('.');
    const head = part(h);
    const claims = part(p);
    if (head.alg !== 'RS256' || claims.iss !== 'https://token.actions.githubusercontent.com' || claims.aud !== 'filaoz') return false;
    if (claims.repository !== REPO || claims.ref !== 'refs/heads/main' || !(claims.exp > now) || claims.nbf > now + 60) return false;
    if (claims.workflow_ref !== `${REPO}/.github/workflows/${name}.yml@refs/heads/main`) return false;
    const { keys } = await (await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', { cf: { cacheTtl: 3600, cacheEverything: true } })).json();
    const jwk = keys.find((k) => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(s), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}

async function market(req, env, name) {
  if (req.method === 'GET') {
    const body = await env.DATA.get(name);
    return new Response(body || '{"schema":2,"groups":[]}', { headers: { ...SAFE, 'content-type': TYPES.json, 'cache-control': 'public, max-age=120' } });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!(await fromOurJob(req, name))) return new Response('Not allowed', { status: 403 });
  const text = await req.text();
  if (text.length > 4e6) return new Response('Too big', { status: 413 });
  let j;
  try { j = JSON.parse(text); } catch { return new Response('Not JSON', { status: 400 }); }
  if (j.test === true) return new Response('test ok, nothing saved');
  if (j.schema !== 2 || !Array.isArray(j.groups) || !j.groups.length) return new Response('Unexpected shape', { status: 400 });
  await env.DATA.put(name, text, { expirationTtl: TTL[name] });
  return new Response(`saved ${j.groups.length} cards`);
}

// GitHub shows a changed file up to five minutes late, unless it's asked for by version. So after each scan our job says
// what the newest version is, and everybody gets the new prices within a minute.
async function fromData(env, file) {
  const ref = await env.DATA.get('ref').catch(() => null);
  return (ref && (await fromRepo(ref, file, 86400))) || fromRepo('data', file, 240);
}
async function newest(req, env) {
  if (!(await fromOurJob(req, 'alerts'))) return new Response('Not allowed', { status: 403 });
  const { ref } = await req.json().catch(() => ({}));
  if (!/^[0-9a-f]{40}$/.test(ref)) return new Response('Not a version', { status: 400 });
  if ((await env.DATA.get('ref')) !== ref) await env.DATA.put('ref', ref, { expirationTtl: 3 * 86400 });
  return new Response('ok');
}

// ------------------------------------------------------------------ price alerts

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...SAFE, 'content-type': TYPES.json, 'cache-control': 'no-store' } });
const idOf = async (sub) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint))).slice(0, 32);
const taken = (status) => status >= 200 && status < 300;
const forget = (env, id) => Promise.all([env.DATA.delete('alerts:' + id), env.DATA.delete('told:' + id)]);

// Keeps what an alert is made of (see the app) and nothing else.
function cleanAlert(a) {
  if (!a || !/^[a-z0-9]{1,16}$/.test(a.id) || typeof a.name !== 'string' || !a.name || a.name.length > 160) return null;
  if (a.at != null && !(a.at > 0 && a.at < 1000)) return null;
  if (a.id !== 'deals' && (!a.f || typeof a.f !== 'object' || Array.isArray(a.f) || JSON.stringify(a.f).length > 1500)) return null;
  const out = { id: a.id, name: a.name, made: new Date(Date.parse(a.made) || Date.now()).toISOString() };
  if (a.id === 'deals') return out;
  if (a.seen > 0) out.seen = a.seen;
  return { ...out, at: a.at ?? null, f: a.f };
}

// From a phone: { sub } asks for its alerts, { sub, list } replaces them (an empty list forgets the phone) and
// { sub, test: true } sends it a test. Its push address works like a password: only the phone and its push service have it.
async function phone(req, env, url) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!env.VAPID) return reply({ error: 'off' }, 503);
  const text = await req.text();
  if (text.length > 30000) return reply({ error: 'too big' }, 413);
  let j;
  try { j = JSON.parse(text); } catch { return reply({ error: 'not JSON' }, 400); }
  if (!isPhone(j?.sub)) return reply({ error: 'not a phone' }, 400);
  const sub = { endpoint: j.sub.endpoint, keys: { p256dh: j.sub.keys.p256dh, auth: j.sub.keys.auth } };
  const id = await idOf(sub);
  const old = await env.DATA.get('alerts:' + id, 'json');
  const send = (title, body) => push(sub, { title, body, open: url.origin + '/', tag: 'filaoz' }, { jwk: JSON.parse(env.VAPID), site: url.origin, ttl: 600 }).catch(() => 0);
  if (j.test) return old ? reply({ sent: await send('This is a test', "A price alert from FilaOz looks like this.") }) : reply({ error: 'unknown' }, 404);
  if (!j.list) return reply({ list: old?.list || [] });
  const list = Array.isArray(j.list) ? j.list.map(cleanAlert) : [null];
  if (list.length > MOST_ALERTS || list.includes(null)) return reply({ error: 'not a list of alerts' }, 400);
  if (!list.length) { await forget(env, id); return reply({ list }); }
  if (!old) {
    if ((await env.DATA.list({ prefix: 'alerts:' })).keys.length >= MOST_PHONES) return reply({ error: 'full' }, 429);
    // The first message also proves that this phone can really be reached.
    const status = await send('Alerts are on', 'FilaOz will tell you here when a price drops.');
    if (!taken(status)) return reply({ error: 'push', status }, 502);
  }
  await env.DATA.put('alerts:' + id, JSON.stringify({ sub, list }));
  return reply({ list });
}

// For our own job. It never gets to see a phone's push address, only the hash.
async function alertJob(req, env, url) {
  if (!(await fromOurJob(req, 'alerts'))) return new Response('Not allowed', { status: 403 });
  if (url.pathname === '/alerts/all') {
    const { keys } = await env.DATA.list({ prefix: 'alerts:' });
    return reply(await Promise.all(keys.map(async ({ name }) => {
      const id = name.slice(7);
      const [rec, told] = await Promise.all([env.DATA.get(name, 'json'), env.DATA.get('told:' + id, 'json')]);
      return { id, list: rec?.list || [], told: told || {} };
    })));
  }
  // { id, send: [{ id, title, body, open }], told }: what to say to one phone, and what it'll have been told after that
  const { id, send = [], told = {} } = await req.json().catch(() => ({}));
  const rec = /^[0-9a-f]{32}$/.test(id) && (await env.DATA.get('alerts:' + id, 'json'));
  if (!rec) return reply({ gone: true });
  const was = (await env.DATA.get('told:' + id, 'json')) || {};
  let sent = 0;
  for (const m of send.slice(0, 5)) {
    const status = await push(rec.sub, { title: m.title, body: m.body, open: `${url.origin}/${m.open || ''}`, tag: m.id }, { jwk: JSON.parse(env.VAPID), site: url.origin }).catch(() => 0);
    if (status === 404 || status === 410) { await forget(env, id); return reply({ gone: true, sent }); }
    if (taken(status)) sent++; else if (was[m.id]) told[m.id] = was[m.id]; else delete told[m.id]; // didn't get through, so next time it's still news
  }
  if (JSON.stringify(told) !== JSON.stringify(was)) await env.DATA.put('told:' + id, JSON.stringify(told));
  return reply({ sent });
}

async function accountDeletion(req, url) {
  if (req.method === 'POST') { await req.body?.cancel(); return new Response(null, { status: 200 }); }
  const code = url.searchParams.get('challenge_code');
  if (!code) return new Response('Missing challenge_code', { status: 400 });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code + EBAY_VERIFY + url.origin + url.pathname));
  return new Response(JSON.stringify({ challengeResponse: hex(digest) }), { headers: { 'content-type': TYPES.json } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const name = url.pathname.match(/^\/(ebay|aliexpress)\.json$/)?.[1];
    if (name) return market(req, env, name);
    if (url.pathname === '/ebay/account-deletion') return accountDeletion(req, url);
    if (url.pathname === '/alerts') return phone(req, env, url);
    if (req.method === 'POST' && /^\/alerts\/(all|send)$/.test(url.pathname)) return alertJob(req, env, url);
    if (req.method === 'POST' && url.pathname === '/prices.json') return newest(req, env);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    const data = url.pathname.match(/^\/(prices|history\/[a-z0-9-]+)\.json$/);
    if (data) {
      const r = await fromData(env, data[1] + '.json');
      if (!r) return reply({ error: 'not available right now' }, data[1] === 'prices' ? 503 : 404);
      return send(req, r, TYPES.json, 120);
    }

    const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const ext = path.split('.').pop();
    if (!/^[a-z0-9.-]+$/i.test(path) || !TYPES[ext] || ext === 'json') return new Response('Not found', { status: 404 });
    const r = await fromRepo('main', 'public/' + path, 90);
    if (!r) return new Response('Not found', { status: 404 });
    return send(req, r, TYPES[ext], ext === 'woff2' ? 2592000 : 60);
  },
};
