// Stores on WooCommerce: the public product list their own shop pages load.
// One request gets the products, another gets every colour and size with its own price and stock.
import { getJson, normaliseProduct, wait } from '../lib.mjs';
import { decode } from './neto.mjs';

const dollars = (prices, key) => Number(prices?.[key]) / 10 ** (prices?.currency_minor_unit ?? 2) || null;

// A WooCommerce product and its variations in the shape of a Shopify feed product.
export function asFeed(p, variations = []) {
  const names = [...new Set(variations.flatMap((v) => v.variation.split(/,\s+(?=[^,:]+:)/).map((x) => x.split(':')[0].trim()).filter(Boolean)))];
  const variant = (v, values = []) => ({
    id: v.id, title: values.join(' / '), ...Object.fromEntries(values.map((x, i) => [`option${i + 1}`, x])), sku: v.sku, grams: Math.round(Number(v.weight || p.weight || 0) * 1000),
    price: dollars(v.prices, 'price'), compare_at_price: dollars(v.prices, 'regular_price'), available: v.is_in_stock && v.is_purchasable !== false, url: decode(v.permalink || p.permalink),
    featured_image: v.images?.[0]?.src ? { src: v.images[0].src } : null,
  });
  return {
    title: decode(p.name), handle: p.slug, vendor: p.brands?.[0]?.name ? decode(p.brands[0].name) : '', product_type: p.categories.map((c) => decode(c.name)).join(', '), tags: [], body_html: `${p.short_description || ''} ${p.description || ''}`,
    options: names.map((name) => ({ name })), image: p.images?.[0]?.src || '',
    variants: variations.length ? variations.map((v) => variant(v, names.map((n) => decode(v.variation.match(new RegExp(`(?:^|, )${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:\\s*(.*?)(?=, [^,:]+:|$)`))?.[1] || '')))) : [variant(p)],
  };
}

export async function scanWoo(store, { log }) {
  const list = async (query) => {
    const out = [];
    for (let page = 1; page <= 30; page++) {
      const batch = await getJson(`${store.base}/wp-json/wc/store/v1/products?per_page=100&page=${page}${query}`);
      out.push(...batch);
      if (batch.length < 100) break;
      await wait(1000);
    }
    return out;
  };
  const products = await list('');
  await wait(1000);
  const variations = Map.groupBy(products.some((p) => p.type === 'variable') ? await list('&type=variation') : [], (v) => v.parent);
  log(`${store.key}: ${products.length} products, ${[...variations.values()].flat().length} variations`);
  const wrong = products.find((p) => p.prices.currency_code !== store.currency);
  if (wrong) throw new Error(`priced in ${wrong.prices.currency_code}`);
  // A product that comes in colours but whose colours didn't come along would show a price nobody can check.
  return { rows: products.filter((p) => p.type !== 'variable' || variations.has(p.id)).flatMap((p) => normaliseProduct(store, asFeed(p, variations.get(p.id)))) };
}
