// How do Bambu, Creality and JB Hi-Fi write down what comes off for more rolls?
import { getJson, getText, wait } from './lib.mjs';
import { findObject, flightRows, resolve } from './stores/next.mjs';
const B = 'https://au.store.bambulab.com';
const stores = JSON.parse(await (await import('node:fs/promises')).readFile('./stores.json', 'utf8'));
const base = (k) => stores.find((s) => s.key === k).base;
for (const h of ['pla-basic-filament', 'petg-basic', 'pla-aero']) {
  const rows = flightRows(await getText(`${base('bambu-au')}/products/${h}`));
  const hit = findObject(rows, (o) => 'productSkuList' in o && o.productSkuList && 'isFilament' in o);
  const skus = resolve(rows, hit.productSkuList);
  const seen = new Set();
  for (const k of skus) { const t = JSON.stringify([k.price, k.discountPrice, (Array.isArray(k.gradientDiscountSkus) ? k.gradientDiscountSkus : []).map((g) => [g.thresholdValue, g.gradientDiscountPrice, g.thresholdType])]); if (!seen.has(t)) { seen.add(t); console.log('BAMBU', h, t); } }
  await wait(5000);
}
const around = (text, re, n = 6, w = 260) => { let i = 0; for (const m of text.matchAll(re)) { if (i++ >= n) break; console.log('   ..', text.slice(Math.max(0, m.index - w), m.index + w).replace(/\s+/g, ' ')); } return i; };
for (const h of ['hyper-series-petg-3d-printing-filament-1kg', '4kg-hyper-pla-rfid-for-printing']) {
  const html = await getText(`${base('creality-au')}/products/${h}`);
  console.log('CREALITY', h, html.length);
  for (const re of [/unlock/gi, /Buy \d/g, /tier/gi, /quantityBreak|volumeDiscount|bulk|stepDiscount|discountRule|ladder/gi, /10% ?OFF/gi]) console.log('  ', String(re), around(html, re, 3));
  await wait(2500);
}
for (const h of ['bambu-lab-pla-basic-3d-printer-filament-refill-blue-1kg', 'creality-hyper-pla-rfid-3d-printer-filament-black-1kg']) {
  const p = await getJson(`${base('jbhifi')}/products/${h}.js`);
  const d = String(p.description || '');
  console.log('JB js', h, Object.keys(p).join(','), d.length, /30% OFF/i.test(d)); around(d, /30% OFF|when you buy/gi, 2, 300);
  const html = await getText(`${base('jbhifi')}/products/${h}`);
  console.log('JB page', html.length); around(html, /30% OFF/gi, 3, 400);
  console.log('   tags', JSON.stringify(p.tags).slice(0, 900));
  await wait(1500);
}
