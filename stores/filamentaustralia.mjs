// Filament Australia (made here). Its robots file points scanners at /api/catalog: price in cents and stock.
import { baseMaterial, finishesOf, getJson, makeRow } from '../lib.mjs';

export function catalogRows(store, j) {
  return Object.entries(j.skus || {}).map(([sku, x]) => {
    const m = sku.match(/^([a-z]+(?:-cf)?)-(.+?)(-r)?$/);
    if (!m || !x?.p) return null;
    const mat = m[1].toUpperCase();
    if (baseMaterial(mat) === 'Other') return null; // bed glue and the like
    const colour = m[2].replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return makeRow({
      store, title: mat, colour, base: baseMaterial(mat), finish: finishesOf(mat), d: 1.75, kg: 1, price: x.p / 100, avail: x.s > 0, refill: Boolean(m[3]),
      url: `${store.base}/${m[1]}/${m[2]}/`, img: '', brand: 'Filament Australia',
    });
  }).filter(Boolean);
}
export const scanFilamentAustralia = async (store) => ({ rows: catalogRows(store, await getJson(`${store.base}/api/catalog`)) });
