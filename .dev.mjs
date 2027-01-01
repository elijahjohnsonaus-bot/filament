// Is there an allowed way to read deals from OzBargain, and do these Aussie stores have a readable price list?
import { UA } from './lib.mjs';
const get = async (u, accept = '*/*') => { try { const r = await fetch(u, { headers: { 'user-agent': UA, accept }, redirect: 'follow', signal: AbortSignal.timeout(25000) }); return { s: r.status, u: r.url, t: r.headers.get('content-type') || '', b: await r.text(), h: r.headers }; } catch (e) { return { s: 0, u, t: '', b: '', e: e.cause?.code || e.message }; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const r = await get('https://www.ozbargain.com.au/robots.txt'); console.log('OZ robots', r.s, '\n' + r.b.split('\n').slice(0, 120).map((l) => 'OR ' + l).join('\n'));
await wait(2000);
const f = await get('https://www.ozbargain.com.au/tag/3d-printer-filament/feed', 'application/rss+xml'); console.log('OZ feed', f.s, f.t, f.u, f.b.length); console.log(f.b.slice(0, 6500).split('\n').map((l) => 'OF ' + l).join('\n'));
await wait(2000);
const t = await get('https://www.ozbargain.com.au/wiki/help:terms', 'text/html'); console.log('OZ terms', t.s, t.b.length); console.log(t.b.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => /robot|scrap|automat|rss|feed|reproduc|republish|copy|commercial|intellectual|crawl|data ?min/i.test(l)).map((l) => 'OT ' + l.slice(0, 900)).join('\n'));
const hosts = ['3dradicalprints.com.au', 'ozfdm.com.au', 'ozfdm.au', 'tinyfab3d.com.au', 'tinyfab.com.au', 'creativemonkey.com.au', 'grow3d.com.au', 'standardprintco.com.au', 'aurarum.com.au'];
for (const h of hosts) {
  await wait(600);
  const a = await get(`https://${h}/`, 'text/html');
  const kind = /cdn\.shopify\.com|Shopify\.theme/i.test(a.b) ? 'shopify' : /woocommerce/i.test(a.b) ? 'woocommerce' : /neto/i.test(a.b) ? 'neto' : /bigcommerce/i.test(a.b) ? 'bigcommerce' : /squarespace/i.test(a.b) ? 'squarespace' : /wix\.com/i.test(a.b) ? 'wix' : '?';
  console.log('ST', h, a.s, a.u, a.e || '', kind, '|', (a.b.match(/<title[^>]*>([^<]*)/i)?.[1] || '').trim().slice(0, 90));
  if (a.s !== 200) continue;
  const base = new URL(a.u).origin; await wait(400);
  const rb = await get(base + '/robots.txt'); console.log('SR', h, rb.s, rb.b.split('\n').filter((l) => /^(user-agent|disallow|allow|crawl)/i.test(l.trim())).slice(0, 40).join(' ; ').slice(0, 900));
  await wait(400);
  if (kind === 'shopify') { const p = await get(base + '/products.json?limit=3&country=AU', 'application/json'); console.log('SP', h, p.s, p.t, p.b.slice(0, 300)); }
  if (kind === 'woocommerce') { const p = await get(base + '/wp-json/wc/store/v1/products?per_page=2&search=PLA', 'application/json'); console.log('SP', h, p.s, p.t, 'total', p.h?.get('x-wp-total'), p.b.slice(0, 2600)); }
}
