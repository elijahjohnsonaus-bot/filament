// Temporary: looks at what each brand store sends to a plain, honestly labelled request.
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
  await wait(700);
  return { status: res.status, url: u, hops, body, type: res.headers.get('content-type') || '' };
}
const cut = (s, n) => (s.length > n ? s.slice(0, n) + `…(+${s.length - n})` : s);
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const sec = (t) => console.log(`\n######## ${t}`);

sec('BAMBU robots');
console.log((await get('https://au.store.bambulab.com/robots.txt')).body);
sec('BAMBU pla-basic ld+json');
const b = await get('https://au.store.bambulab.com/products/pla-basic-filament');
console.log(b.status, b.url, b.hops.join(' '), b.body.length);
for (const x of ld(b.body)) console.log('LD:', cut(x, 3500));
// flight data: unescape and find price-ish places
const fl = [...b.body.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse('"' + m[1] + '"')).join('');
console.log('flight length', fl.length);
for (const k of ['"price"', '"compareAtPrice"', '"skuList"', '"productSkuList"', '"variants"', '"availableForSale"', '"inventory', '"stock']) {
  const i = fl.indexOf(k);
  console.log(`-- ${k} count=${fl.split(k).length - 1} first@${i}:`, i < 0 ? '' : cut(fl.slice(Math.max(0, i - 500), i + 900), 1400));
}
sec('CREALITY robots');
console.log((await get('https://store.creality.com/robots.txt')).body);
sec('CREALITY AU links');
const c = await get('https://store.creality.com/au');
const links = [...new Set([...c.body.matchAll(/(?:href=\\?"|")(\/au\/[a-z0-9\/_-]+|https:\/\/store\.creality\.com\/au\/[a-z0-9\/_-]+)/gi)].map((m) => m[1]))];
console.log(links.length, links.filter((x) => /filament|pla|petg|material|consum|collections/i.test(x)).slice(0, 120).join('\n'));
sec('SUNLU store');
const s = JSON.parse((await get('https://store.sunlu.com/products.json?limit=250&country=AU', { cookie: 'localization=AU; cart_currency=AUD' })).body);
console.log('products', s.products.length);
for (const p of s.products.slice(0, 250)) console.log(cut(`${p.handle} | ${p.title} | type=${p.product_type} | opts=${(p.options || []).map((o) => o.name + ':' + o.values.length).join(';')} | n=${p.variants.length} | v0=${p.variants[0]?.title} $${p.variants[0]?.price} avail=${p.variants.filter((v) => v.available).length}`, 420));
const cj = await get('https://store.sunlu.com/cart.js?country=AU', { cookie: 'localization=AU; cart_currency=AUD' });
console.log('cart.js', cj.status, cut(cj.body, 300));
sec('ESUN AU');
for (const u of ['https://au.esun3dstore.com/robots.txt', 'https://au.esun3dstore.com/products.json?limit=3', 'https://au.esun3dstore.com/products/epla-lite', 'https://au.esun3dstore.com/collections/all', 'https://au.esun3dstore.com/sitemap.xml']) {
  const r = await get(u);
  console.log('=>', r.status, u, r.hops.join(' '), r.type, r.body.length, /shopline/i.test(r.body) ? 'shopline' : '', /shopify/i.test(r.body) ? 'shopify' : '', /shoplazza/i.test(r.body) ? 'shoplazza' : '', /Just a moment/i.test(r.body) ? 'CHALLENGE' : '');
  if (/robots|sitemap|json/.test(u)) console.log(cut(r.body, 1800));
  else for (const x of ld(r.body)) console.log('LD:', cut(x, 2500));
}
