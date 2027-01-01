import { readFile, writeFile } from 'node:fs/promises';
import { getText, getJson, wait } from './lib.mjs';
import { callStore } from './assistant.mjs';
const A = { address_country: 'AU', address_region: 'NSW', currency: 'AUD' };
await writeFile('out/postage.json', await readFile('.dev-seed.json'));
// 1. Siddament's catalogue
let cursor; let one;
for (let page = 1; page <= 8; page++) {
  const j = await callStore('https://siddament.com.au', 'search_catalog', { catalog: { filters: { available: true }, context: A, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } });
  for (const p of j.products || []) { one ||= p.id; const d = String(p.description?.html || p.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); console.log('C ' + JSON.stringify([p.title, p.handle, p.tags, (p.categories || []).map((c) => c.value.split('/').pop()), p.variants.map((v) => [v.title, v.price.amount / 100, v.list_price?.amount / 100, v.sku]).slice(0, 4), d.slice(0, 220), (d.match(/.{0,40}\d(?:\.\d+)?\s?(?:kg|g)\b.{0,30}/gi) || []).slice(0, 4)])); }
  cursor = j.pagination?.cursor; if (!cursor || j.pagination?.has_next_page === false) break; await wait(1500);
}
for (const [tool, args] of [['get_product', { catalog: { id: one, context: A } }], ['lookup_catalog', { catalog: { ids: [one], context: A } }]]) { try { console.log('D', tool, JSON.stringify(await callStore('https://siddament.com.au', tool, args)).slice(0, 2600)); } catch (e) { console.log('D', tool, e.message); } }
// 2. Postage at JB Hi-Fi, every option it offers
try {
  const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
  for (const [v, q] of [['40430144880841', 1], ['40430144880841', 4]]) {
    let c = await callStore('https://www.jbhifi.com.au', 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: q, item: { id: 'gid://shopify/ProductVariant/' + v } }], context: { ...A, postal_code: '2527' }, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
    for (let i = 0; i < 3 && !c.fulfillment?.methods?.some((m) => m.groups?.some((g) => g.options?.length)); i++) { await wait(3000); c = await callStore('https://www.jbhifi.com.au', 'get_checkout', { id: c.id }); }
    console.log('J', q, JSON.stringify(c.fulfillment).slice(0, 2500)); console.log('J totals', JSON.stringify(c.totals), JSON.stringify(c.messages || []).slice(0, 600));
    await callStore('https://www.jbhifi.com.au', 'cancel_checkout', { id: c.id }).catch(() => {});
    await wait(3000);
  }
} catch (e) { console.log('J', e.message); }
// 3. Listings whose weight looks wrong
for (const u of ['https://www.geeetech.com/products/pla-filament-1-75mm-1kg-spool-3d-printer-filament-4kg-4rolls', 'https://www.geeetech.com/products/petg-filament-1-75mm-1kg-spool-3d-printer-filament-4kg-4rolls', 'https://3dprintersuperstore.com.au/products/up-fila-abs-rainbow-12-pack']) { await wait(700); try { const p = await getJson(u + '.js', { tries: 1 }); console.log('W', p.title, '|', p.options.map((o) => o.name + ': ' + o.values.length).join(', ')); for (const v of p.variants.slice(0, 40)) console.log('W   ', v.id, v.title, '|', v.price / 100, '| grams', v.weight, '|', v.available); console.log('W text', p.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 500)); } catch (e) { console.log('W', u, e.message); } }
// 4. Creality's product page: does it state its free postage?
try { const h = await getText('https://store.creality.com/au/products/hyper-pla', { tries: 1 }); console.log('R', [...h.matchAll(/.{0,70}\$\s?79\b.{0,70}/g)].slice(0, 4).map((m) => m[0]).join(' // ') || 'nothing about $79'); } catch (e) { console.log('R', e.message); }
