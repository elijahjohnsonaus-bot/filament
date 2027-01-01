import { readFile } from 'node:fs/promises';
import { callStore } from './postage.mjs';
import { wait } from './lib.mjs';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
const dest = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park', street_address: 'Tongarra Road' };
const context = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const brief = (c) => JSON.stringify({ status: c?.status, groups: (c?.fulfillment?.methods || []).flatMap((m) => m.groups || []).map((g) => (g.options || []).map((o) => `${o.title} ${(o.totals || []).find((t) => t.type === 'total')?.amount / 100}`)), messages: (c?.messages || []).map((m) => `${m.code}: ${m.content}`), totals: (c?.totals || []).filter((t) => /fulfil|total/.test(t.type)).map((t) => t.type + ' ' + t.amount / 100) });
const line = (key) => { const s = d.stores.find((x) => x.key === key); const g = d.groups.find((x) => x.s === key && x.kg === 1 && /variant=/.test(x.c[0][1])); return { s, g, li: [{ quantity: 1, item: { id: 'gid://shopify/ProductVariant/' + g.c[0][1].match(/variant=(\d+)/)[1] } }] }; };
await Promise.all(['3dbro', 'snapmaker-au', 'phaser3d', 'dremc', 'frankly3dp', 'filamenthub'].map(async (key) => {
  const { s, g, li } = line(key);
  try {
    let c = await callStore(s.base, 'create_cart', { cart: { line_items: li, context, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
    console.log('T', key, 'cart+street', g.p, brief(c));
    await wait(4000); c = await callStore(s.base, 'get_cart', { id: c.id }); console.log('T', key, 'cart+street later', brief(c));
    await wait(2000); await callStore(s.base, 'cancel_cart', { id: c.id }).catch((e) => console.log('T', key, 'cancel', e.message));
  } catch (e) { console.log('T', key, 'cart', e.message); }
}));
for (const key of ['3dbro', 'phaser3d']) {
  const { s, g, li } = line(key);
  try {
    await wait(3000);
    let c = await callStore(s.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: li, context, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
    console.log('T', key, 'checkout', g.p, brief(c?.checkout || c));
    const id = (c?.checkout || c)?.id;
    if (id) { await wait(4000); c = await callStore(s.base, 'get_checkout', { id }); console.log('T', key, 'checkout later', brief(c?.checkout || c)); await wait(1500); await callStore(s.base, 'cancel_checkout', { id }).catch((e) => console.log('T', key, 'cancel', e.message)); }
  } catch (e) { console.log('T', key, 'checkout', e.message); }
}
