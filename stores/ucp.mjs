// A Shopify store read through the catalogue it offers to shopping assistants (https://shopify.dev/docs/agents).
// Used for Siddament, whose robots file asks for the plain product feed to be left alone.
import { normaliseProduct, wait } from '../lib.mjs';
import { callStore } from '../assistant.mjs';

const dollars = (m) => (m?.amount ? m.amount / 100 : 0);

// The catalogue's product in the shape of a Shopify feed product.
export function asFeed(p) {
  const image = p.media?.find((m) => m.type === 'image')?.url || '';
  return {
    title: p.title, handle: p.handle, vendor: '', product_type: '', tags: p.tags || [], body_html: typeof p.description === 'string' ? p.description : p.description?.html || '',
    options: (p.options || []).map((o) => ({ name: o.name })), image,
    variants: (p.variants || []).map((v) => ({
      id: String(v.id).match(/(\d+)(?:\?|$)/)?.[1], title: v.title, sku: '', grams: 0, price: dollars(v.price), compare_at_price: dollars(v.list_price) || null, available: v.availability?.available !== false, currency: v.price?.currency,
      ...Object.fromEntries((v.options || []).map((o, i) => [`option${i + 1}`, o.label])), featured_image: v.media?.[0]?.url ? { src: v.media[0].url } : null,
    })),
  };
}

export async function scanUcp(store, { log }) {
  const products = new Map();
  let cursor;
  for (let page = 1; page <= 30; page++) {
    const j = await callStore(store.base, 'search_catalog', { catalog: { filters: { available: true }, context: { address_country: 'AU', address_region: 'NSW', currency: store.currency }, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } });
    for (const p of j.products || []) products.set(p.id, asFeed(p));
    log(`${store.key} page ${page}: ${(j.products || []).length} products`);
    cursor = j.pagination?.cursor;
    if (!cursor || j.pagination?.has_next_page === false || !j.products?.length) break;
    await wait(1500);
  }
  const wrong = [...products.values()].flatMap((p) => p.variants).find((v) => v.currency && v.currency !== store.currency);
  if (wrong) throw new Error(`catalogue is priced in ${wrong.currency}`);
  return { rows: [...products.values()].flatMap((p) => normaliseProduct(store, p)) };
}
