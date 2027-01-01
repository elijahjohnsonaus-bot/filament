const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u, extra = {}) {
  const hops = [];
  let res;
  for (let i = 0; i < 6; i++) {
    res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', ...extra }, signal: AbortSignal.timeout(25000) });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { u = new URL(loc, u).href; hops.push(res.status + '>' + u); continue; }
    break;
  }
  const body = await res.text();
  await wait(900);
  return { status: res.status, url: u, hops, body, type: res.headers.get('content-type') || '' };
}
const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s; };
const sec = (t) => console.log(`\n######## ${t}`);
const safe = async (name, fn) => { sec(name); try { await fn(); } catch (e) { console.log('ERR', e.stack?.split('\n').slice(0, 3).join(' | '), e.cause?.code || ''); } };
function flight(body) {
  const txt = [...body.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse('"' + m[1] + '"')).join('');
  const rows = {};
  for (const line of txt.split('\n')) { const m = line.match(/^([0-9a-f]+):([\[{"].*)$/); if (m) { try { rows[m[1]] = JSON.parse(m[2]); } catch {} } }
  return { txt, rows };
}
function resolve(rows, v, depth = 0) {
  if (depth > 9) return v;
  if (typeof v === 'string' && /^\$[0-9a-f]+$/.test(v) && rows[v.slice(1)] !== undefined) return resolve(rows, rows[v.slice(1)], depth + 1);
  if (Array.isArray(v)) return v.map((x) => resolve(rows, x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(rows, x, depth + 1)]));
  return v;
}
let bambu = [];
await safe('BAMBU sitemap', async () => {
  const r = await get('https://au.store.bambulab.com/robots.txt');
  console.log((r.body.match(/Sitemap:.*/gi) || []).join(' '));
  const s = await get('https://au.store.bambulab.com/sitemap.xml');
  console.log(s.status, s.type, s.body.length, cut(s.body, 700));
  let locs = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const x of locs.filter((u) => /product/i.test(u) && /\.xml/.test(u)).slice(0, 4)) { const p = await get(x); const l = [...p.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]); console.log(x, p.status, l.length); locs.push(...l); }
  bambu = [...new Set(locs.filter((u) => /\/products\/[^/]*(pla|petg)/i.test(u)).map((u) => u.split('/products/')[1]))];
  console.log(bambu.length, bambu.join(' '));
});
await safe('BAMBU each filament', async () => {
  for (const h of bambu.slice(0, 45)) {
    const b = await get('https://au.store.bambulab.com/products/' + h);
    const { rows } = flight(b.body);
    const hits = Object.values(rows).filter((r) => r && typeof r === 'object' && !Array.isArray(r) && 'productSkuList' in r && r.productSkuList);
    const p = hits[0] && resolve(rows, hits[0]);
    const list = Array.isArray(p?.productSkuList) ? p.productSkuList : [];
    const sum = {};
    for (const k of list) { const key = (k.productSkuPropertyList || []).filter((x) => !/colou?r/i.test(x.propertyKey)).map((x) => x.propertyKey + '=' + x.propertyValue).join(',') + ` $${k.price} d=${k.discountPrice} out=${k.isSoldOut} tiers=${(k.gradientDiscountSkus || []).map((g) => g.thresholdValue + ':' + g.gradientDiscountPrice).join('/')}`; sum[key] = (sum[key] || 0) + 1; }
    console.log(`${h} | ${b.status} | name=${p?.name || p?.title} | isFilament=${p?.isFilament} | hits=${hits.length} n=${list.length} | ${cut(JSON.stringify(sum), 900)}`);
    if (h === 'pla-basic-pack-sale' || h === 'pla-palette') console.log('   KEYS', Object.keys(p || {}).join(','), cut(JSON.stringify(list[0]), 1200));
  }
});
await safe('CREALITY sitemap products', async () => {
  const s = await get('https://store.creality.com/au/sitemap_products.xml');
  const l = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const f = l.filter((u) => /pla|petg|filament/i.test(u.split('/products/')[1] || ''));
  console.log(s.status, l.length, f.length, f.map((u) => u.split('/products/')[1]).join(' '));
  for (const u of f.filter((x) => /pla|petg/i.test(x)).slice(0, 6)) {
    const c = await get(u); const h = u.split('/products/')[1];
    const { rows, txt } = flight(c.body);
    const cand = [];
    const walk = (o, d) => { if (!o || typeof o !== 'object' || d > 14) return; if (o.handle === h && o.variants?.nodes) cand.push(o); for (const v of Object.values(o)) walk(v, d + 1); };
    for (const r of Object.values(rows)) walk(r, 0);
    console.log(h, c.status, 'rows', Object.keys(rows).length, 'cand', cand.length, cand[0] ? cut(JSON.stringify({ t: cand[0].title, v: cand[0].variants.nodes.map((v) => [v.title, v.price, v.compareAtPrice, v.availableForSale, v.sku]) }), 900) : 'flightlen ' + txt.length);
  }
});
await safe('SUNLU AU detail', async () => {
  const ck = { cookie: 'localization=AU; cart_currency=AUD' };
  const s = JSON.parse((await get('https://store.sunlu.com/products.json?limit=250&country=AU', ck)).body);
  for (const p of s.products) {
    const au = p.variants.filter((v) => /australia/i.test(v.title) || /australia/i.test(p.title));
    if (!au.length || /resin|dryer|heater/i.test(p.title)) continue;
    const avail = au.filter((v) => v.available);
    const moq = (p.body_html || '').replace(/<[^>]+>/g, ' ').match(/.{0,80}(?:MOQ|minimum order|at least \d+|min\.? order).{0,120}/i);
    console.log(cut(`${p.handle.slice(0, 60)} | ${p.title.slice(0, 80)} | AU=${au.length} avail=${avail.length} | ${avail.slice(0, 2).map((v) => v.title + ' $' + v.price + ' was ' + v.compare_at_price + ' g=' + v.grams).join(' ; ')} | MOQ: ${moq ? moq[0].trim() : '-'}`, 620));
  }
});
await safe('PHASER', async () => {
  const c = await get('https://phaserfpv.com.au/cart.js?country=AU', { cookie: 'localization=AU; cart_currency=AUD' });
  console.log(c.status, cut(c.body, 250));
  let n = 0; const vend = {};
  for (let p = 1; p < 30; p++) { const r = await get(`https://phaserfpv.com.au/products.json?limit=250&page=${p}&country=AU`, { cookie: 'localization=AU; cart_currency=AUD' }); if (r.status !== 200) { console.log('page', p, r.status); break; } const j = JSON.parse(r.body).products; n += j.length; for (const q of j) if (/filament/i.test(q.product_type + q.title + q.tags)) vend[q.vendor + '|' + q.product_type] = (vend[q.vendor + '|' + q.product_type] || 0) + 1; if (j.length < 250) break; }
  console.log('products', n, JSON.stringify(vend));
  console.log((await get('https://phaserfpv.com.au/robots.txt')).body.split('\n').slice(0, 25).join('\n'));
});
await safe('ESUN robots', async () => { console.log((await get('https://au.esun3d.com/robots.txt')).body); });
