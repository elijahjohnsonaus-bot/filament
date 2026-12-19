// Probes candidate Shopify stores from GitHub's network: feed reachable, priced in AUD, filament count.
import { writeFile } from 'node:fs/promises';
import { normaliseProduct, shopHeaders } from './lib.mjs';

const BASES = [
  'https://kingroon.com', 'https://store.anycubic.com', 'https://www.sunlu.com', 'https://overture3d.com',
  'https://www.protopasta.com', 'https://colorfabb.com', 'https://3dxtech.com', 'https://www.geeetech.com',
  'https://www.eryone3d.com', 'https://www.polymaker.com', 'https://store.creality.com/au', 'https://au.store.bambulab.com',
  'https://www.aurarum.com.au', 'https://zextrude.com.au', 'https://www.prototyp3d.com.au', 'https://www.sainsmart.com',
  'https://www.voxelab3dp.com', 'https://elegoo.com', 'https://www.flashforge.com', 'https://www.printedsolid.com',
  'https://atomicfilament.com', 'https://jayo3d.com', 'https://www.esun3d.com', 'https://polar-filament.com',
];
const out = [];
for (const base of BASES) {
  const r = { base };
  const store = { key: 'probe', base };
  try {
    const host = new URL(base).origin;
    const cj = await fetch(`${host}/cart.js?country=AU`, { headers: shopHeaders(), signal: AbortSignal.timeout(15000) });
    r.cartStatus = cj.status;
    if (cj.ok) r.currency = (await cj.json()).currency;
    const pj = await fetch(`${base}/products.json?limit=250&page=1&country=AU`, { headers: shopHeaders(), signal: AbortSignal.timeout(20000) });
    r.productsStatus = pj.status;
    if (pj.ok) {
      const j = await pj.json();
      r.firstPage = (j.products || []).length;
      const items = (j.products || []).flatMap((p) => normaliseProduct(store, p));
      r.filamentItems = items.length;
      r.sample = items.filter((x) => x.pk).sort((a, b) => a.pk - b.pk).slice(0, 3).map((x) => `${x.t} | ${x.kg}kg | ${x.p} | ${x.pk}/kg`);
    }
  } catch (e) { r.error = String(e.message || e); }
  out.push(r);
  console.log(JSON.stringify(r));
}
await writeFile('probe-out.json', JSON.stringify(out, null, 1));
