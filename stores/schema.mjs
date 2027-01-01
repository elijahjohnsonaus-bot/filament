// Small shops with a website of their own that describe each product in schema.org data, the way Google asks for it.
// The product pages come from the shop's sitemap.
import { getText, normaliseProduct, wait } from '../lib.mjs';
import { jsonLd, sitemapLocs } from './next.mjs';

// One product page as a Shopify-style feed product, or null.
export function pageProduct(html, url) {
  const item = jsonLd(html).flatMap((x) => x['@graph'] || x).find((x) => /^Product(?:Group)?$/.test(x['@type']));
  if (!item) return null;
  const offer = (v) => [v.offers].flat()[0] || {};
  return {
    title: item.name, vendor: item.brand?.name || '', product_type: 'Filament', tags: [], body_html: item.description || '', options: [{ name: 'Colour' }], image: [item.image].flat()[0] || '',
    variants: (item.hasVariant || [item]).map((v) => ({
      id: v.sku, title: v.color || '', option1: v.color || '', price: offer(v).price, currency: offer(v).priceCurrency, available: /InStock|LimitedAvailability/.test(offer(v).availability), grams: 0, url: offer(v).url || url,
      featured_image: v.image ? { src: [v.image].flat()[0] } : null,
    })),
  };
}

export async function scanSchema(store, { log }) {
  const pages = sitemapLocs(await getText(`${store.base}/sitemap.xml`)).filter((u) => u.startsWith(`${store.base}/products/`)).slice(0, 80);
  const rows = [];
  for (const url of pages) {
    await wait(600);
    const p = pageProduct(await getText(url), url);
    const wrong = p?.variants.find((v) => v.currency !== store.currency);
    if (wrong) throw new Error(`priced in ${wrong.currency}`);
    if (p) rows.push(...normaliseProduct(store, p));
  }
  log(`${store.key}: ${pages.length} product pages`);
  return { rows };
}
