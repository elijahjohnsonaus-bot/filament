const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, extra = {}) {
  const res = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', cookie: 'localization=AU; cart_currency=AUD', ...extra }, signal: AbortSignal.timeout(25000) });
  const body = await res.text(); await wait(450); return { status: res.status, url: res.url, body, h: res.headers };
}
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s; };
const text = (b) => b.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const safe = async (n, f) => { console.log('######## ' + n); try { await f(); } catch (e) { console.log('ERR', e.message, e.cause?.code || ''); } };
await safe('FA CATALOG', async () => { const r = await get('https://www.filamentaustralia.com.au/api/catalog'); console.log(r.status, r.h.get('content-type'), cut(r.body, 2600)); });
await safe('FW VET', async () => { for (const u of ['/pages/about', '/pages/contact', '/policies/terms-of-service', '/policies/shipping-policy', '/policies/refund-policy']) { const r = await get('https://www.filamentwarehouse.com.au' + u); const main = (r.body.match(/<main[\s\S]*?<\/main>/i) || [r.body])[0]; console.log('--', u, r.status, cut(text(main), 1500)); } });
await safe('3DPG LIST', async () => {
  const r = await get('https://www.3dprintergear.com.au/filament/shop-by-category/pla/?pgnum=2');
  const arts = [...r.body.matchAll(/<article class="wrapper-thumbnail[\s\S]*?<\/article>/g)].map((m) => m[0]);
  console.log(r.status, 'articles', arts.length);
  for (const a of arts.slice(-4)) console.log('ART', cut(a.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' '), 2300));
  for (const c of ['pla', 'petg']) { const s = await get(`https://www.3dprintergear.com.au/filament/shop-by-category/${c}/`); const t = text(s.body); console.log(c, (t.match(/In Stock \(\d+\)/) || [])[0], [...new Set([...s.body.matchAll(/pgnum=(\d+)/g)].map((m) => +m[1]))].join(',')); }
});
await safe('JB SITEMAPS', async () => {
  const s = await get('https://www.jbhifi.com.au/sitemap.xml'); const l = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&')).filter((u) => /sitemap_products/.test(u));
  const hits = []; for (const u of l) { const r = await get(u); for (const m of r.body.matchAll(/<loc>([^<]*\/products\/[^<]*)<\/loc>/g)) if (/filament/i.test(m[1])) hits.push(m[1].split('/products/')[1]); }
  console.log(l.length, hits.length, hits.join(' ').slice(0, 5000));
  if (hits[0]) for (const h of hits.slice(-2)) { const p = await get('https://www.jbhifi.com.au/products/' + h); console.log(h, p.status, p.body.length, ld(p.body).filter((x) => /Offer/.test(x)).map((x) => cut(x.replace(/\s+/g, ' '), 900)).join('\n')); const j = await get('https://www.jbhifi.com.au/products/' + h + '.js'); console.log('.js', j.status, cut(j.body, 300)); }
});
await safe('OFFICEWORKS', async () => { const r = await get('https://www.officeworks.com.au/shop/officeworks/c/technology/printers/3d-printing-filament-accessories/petg-filament'); console.log(r.status, r.body.length, cut((text(r.body).match(/PETG Filament.{0,900}/) || [''])[0], 900)); for (const x of ld(r.body)) console.log('LD', cut(x.replace(/\s+/g, ' '), 800)); const i = r.body.search(/"price"/); console.log(i, cut(r.body.slice(Math.max(0, i - 400), i + 600), 1000)); });
await safe('UMART 3D', async () => { const r = await get('https://www.umart.com.au/pc-parts/printers-scanners/3d-printers-428'); console.log(r.status, [...new Set([...r.body.matchAll(/href="([^"]*(?:3d-|filament)[^"]*)"/gi)].map((m) => m[1]))].slice(0, 20).join(' ')); });
await safe('ARTILLERY', async () => { const j = JSON.parse((await get('https://www.artillery3d.com/collections/pla-basic/products.json?limit=50&country=AU')).body).products; console.log(j.length, j.slice(0, 3).map((p) => p.title + ' ' + p.variants.slice(0, 6).map((v) => v.title + ' $' + v.price).join(' ; ')).join('\n')); });
await safe('BINGLEE', async () => { for (const u of ['https://www.binglee.com.au/search?q=bambu%20filament', 'https://www.binglee.com.au/collections/3d-printer-filament/products.json', 'https://www.binglee.com.au/robots.txt']) { const r = await get(u); console.log(u, r.status, r.body.length, cut(text(r.body), 500)); } });
console.log('######## END');
