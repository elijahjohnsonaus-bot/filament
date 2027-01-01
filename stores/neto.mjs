// Stores on Maropost (Neto): category pages with schema.org tags on every product tile.
import { getText, normaliseProduct, wait } from '../lib.mjs';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = (s) => String(s || '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, h, n) => (d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[n.toLowerCase()] ?? m));
const pick = (s, re) => decode((s.match(re) || [])[1]).trim();

export function netoProducts(store, body) {
  const out = [];
  for (const [a] of body.matchAll(/<article class="wrapper-thumbnail[^"]*col-sm-\d[\s\S]*?<\/article>/g)) {
    const title = pick(a, /itemprop="name"[^>]*>\s*(?:<a[^>]*>)?\s*([^<]+)/);
    const url = pick(a, /<a href="([^"]+)"/);
    const price = Number(pick(a, /itemprop="price"[^>]*content="([\d.]+)"/));
    if (!title || !url || !price || pick(a, /itemprop="priceCurrency" content="(\w+)"/) !== store.currency) continue;
    const img = pick(a, /<img src="([^"]+)"/);
    out.push({
      title, vendor: pick(a, /itemprop="brand" content="([^"]*)"/), product_type: 'Filament', tags: [], handle: url, options: [], image: img ? new URL(img, store.base).href : '',
      variants: [{
        id: pick(a, /itemprop="mpn" content="([^"]*)"/), title: '', price, compare_at_price: Number(pick(a, /rrp-thumb">\$([\d.,]+)/).replace(/,/g, '')) || null,
        available: /itemprop="availability" content="in_stock"/.test(a), sku: '', grams: 0, url: new URL(url, store.base).href,
      }],
    });
  }
  return out;
}

export async function scanNeto(store, { log }) {
  const seen = new Map();
  for (const path of store.paths) {
    for (let page = 1; page <= 15; page++) {
      await wait(1300); // its robots file asks for a second between pages
      const got = netoProducts(store, await getText(`${store.base}${path}?pgnum=${page}`));
      const fresh = got.filter((p) => !seen.has(p.handle));
      fresh.forEach((p) => seen.set(p.handle, p));
      log(`${store.key} ${path} page ${page}: ${fresh.length} new`);
      if (!fresh.length) break;
    }
  }
  return { rows: [...seen.values()].flatMap((p) => normaliseProduct(store, p)) };
}
