const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, extra = {}) {
  const res = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', cookie: 'localization=AU; cart_currency=AUD', ...extra }, signal: AbortSignal.timeout(40000) });
  const body = await res.text(); await wait(450); return { status: res.status, url: res.url, body, h: res.headers };
}
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s; };
const text = (b) => b.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const safe = async (n, f) => { console.log('######## ' + n); try { await f(); } catch (e) { console.log('ERR', e.message, e.cause?.code || ''); } };
await safe('OFFICEWORKS', async () => {
  const s = await get('https://www.officeworks.com.au/sitemap-products.xml'); const l = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]); console.log(s.status, l.length, l.slice(0, 2).join(' '));
  let urls = l; if (l.length < 200 && l.some((u) => /\.xml/.test(u))) { urls = []; for (const u of l.filter((x) => /\.xml/.test(x)).slice(0, 30)) { const r = await get(u); urls.push(...[...r.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])); } }
  const f = urls.filter((u) => /filament/i.test(u)); console.log('filament', f.length, f.slice(0, 40).join(' '));
  for (const u of f.slice(0, 2)) { const p = await get(u); console.log(u, p.status, p.body.length, ld(p.body).map((x) => cut(x.replace(/\s+/g, ' '), 700)).join('\n')); }
});
await safe('EXTRUDED', async () => { for (const u of ['/pages/contact', '/', '/policies/terms-of-service', '/policies/refund-policy']) { const r = await get('https://extruded.com.au' + u); const main = (r.body.match(/<main[\s\S]*?<\/main>/i) || [r.body])[0]; const foot = (r.body.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0]; console.log('--', u, r.status, cut(text(main), 700), 'FOOT', cut(text(foot), 400)); } });
const col = async (name, u) => { const j = JSON.parse((await get(u)).body).products; console.log('##', name, j.length); for (const p of j.slice(0, 400)) { const v = p.variants; const pr = [...new Set(v.map((x) => x.price))]; console.log(cut(`${p.vendor} | ${p.product_type} | ${p.title} | ${(p.options || []).map((o) => o.name + '(' + o.values.length + '):' + o.values.slice(0, 3).join(',')).join(' ; ')} | n=${v.length} av=${v.filter((x) => x.available).length} $${pr.slice(0, 5).join(',')} g=${v[0]?.grams}`, 260)); } };
await safe('COLLECTIONS', async () => {
  await col('CUBIC', 'https://cubictech.com.au/collections/3d-print-filaments/products.json?limit=60&country=AU');
  await col('SUPERSTORE', 'https://3dprintersuperstore.com.au/collections/3d-printer-filament/products.json?limit=60&country=AU');
  await col('X3D', 'https://x3d.com.au/collections/filament/products.json?limit=45&country=AU');
  await col('FILAMENTHUB', 'https://www.filamenthub.com.au/products.json?limit=45&country=AU');
  await col('PHASER', 'https://phaserfpv.com.au/collections/3d-printer-filaments/products.json?limit=60&country=AU');
  await col('IMAG', 'https://imaginables.com.au/collections/filaments/products.json?limit=45&country=AU');
  await col('QIDI', 'https://au.qidi3d.com/collections/qidi-3d-printer-filament/products.json?limit=50&country=AU');
  await col('SNAP', 'https://au.snapmaker.com/collections/3d-printer-filament/products.json?limit=50&country=AU');
  await col('FASHION3D', 'https://www.fashion3d.com.au/collections/filaments-uv-resin/products.json?limit=60&country=AU');
  await col('RISING', 'https://risingsunfpv.com/collections/3d-printer-filament-and-resin/products.json?limit=60&country=AU');
});
console.log('######## END');
