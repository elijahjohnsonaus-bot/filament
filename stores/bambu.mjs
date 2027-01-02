// Bambu Lab's Australian store. Its product pages answer any visitor in AUD (only the home page
// bounces overseas visitors), and carry every colour, its stock and the bulk-sale steps.
import { NOT_BUYABLE, ROLLS, baseMaterial, cleanColour, finishesOf, getText, makeRow, parseWeight, wait } from '../lib.mjs';
import { findObject, flightRows, jsonLd, resolve, sitemapLocs } from './next.mjs';

const WANTED = /(?:^|-)(?:pla|petg)(?:-|$)/;
const SKIP = /support-for|plate|trial-set/;
const PAUSE = 4500; // the store starts refusing at about one page a second

export function bambuRows(store, handle, body) {
  const rows = flightRows(body);
  const hit = findObject(rows, (o) => 'productSkuList' in o && o.productSkuList && 'isFilament' in o);
  const url = `${store.base}/products/${handle}`;
  const out = [];
  if (hit) {
    if (!hit.isFilament) return [];
    const name = String(resolve(rows, hit.name) || handle.replace(/-/g, ' ')).replace(/\s*\b\d+\s*-\s*\d+\s*(?:pack|rolls)\b/i, '');
    if (NOT_BUYABLE.test(name)) return [];
    const skus = resolve(rows, hit.productSkuList);
    for (const k of Array.isArray(skus) ? skus : []) {
      const prop = Object.fromEntries((k.productSkuPropertyList || []).map((x) => [String(x.propertyKey).toLowerCase(), String(x.propertyValue || '')]));
      const refill = Object.values(prop).some((v) => /^\s*refill\b/i.test(v));
      const extra = Object.entries(prop).filter(([n, v]) => !/^(?:colou?r|type|size)$/.test(n) && !/refill|spool/i.test(v) && !name.toLowerCase().includes(v.toLowerCase())).map(([, v]) => v);
      const list = Number(k.price);
      const now = k.discountPrice != null && Number(k.discountPrice) > 0 ? Number(k.discountPrice) : list;
      const { kg, est } = parseWeight([prop.size, name], 0, 1);
      if (!isFinite(now) || !kg) continue;
      const text = `${name} ${extra.join(' ')}`;
      const common = {
        store, title: `Bambu Lab ${name}`, rest: extra, colour: cleanColour(prop.color || prop.colour), base: baseMaterial(text), finish: finishesOf(text), d: 1.75, est,
        avail: !k.isSoldOut, refill, url: `${url}?id=${k.id}`, img: k.mediaFile?.url || '', brand: 'Bambu Lab',
      };
      // Bulk sale: what you pay per roll once that many rolls are in the cart.
      const steps = (Array.isArray(k.gradientDiscountSkus) ? k.gradientDiscountSkus : [])
        .map((g) => ({ n: Number(g.thresholdValue), each: Number(g.gradientDiscountPrice) })).filter((g) => g.n >= 1 && g.each > 0 && g.each < now).sort((a, b) => a.each - b.each);
      out.push(makeRow({ ...common, kg, price: now, was: now < list ? list : null, steps: steps.map((g) => [g.n, Math.round((1 - g.each / now) * 1e5) / 1e5]) }));
      const best = steps[0];
      if (best?.n > ROLLS.at(-1)) out.push(makeRow({ ...common, kg: kg * best.n, price: best.each * best.n, was: list * best.n, note: `Buy ${best.n}+ rolls` }));
    }
    return out.filter(Boolean);
  }
  // Fallback: the schema.org block, which has the prices but not the bulk steps.
  for (const g of jsonLd(body)) for (const v of g?.hasVariant || []) {
    if (v.offers?.priceCurrency !== 'AUD') continue;
    const [first, ...rest] = String(v.name).split(' / ');
    const name = String(g.name);
    const { kg, est } = parseWeight([rest.join(' '), name], 0, 1);
    out.push(makeRow({
      store, title: `Bambu Lab ${name}`, colour: cleanColour(first.replace(`${name} - `, '')), base: baseMaterial(name), finish: finishesOf(name), d: 1.75, kg, est,
      price: Number(v.offers.price), avail: /InStock/i.test(v.offers.availability || ''), refill: /refill/i.test(v.name), url: v.offers.url || url, img: v.image || '', brand: 'Bambu Lab',
    }));
  }
  return out.filter(Boolean);
}

export async function scanBambu(store, { log }) {
  const index = sitemapLocs(await getText(`${store.base}/sitemap.xml`)).filter((u) => /sitemap_products/.test(u));
  const handles = new Set();
  for (const u of index) for (const p of sitemapLocs(await getText(u))) {
    const h = p.split('/products/')[1]?.split(/[?#]/)[0];
    if (h && WANTED.test(h) && !SKIP.test(h)) handles.add(h);
  }
  if (!handles.size) throw new Error('no filament pages in the sitemap');
  const rows = [];
  for (const h of handles) {
    await wait(PAUSE);
    const got = bambuRows(store, h, await getText(`${store.base}/products/${h}`));
    log(`${store.key} ${h}: ${got.length}`);
    rows.push(...got);
  }
  return { rows };
}
