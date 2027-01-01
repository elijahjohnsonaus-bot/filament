import { UA } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u, more = {}) => { const r = await fetch(u, { headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'en-AU', ...more }, signal: AbortSignal.timeout(25000) }); return { s: r.status, u: r.url, h: r.headers, b: await r.text() }; };
const err = (e) => e.cause?.code || e.name + ' ' + e.message.slice(0, 60);
// 1. the big marketplaces: only their robots files, to see what they say to price checkers
for (const h of ['www.temu.com', 'au.shein.com', 'www.aliexpress.com', 'au.banggood.com', 'www.dhgate.com', 'www.alibaba.com', 'www.made-in-china.com', 'www.geekbuying.com', 'www.lightinthebox.com', 'www.joom.com']) {
  try { const r = await get(`https://${h}/robots.txt`); const l = r.b.split('\n').map((x) => x.trim()).filter((x) => x && !x.startsWith('#')); const i = l.findIndex((x) => /^user-agent:\s*\*/i.test(x)); console.log('RB', h, r.s, r.h.get('content-type'), '|', (i < 0 ? l : l.slice(i, i + 26)).join(' ; ').slice(0, 900)); } catch (e) { console.log('RB', h, err(e)); }
  await wait(400);
}
// 2. Chinese filament makers' own stores: on Shopify? priced for Australia? any filament in stock?
const hosts = ['tinmorry.com', 'eryone3d.com', 'amolen.com', 'isanmate.com', 'ziro3d.com', 'sovol3d.com', 'www.tronxy3d.com', 'www.tronxy.com', 'www.voxelab3dp.com', 'flsun3d.com', 'store.flsun3d.com', 'biqu.equipment', 'www.longer3d.com', 'yousu3d.com', 'jamghe.com', 'overture3d.com', 'inslogic3d.com', 'www.comgrow.com', 'eibos3d.com', 'esun3dstore.com', 'kexcelled.com', 'ttyt3d.com', 'duramic3d.com', 'tecbears.com', 'giantarm.com', 'www.3dhojor.com', 'deeplee3d.com', 'yxpolyer.com', 'www.yxpolyer.com', 'artillery3d.com', 'www.phaetus.com', 'siraya.tech', 'www.mingda3d.com', 'store.anycubic.com', 'www.sunlu.com', 'cc3d.com', 'r3dfilament.com', 'landu3d.com', 'wisdream3d.com', 'www.fysetc.com', 'twotrees3d.com', 'www.hello3d.com.au', 'kingroon.com', 'novamaker3d.com', 'azurefilm.com', 'www.enotepad.com', 'mika3d.com', 'goofoo.com', 'www.aceaddity.com', 'ace-addity.com', 'lerdge.com', 'polar3d.com', 'dowell3d.com', 'kywoo3d.com', 'rosa3d.pl'];
const isFil = (p) => /filament|\b(?:PLA|PETG)\b/i.test(p.title + ' ' + p.product_type) && !/printer(?!\s+filament)|nozzle|dryer|hotend|extruder|plate/i.test(p.title);
await Promise.all(Array.from({ length: 6 }, async () => { for (let host; (host = hosts.shift());) {
  const base = 'https://' + host;
  try {
    const r = await get(`${base}/products.json?limit=250&country=AU`, { cookie: 'localization=AU; cart_currency=AUD' });
    if (r.s !== 200 || !/json/.test(r.h.get('content-type') || '')) { const h = await get(base + '/').catch((e) => ({ s: err(e), b: '', u: '' })); console.log('CN', host, 'feed', r.s, '| home', h.s, h.u, /just a moment|captcha|challenge/i.test(h.b.slice(0, 4000)) ? 'ROBOT CHECK' : '', (h.b.match(/<title>([^<]*)/i)?.[1] || '').trim().slice(0, 80)); continue; }
    const list = JSON.parse(r.b).products || []; const f = list.filter(isFil); const inStock = f.filter((p) => p.variants.some((v) => v.available));
    const meta = await get(`${base}/meta.json`).then((m) => JSON.parse(m.b)).catch(() => ({}));
    const robots = await get(`${base}/robots.txt`).then((m) => /Disallow:\s*\/(?:products\.json|\*?\.json|products)\s*$/mi.test(m.b)).catch(() => null);
    const home = await get(base + '/?country=AU', { cookie: 'localization=AU; cart_currency=AUD' }).catch(() => ({ b: '' }));
    const cur = home.b.match(/Shopify\.currency\s*=\s*(\{[^}]*\})/)?.[1]; const ctry = home.b.match(/Shopify\.country\s*=\s*"(\w+)"/)?.[1];
    console.log('CN', host, '| ' + (meta.name || ''), '|', meta.country, meta.currency, '| ships to AU', meta.ships_to_countries ? meta.ships_to_countries.includes('AU') || meta.ships_to_countries.includes('*') : '?', '| shown in', ctry, cur, '| feed blocked by robots', robots, '|', list.length, 'products', f.length, 'filament', inStock.length, 'in stock');
    for (const p of inStock.slice(0, 7)) { const v = p.variants.find((x) => x.available); console.log('CP', host, '|', p.title.slice(0, 110), '|', v.title.slice(0, 60), '|', v.price, v.compare_at_price || '', v.grams + 'g', '|', p.variants.filter((x) => x.available).length + '/' + p.variants.length); }
  } catch (e) { console.log('CN', host, err(e)); }
  await wait(300);
} }));
