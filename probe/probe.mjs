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
await safe('JB DETAIL', async () => {
  for (const h of ['bambu-lab-pla-basic-3d-printer-filament-with-spool-beige-1kg', 'filaform-naked-pla-3d-printer-filament-1-75mm-1kg-deep-black', 'creality-hyper-pla-3d-printer-filament-high-precision-black', 'bambu-lab-petg-hf-3d-printer-filament-with-spool-black-1kg']) {
    const j = JSON.parse((await get(`https://www.jbhifi.com.au/products/${h}.js`)).body); delete j.description; delete j.content; delete j.media; j.images = (j.images || []).slice(0, 1);
    console.log(cut(JSON.stringify(j), 1500));
    const p = await get('https://www.jbhifi.com.au/products/' + h); for (const x of ld(p.body).filter((y) => /"offers"/.test(y))) console.log('LD', cut((x.replace(/\s+/g, ' ').match(/"offers".*/) || [''])[0], 700));
    console.log('sold by', cut((text(p.body).match(/.{0,60}(?:Sold (?:and|&amp;|&) (?:shipped|delivered|fulfilled) by|Sold by|marketplace).{0,100}/i) || ['-'])[0], 200));
  }
});
await safe('IMAGINABLES', async () => { const c = await get('https://imaginables.com.au/policies/terms-of-service'); console.log([...text(c.body).matchAll(/.{120}GST.{160}/g)].slice(0, 4).map((m) => m[0]).join('\n')); const j = JSON.parse((await get('https://imaginables.com.au/collections/filaments/products.json?limit=3&country=AU')).body).products; const p = await get('https://imaginables.com.au/products/' + j[0].handle); console.log(cut((text(p.body).match(/.{200}\$23\.19.{300}/) || [''])[0], 700)); console.log([...text(p.body).matchAll(/.{60}(?:GST|ex\.? ?tax|taxes? included|tax included).{80}/gi)].slice(0, 5).map((m) => m[0]).join('\n')); });
const vet = async (base, pages) => { for (const p of pages) { const r = await get(base + p); if (r.status !== 200) continue; const t = text(r.body); const a = [...t.matchAll(/(?:ABN|A\.B\.N)[^.]{0,40}|.{50}\b(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT|Victoria|Queensland)\b,? ?\d{4}|Pty\.? Ltd|(?:\(0\d\)|\+61|1300|1800)[\d ()-]{6,14}/g)].map((m) => m[0].trim()); console.log(p, r.status, [...new Set(a)].slice(0, 8).join(' ## ')); } };
await safe('FASHION3D', () => vet('https://www.fashion3d.com.au', ['/', '/pages/contact', '/pages/contact-us', '/pages/about-us', '/policies/terms-of-service', '/policies/contact-information', '/policies/shipping-policy']));
await safe('RISINGSUN', () => vet('https://risingsunfpv.com', ['/', '/pages/contact', '/pages/contact-us', '/pages/about-us', '/policies/contact-information', '/policies/shipping-policy', '/policies/terms-of-service']));
await safe('EXTRUDED', async () => { await vet('https://extruded.com.au', ['/', '/pages/contact', '/pages/about-us', '/policies/shipping-policy', '/policies/contact-information']); const j = JSON.parse((await get('https://extruded.com.au/products.json?limit=250&country=AU')).body).products; console.log(j.map((p) => p.title + ' ' + p.variants.length + ' $' + p.variants[0].price + ' ' + p.variants[0].available).join(' ;; ')); });
await safe('IMAG VET', () => vet('https://imaginables.com.au', ['/', '/pages/contact', '/pages/contact-us', '/pages/about', '/policies/shipping-policy']));
await safe('CUBIC VET', () => vet('https://cubictech.com.au', ['/', '/pages/contact-us', '/pages/about-us', '/policies/contact-information', '/policies/shipping-policy']));
await safe('X3D VET', () => vet('https://x3d.com.au', ['/', '/pages/contact-us', '/pages/about-us', '/policies/contact-information']));
await safe('NANOBYTE', async () => { const r = await get('https://www.nanobytesolutions.com.au/'); console.log([...new Set([...r.body.matchAll(/href="([^"]*(?:filament|3d-)[^"]*)"/gi)].map((m) => m[1]))].slice(0, 15).join(' ')); const s = await get('https://www.nanobytesolutions.com.au/?rf=kw&kw=pla+filament'); console.log(s.status, (s.body.match(/neto|maropost/i) || [])[0], [...s.body.matchAll(/itemprop="name"[^>]*>\s*(?:<a[^>]*>)?([^<]{5,90})/g)].slice(0, 12).map((m) => m[1].trim()).join(' ;; ')); });
await safe('OFFICEWORKS', async () => { const r = await get('https://www.officeworks.com.au/robots.txt'); console.log(cut(r.body, 900)); const sm = [...r.body.matchAll(/Sitemap:\s*(\S+)/gi)].map((m) => m[1]); console.log(sm.join(' ')); for (const u of sm.slice(0, 3)) { const s = await get(u); console.log(u, s.status, s.body.length, cut(s.body, 500)); } });
await safe('GEEETECH VARIANTS', async () => { const j = JSON.parse((await get('https://www.geeetech.com/products.json?limit=250&country=AU')).body).products; const seg = {}; for (const p of j) for (const v of p.variants) for (const s of v.title.split('/')) if (/\b(US|EU|AU|UK|CN|CZ|DE|warehouse|ship)/i.test(s)) seg[s.trim()] = (seg[s.trim()] || 0) + 1; console.log(cut(JSON.stringify(seg), 600)); console.log(j.slice(0, 6).map((p) => p.title + ' | ' + p.variants.slice(0, 2).map((v) => v.title + ' $' + v.price).join(' ; ')).join('\n')); });
console.log('######## END');
