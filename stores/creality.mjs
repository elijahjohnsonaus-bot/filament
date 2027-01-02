// Creality's Australian store: a custom front end over Shopify, so read each product page's own data.
import { getText, normaliseProduct, wait } from '../lib.mjs';
import { findObject, flightRows, resolve, sitemapLocs } from './next.mjs';

const WANTED = /(?:^|-)(?:pla|petg)(?:-|$)/;
const SKIP = /plate|platform|dryer|build|board|storage|nozzle|test/;
// "Buy 2, 10% off" as the page shows it
const ladder = (body) => [...body.matchAll(/ladder-tier-threshold">\s*Buy (\d+)\s*<[\s\S]{0,300}?class="value">\s*([\d.]+)%/g)].map((m) => [+m[1], +m[2] / 100]);
const num = (v) => (v && typeof v === 'object' ? Number(v.amount) : Number(v));

export function crealityRows(store, handle, body) {
  const rows = flightRows(body);
  const hit = findObject(rows, (o) => o.handle === handle && o.variants?.nodes);
  if (!hit) return [];
  const p = resolve(rows, hit);
  const cur = p.variants.nodes[0]?.price?.currencyCode;
  if (cur && cur !== 'AUD') throw new Error(`priced in ${cur}`);
  return normaliseProduct(store, {
    title: p.title, vendor: 'Creality', product_type: 'Filament', tags: [], handle, options: [], steps: ladder(body), image: p.featuredImage?.url || p.images?.nodes?.[0]?.url || '',
    variants: p.variants.nodes.map((v) => {
      const id = String(v.id || '').split('/').pop();
      return {
        id, title: v.title, price: num(v.price), compare_at_price: num(v.compareAtPrice) || null, available: v.availableForSale, sku: '', grams: 0,
        featured_image: v.image?.url ? { src: v.image.url } : null, url: `${store.base}/products/${handle}?variant=${id}`,
      };
    }),
  });
}

export async function scanCreality(store, { log }) {
  const locs = sitemapLocs(await getText(`${store.base}/sitemap_products.xml`));
  const handles = [...new Set(locs.map((u) => u.split('/products/')[1]?.split(/[?#]/)[0]).filter((h) => h && WANTED.test(h) && !SKIP.test(h)))];
  if (!handles.length) throw new Error('no filament pages in the sitemap');
  const rows = [];
  for (const h of handles) {
    await wait(1800);
    let got = [];
    try { got = crealityRows(store, h, await getText(`${store.base}/products/${h}`)); } catch (e) { if (e.status !== 404) throw e; }
    log(`${store.key} ${h}: ${got.length}`);
    rows.push(...got);
  }
  return { rows };
}
