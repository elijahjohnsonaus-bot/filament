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
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const sec = (t) => console.log(`\n######## ${t}`);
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
const safe = async (name, fn) => { sec(name); try { await fn(); } catch (e) { console.log('ERR', e.message, e.cause?.code || ''); } };

await safe('BAMBU sku detail', async () => {
  const b = await get('https://au.store.bambulab.com/products/pla-basic-filament');
  const { rows } = flight(b.body);
  const hit = Object.values(rows).find((r) => r && typeof r === 'object' && !Array.isArray(r) && 'productSkuList' in r);
  const list = resolve(rows, hit?.productSkuList);
  console.log('skus', Array.isArray(list) ? list.length : typeof list);
  if (Array.isArray(list)) { console.log(cut(JSON.stringify(list[0]), 4200)); console.log(cut(JSON.stringify(list[1]), 4200)); }
  const g = JSON.parse(ld(b.body)[0]);
  console.log('ld variants', g.hasVariant.length, JSON.stringify(Object.entries(g.hasVariant.reduce((a, v) => { const k = v.name.split(' / ').slice(1).join('/') + ' $' + v.offers.price + ' ' + v.offers.availability.split('/').pop(); a[k] = (a[k] || 0) + 1; return a; }, {}))));
  const vis = b.body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const m of [...vis.matchAll(/(.{80})(\$\s?\d+\.\d\d)(.{80})/g)].slice(0, 14)) console.log('TXT', m[1] + '[[' + m[2] + ']]' + m[3]);
});
await safe('BAMBU collection', async () => {
  const b = await get('https://au.store.bambulab.com/collections/bambu-lab-3d-printer-filament');
  console.log(b.status, b.url, b.body.length);
  console.log([...new Set([...b.body.matchAll(/\/products\/([a-z0-9-]+)/g)].map((m) => m[1]))].join(' '));
});
await safe('CREALITY sitemap', async () => {
  const s = await get('https://store.creality.com/au/sitemap.xml');
  console.log(s.status, s.type, s.body.length, cut(s.body, 600));
  const subs = [...s.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  console.log('locs', subs.length);
  const f = subs.filter((u) => /\/products\//.test(u) && /pla|petg|filament/i.test(u));
  console.log(f.length, f.join('\n'));
});
await safe('CREALITY materials', async () => {
  const c = await get('https://store.creality.com/au/collections/materials');
  console.log(c.status, c.body.length, [...new Set([...c.body.matchAll(/\/au\/products\/([a-z0-9-]+)/g)].map((m) => m[1]))].join('\n'));
});
await safe('CREALITY product', async () => {
  const c = await get('https://store.creality.com/au/products/hyper-series-pla-3d-printing-filament-1kg');
  console.log(c.status, c.body.length);
  for (const x of ld(c.body)) console.log('LD:', cut(x, 3000));
  const { txt, rows } = flight(c.body);
  console.log('flight', txt.length, Object.keys(rows).length);
  for (const k of ['"variants"', '"price"', '"compareAtPrice"', '"compare_at_price"', '"availableForSale"', '"inventory', '"currencyCode"']) { const i = txt.indexOf(k); console.log(`-- ${k} n=${txt.split(k).length - 1}`, i < 0 ? '' : cut(txt.slice(Math.max(0, i - 300), i + 1200), 1500)); }
});
await safe('ESUN AU', async () => {
  const r = await get('https://au.esun3d.com/robots.txt');
  console.log(r.status, cut(r.body, 900));
  const e = await get('https://au.esun3d.com/filaments');
  console.log(e.status, e.hops.join(' '), e.body.length, (e.body.match(/<title>[^<]*/) || [])[0], (e.body.match(/name="generator"[^>]*/) || [])[0]);
  for (const x of ld(e.body)) console.log('LD:', cut(x, 1500));
  const i = e.body.search(/A(?:U)?\$\s?\d+|&#36;\d+/);
  console.log('first price at', i, cut(e.body.slice(Math.max(0, i - 2200), i + 900), 3100));
  console.log('price count', (e.body.match(/A(?:U)?\$\s?\d+(\.\d\d)?/g) || []).length, 'pages', [...new Set([...e.body.matchAll(/href="([^"]*(?:page|\/p\/|pg=)[^"]*)"/g)].map((m) => m[1]))].slice(0, 20).join(' '));
});
await safe('POLYMAKER regions', async () => {
  const p = await get('https://shop.polymaker.com/');
  console.log([...new Set([...p.body.matchAll(/https:\/\/[a-z0-9.-]*polymaker[a-z0-9.-]*/g)].map((m) => m[0]))].join(' '));
  console.log('australia mentions', (p.body.match(/australia/gi) || []).length, cut((p.body.match(/.{200}australia.{300}/is) || [''])[0], 600));
  const s = await get('https://shop.polymaker.com/policies/shipping-policy');
  const t = s.body.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const m of [...t.matchAll(/.{160}(?:ship to|international|countries|contiguous|australia).{200}/gi)].slice(0, 8)) console.log('SHIP', m[0]);
});
