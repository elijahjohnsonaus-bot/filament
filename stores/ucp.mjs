// A Shopify store read through the catalogue it offers to shopping assistants (https://shopify.dev/docs/agents).
// Used for Siddament, whose robots file asks for the plain product feed to be left alone.
import { normaliseProduct, wait } from '../lib.mjs';
import { callStore } from '../assistant.mjs';

const dollars = (m) => (m?.amount ? m.amount / 100 : 0);

// The catalogue's product in the shape of a Shopify feed product.
export function asFeed(p, maker = '') {
  const image = p.media?.find((m) => m.type === 'image')?.url || '';
  return {
    title: p.title, handle: p.handle, vendor: maker, product_type: '', tags: p.tags || [], body_html: typeof p.description === 'string' ? p.description : p.description?.html || '',
    options: (p.options || []).map((o) => ({ name: o.name })), image,
    variants: (p.variants || []).map((v) => ({
      id: String(v.id).match(/(\d+)(?:\?|$)/)?.[1], title: v.title, sku: '', grams: 0, price: dollars(v.price), compare_at_price: dollars(v.list_price) || null, available: v.availability?.available !== false, currency: v.price?.currency,
      ...Object.fromEntries((v.options || []).map((o, i) => [`option${i + 1}`, o.label])), featured_image: v.media?.[0]?.url ? { src: v.media[0].url } : null,
    })),
  };
}

async function* pages(store, query) {
  let cursor;
  for (let page = 1; page <= 30; page++) {
    const j = await callStore(store.base, 'search_catalog', { catalog: { ...(query ? { query } : {}), filters: { available: true }, context: { address_country: 'AU', address_region: 'NSW', currency: store.currency }, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } });
    yield j.products || [];
    await wait(1500);
    cursor = j.pagination?.cursor;
    if (!cursor || j.pagination?.has_next_page === false || !j.products?.length) return;
  }
}

// Ask by maker, which also tells who makes what (the catalogue itself doesn't say), and then by plain words. Asked for
// everything at once, it may only hand out a part.
const WORDS = ['filament', 'PLA', 'PETG', ''];

export async function scanUcp(store, { log }) {
  const products = new Map();
  for (const maker of store.makers || []) for await (const batch of pages(store, `vendor:${maker}`)) for (const p of batch) if (!products.has(p.id)) products.set(p.id, asFeed(p, maker));
  const known = products.size;
  for (const word of WORDS) for await (const batch of pages(store, word)) for (const p of batch) if (!products.has(p.id)) products.set(p.id, asFeed(p));
  log(`${store.key}: ${products.size} products, ${known} with a known maker`);
  const wrong = [...products.values()].flatMap((p) => p.variants).find((v) => v.currency && v.currency !== store.currency);
  if (wrong) throw new Error(`catalogue is priced in ${wrong.currency}`);
  return { rows: [...products.values()].flatMap((p) => normaliseProduct(store, p)) };
}
