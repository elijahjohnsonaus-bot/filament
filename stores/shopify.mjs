// Any store on Shopify: its public product feed, or just its filament collections.
import { getJson, normaliseProduct, shopHeaders, wait } from '../lib.mjs';

export async function scanShopify(store, { rate, log }) {
  const fx = await rate(store.currency);

  const products = new Map();
  for (const path of store.collections?.length ? store.collections.map((c) => `/collections/${c}`) : ['']) {
    for (let page = 1; page <= 40; page++) {
      const j = await getJson(`${store.base}${path}/products.json?limit=250&page=${page}&country=AU`, { headers: shopHeaders() });
      const batch = j.products || [];
      for (const p of batch) products.set(p.id, p);
      log(`${store.key} ${path || '/'} page ${page}: ${batch.length} products`);
      if (batch.length < 250) break;
      await wait(600);
    }
    await wait(400);
  }
  return { rows: [...products.values()].flatMap((p) => normaliseProduct({ ...store, fx }, p)), fx };
}
