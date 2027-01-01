const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(u) {
  const res = await fetch(u, { headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', cookie: 'localization=AU; cart_currency=AUD' }, signal: AbortSignal.timeout(20000) });
  const body = await res.text(); await wait(350); return { status: res.status, url: res.url, body };
}
const text = (b) => b.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ');
const sites = ['https://x3d.com.au', 'https://imaginables.com.au', 'https://au.snapmaker.com', 'https://au.qidi3d.com', 'https://eryone3d.com', 'https://www.amolen.com', 'https://www.filamenthub.com.au', 'https://www.filamentwarehouse.com.au', 'https://phaserfpv.com.au', 'https://siddament.com.au', 'https://3dbro.com.au', 'https://store.dremc.com.au', 'https://frankly3dprinting.com.au', 'https://atomicfilament.com', 'https://www.sainsmart.com', 'https://www.geeetech.com', 'https://kingroon.com', 'https://store.jayo3d.com', 'https://store.sunlu.com', 'https://www.anycubic.au', 'https://au.elegoo.com', 'https://au.flashforge.com', 'https://www.filamentaustralia.com.au', 'https://filamentfactory.com.au', 'https://www.makerhub.com.au', 'https://www.3dprintergear.com.au', 'https://www.filaform.com.au', 'https://tinmorry.com'];
console.log('######## VET');
async function vet(s) {
  const hit = { abn: new Set(), addr: new Set(), pty: new Set(), ship: [] };
  const pages = ['/', '/pages/contact', '/pages/contact-us', '/pages/about-us', '/pages/about', '/policies/contact-information', '/policies/shipping-policy', '/policies/terms-of-service', '/pages/shipping', '/contact', '/contact-us', '/about', '/about-us'];
  let ok = [];
  for (const p of pages) {
    try {
      const r = await get(s + p); if (r.status !== 200) continue; ok.push(p);
      const t = text(r.body);
      for (const m of t.matchAll(/A\.?B\.?N\.?\s*[:#]?\s*(\d[\d ]{9,14}\d)/gi)) hit.abn.add(m[1].replace(/\s/g, ''));
      for (const m of t.matchAll(/[\w\/,.\- ]{6,60}\b(?:NSW|VIC|QLD|SA|WA|TAS|ACT|NT|New South Wales|Victoria|Queensland|South Australia|Western Australia|Tasmania)\b[, ]*\d{4}/g)) hit.addr.add(m[0].trim().slice(-85));
      for (const m of t.matchAll(/([A-Z][\w&.' ]{2,38} Pty\.? Ltd)/g)) hit.pty.add(m[1]);
      if (/shipping/.test(p)) for (const m of [...t.matchAll(/.{90}(?:australia|AU warehouse|ships? from|local warehouse|dropship|drop ship).{140}/gi)].slice(0, 4)) hit.ship.push(m[0]);
    } catch {}
  }
  console.log(`== ${s} pages=${ok.join(',')}\n   ABN=${[...hit.abn].slice(0, 3)} | PTY=${[...hit.pty].slice(0, 3)} | ADDR=${[...hit.addr].slice(0, 4).join(' ## ')}${hit.ship.map((x) => '\n   SHIP ' + x).join('')}`);
}
for (let i = 0; i < sites.length; i += 7) await Promise.all(sites.slice(i, i + 7).map(vet));
console.log('######## FEEDS');
const feed = async (label, u, n = 4) => { try { const r = await get(u); let j; try { j = JSON.parse(r.body); } catch { console.log(label, r.status, 'not json', text(r.body).slice(0, 160)); return; } console.log(label, r.status, (j.products || []).length, (j.products || []).slice(0, n).map((p) => `${p.title} [${p.vendor}] ${p.variants?.[0]?.title} $${p.variants?.[0]?.price} av=${p.variants?.[0]?.available}`).join(' ;; ')); } catch (e) { console.log(label, 'ERR', e.message); } };
await feed('JB bambu', 'https://www.jbhifi.com.au/collections/bambu-lab-3d-printer-filaments_3ningtsuu4iyxg6zxdpbjj/products.json?limit=250');
await feed('JB fil', 'https://www.jbhifi.com.au/collections/3d-printer-filaments_1oxanjmvqxb7yuvuz3entg/products.json?limit=250');
await feed('JB fil2', 'https://www.jbhifi.com.au/collections/3d-printer-filaments/products.json?limit=250');
await feed('JB fil3', 'https://www.jbhifi.com.au/collections/3d-printing/products.json?limit=250');
await feed('FilamentHub', 'https://www.filamenthub.com.au/collections/pla-filament/products.json?limit=250');
await feed('FilamentWarehouse', 'https://www.filamentwarehouse.com.au/collections/pla-standard/products.json?limit=250');
await feed('X3D', 'https://x3d.com.au/collections/filament/products.json?limit=250');
await feed('Imaginables', 'https://imaginables.com.au/collections/filaments/products.json?limit=250');
await feed('Phaser', 'https://phaserfpv.com.au/collections/3d-printer-filaments/products.json?limit=250');
await feed('Eryone', 'https://eryone3d.com/collections/pla/products.json?limit=250');
await feed('Amolen', 'https://www.amolen.com/collections/pla-filament/products.json?limit=250');
for (const u of ['https://www.jbhifi.com.au/robots.txt']) { const r = await get(u); console.log(u, r.status, r.body.slice(0, 1500)); }
console.log('######## OTHER PLATFORMS');
const ld = (b) => [...b.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
for (const u of ['https://www.filamentaustralia.com.au/', 'https://filamentfactory.com.au/', 'https://www.makerhub.com.au/', 'https://www.3dprintergear.com.au/filament', 'https://www.3dprintergear.com.au/3d-printer-filament', 'https://www.filaform.com.au/', 'https://www.ple.com.au/Categories/1045/3D-Printer-Filament', 'https://www.ple.com.au/search?q=pla+filament', 'https://www.umart.com.au/search.php?keywords=filament', 'https://www.altronics.com.au/search?q=filament', 'https://freedspace.com.au/collections/filament', 'https://tinmorry.com/']) {
  try { const r = await get(u); const t = text(r.body); const gen = (r.body.match(/name="generator" content="([^"]+)/i) || [])[1]; console.log(`-- ${u} ${r.status} ${r.url} gen=${gen} len=${r.body.length} LD=${ld(r.body).map((x) => x.replace(/\s+/g, ' ').slice(0, 160)).join(' || ').slice(0, 420)}\n   prices=${[...t.matchAll(/.{50}\$\d+\.\d\d/g)].slice(0, 5).map((m) => m[0]).join(' ;; ')}\n   links=${[...new Set([...r.body.matchAll(/href="([^"]*(?:filament|pla|petg)[^"]*)"/gi)].map((m) => m[1]))].slice(0, 12).join(' ')}`); } catch (e) { console.log('--', u, 'ERR', e.message); }
}
console.log('######## END');
