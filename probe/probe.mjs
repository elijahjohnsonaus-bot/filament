const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, extra = {}) {
  const res = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', cookie: 'localization=AU; cart_currency=AUD', ...extra }, signal: AbortSignal.timeout(25000) });
  const body = await res.text(); await wait(500); return { status: res.status, url: res.url, body, h: res.headers };
}
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s; };
const text = (b) => b.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const safe = async (n, f) => { console.log('######## ' + n); try { await f(); } catch (e) { console.log('ERR', e.message, e.cause?.code || ''); } };
await safe('FILAMENT AUSTRALIA', async () => {
  for (const u of ['/', '/pla/', '/pla/bondi-blue/', '/robots.txt', '/sitemap.xml']) { const r = await get('https://www.filamentaustralia.com.au' + u); console.log('--', u, r.status, r.body.length, u.includes('.') ? cut(r.body, 1500) : cut(text(r.body), 900)); for (const x of ld(r.body)) if (/Product|Offer/.test(x)) console.log('LD', cut(x.replace(/\s+/g, ' '), 1200)); }
});
await safe('AUSSIE FUSION', async () => { for (const u of ['/', '/filaments']) { const r = await get('https://filamentfactory.com.au' + u); console.log('--', u, r.status, cut(r.body, 1800)); } });
await safe('3D PRINTER GEAR', async () => {
  const r = await get('https://www.3dprintergear.com.au/filament/shop-by-category/pla/');
  const i = r.body.search(/itemprop="?price|class="[^"]*thumbnail/i);
  console.log(r.status, r.body.length, 'idx', i, cut(r.body.slice(Math.max(0, i - 300), i + 3600), 3900));
  console.log('robots', cut((await get('https://www.3dprintergear.com.au/robots.txt')).body, 900));
  console.log('pages', [...new Set([...r.body.matchAll(/href="([^"]*pgnum=\d+[^"]*)"/g)].map((m) => m[1]))].slice(0, 6).join(' '), 'count text', (text(r.body).match(/.{40}(?:results|products).{40}/i) || [''])[0]);
});
await safe('WAREHOUSE VET', async () => { for (const u of ['/pages/about', '/pages/contact', '/policies/terms-of-service', '/']) { const t = text((await get('https://www.filamentwarehouse.com.au' + u)).body); console.log('--', u, cut((t.match(/.{0,300}(?:ABN|Pty|Melbourne|Sydney|Brisbane|Perth|Adelaide|warehouse located|based in|family|owned).{0,500}/i) || [''])[0], 900)); } });
await safe('HUB VET', async () => { const t = text((await get('https://www.filamenthub.com.au/pages/about-us')).body); console.log(cut(t.slice(Math.max(0, t.search(/about/i))), 1500)); });
await safe('SUPERSTORE VET', async () => { for (const u of ['/pages/contact-us', '/pages/about-us', '/policies/shipping-policy']) { const t = text((await get('https://3dprintersuperstore.com.au' + u)).body); console.log('--', u, cut((t.match(/.{0,200}(?:VIC|Victoria|NSW|QLD|showroom|warehouse|drop).{0,500}/i) || [''])[0], 800)); } });
await safe('CUBIC VET', async () => { for (const u of ['/pages/contact-us', '/pages/about-us', '/pages/about']) { const t = text((await get('https://cubictech.com.au' + u)).body); console.log('--', u, cut((t.match(/.{0,200}(?:VIC|Victoria|NSW|QLD|showroom|eSUN|distributor).{0,500}/i) || [''])[0], 800)); } });
await safe('IMAGINABLES GST', async () => { const t = text((await get('https://imaginables.com.au/collections/filaments')).body); console.log([...t.matchAll(/.{80}(?:GST|excl|incl).{80}/gi)].slice(0, 6).map((m) => m[0]).join('\n')); const j = JSON.parse((await get('https://imaginables.com.au/cart.js')).body); console.log(JSON.stringify(j).slice(0, 300)); });
await safe('ERYONE VARIANTS', async () => { const j = JSON.parse((await get('https://eryone3d.com/products.json?limit=250&country=AU')).body).products; const seg = {}; for (const p of j) for (const v of p.variants) { const s = v.title.split('/')[0].trim(); if (/^(?:[A-Z]{2}|.*ONLY.*|.*ware.*|.*ship.*)/.test(s)) seg[s] = (seg[s] || 0) + 1; } console.log(cut(JSON.stringify(seg), 1500)); const t = text((await get('https://eryone3d.com/policies/shipping-policy')).body); console.log([...t.matchAll(/.{100}Australia(?! \().{200}/g)].slice(0, 5).map((m) => m[0]).join('\n')); });
await safe('JB HI-FI', async () => {
  const s = await get('https://www.jbhifi.com.au/sitemap.xml'); const l = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]); console.log(s.status, l.length, l.slice(0, 12).join(' '));
  const c = await get('https://www.jbhifi.com.au/collections/computers-tablets/3d-printing-filaments'); console.log('col', c.status, c.url, c.body.length);
  for (const u of ['https://www.jbhifi.com.au/collections/computers-tablets/3d-printers', 'https://www.jbhifi.com.au/collections/bambu-lab-3d-printer-filaments_3ningtsuu4iyxg6zxdpbjj']) { const r = await get(u); console.log(u, r.status, r.body.length, [...new Set([...r.body.matchAll(/\/products\/([a-z0-9-]+)/g)].map((m) => m[1]))].slice(0, 30).join(' ')); }
});
await safe('UMART', async () => { const r = await get('https://www.umart.com.au/'); console.log([...new Set([...r.body.matchAll(/href="([^"]*3d-?print[^"]*)"/gi)].map((m) => m[1]))].join(' ')); });
await safe('3DPS WOO', async () => { const r = await get('https://3dprinting.com.au/wp-json/wc/store/v1/products?search=filament&per_page=50'); const j = JSON.parse(r.body); console.log(j.length, r.h.get('x-wp-total'), j.map((p) => `${p.name} $${p.prices.price / 100} ${p.is_in_stock}`).join(' ;; ').slice(0, 2500)); });
await safe('TINMORRY', async () => { const r = await get('https://tinmorry.com/products/petg-eco/'); console.log(r.status, [...new Set([...r.body.matchAll(/https?:\/\/[a-z0-9.-]*(?:amazon|shop|store)[a-z0-9.\/-]*/gi)].map((m) => m[0]))].slice(0, 12).join(' ')); });
await safe('GEEETECH SHIP', async () => { const t = text((await get('https://www.geeetech.com/policies/shipping-policy')).body); const i = t.indexOf('Shipment Geeetech'); console.log(cut(t.slice(i, i + 2600), 2600)); });
await safe('KINGROON AU', async () => { const j = JSON.parse((await get('https://kingroon.com/products.json?limit=250&country=AU')).body).products; const seg = {}; for (const p of j) for (const v of p.variants) { const m = v.title.match(/(?:^|\/)\s*([^\/]*\b(?:AU|Australia)\b[^\/]*)/i); if (m) seg[m[1].trim()] = (seg[m[1].trim()] || 0) + 1; } console.log(JSON.stringify(seg)); });
console.log('######## END');
