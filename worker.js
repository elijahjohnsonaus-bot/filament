// The FilaOz worker (Cloudflare, name: filament).
//  /                       the app, straight from public/ on main, so a push to main is live in a couple of minutes
//  /prices.json            shop prices, from the data branch
//  /ebay.json              eBay prices. GET for the app; POST only from this repo's own GitHub job. Kept in KV, never in the repo
//  /aliexpress.json        AliExpress prices, the same way
//  /ebay/account-deletion  the endpoint eBay makes every developer have (we keep no eBay user data, so it only acknowledges)
const REPO = 'elijahjohnsonaus-bot/filament';
const TYPES = { html: 'text/html;charset=utf-8', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', json: 'application/json', woff2: 'font/woff2', txt: 'text/plain;charset=utf-8' };
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
// Not a secret: eBay only uses it to check that the person filling in its form runs this address.
const EBAY_VERIFY = 'filaoz_ebay_account_deletion_check_0001';
const TTL = { ebay: 18 * 3600, aliexpress: 36 * 3600 }; // old listings expire by themselves. eBay insists on it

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
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

    if (url.pathname === '/prices.json') {
      const r = await fromRepo('data', 'prices.json', 240);
      if (!r) return new Response('{"error":"prices are not available right now"}', { status: 503, headers: { 'content-type': TYPES.json } });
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
