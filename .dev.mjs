// Ask one store for a postage estimate through Shopify's own endpoint for shopping assistants.
import { readFile } from 'node:fs/promises';
import { UA, wait } from './lib.mjs';
const PROFILE = 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@rebuild/filaoz-agent.json';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
let n = 0;
async function call(base, method, params) {
  const r = await fetch(base + '/api/ucp/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': UA }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
  const t = await r.text();
  return { status: r.status, retry: r.headers.get('retry-after'), body: t };
}
const tool = (base, name, args) => call(base, 'tools/call', { name, arguments: { meta: { 'ucp-agent': { profile: PROFILE } }, ...args } });
const s = d.stores.find((x) => x.key === '3dbro');
const g = d.groups.find((x) => x.s === '3dbro' && x.kg === 1);
const id = 'gid://shopify/ProductVariant/' + g.c[0][1].match(/variant=(\d+)/)[1];
console.log('product', g.t, g.p, id);



await wait(1500);
const dest = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const cart = await tool(s.base, 'create_cart', { cart: { line_items: [{ quantity: 1, item: { id } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament across stores before choosing one' } } });
console.log('CART', cart.status, cart.retry, cart.body.slice(0, 3500));
await wait(1500);
const cart2 = await tool(s.base, 'create_cart', { cart: { line_items: [{ quantity: 1, item: { id } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527' }, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
console.log('CART2', cart2.status, cart2.retry, cart2.body.slice(0, 3500));
// Two stores whose postage is published, to see whether the estimates are right: 3D BRO ($10 under $99), Extruded ($16 for 1 to 3 kg, $22 for 3 to 6).
for (const key of ['extruded', 'snapmaker-au']) for (const q of [1, 4]) {
  const st = d.stores.find((x) => x.key === key); const gr = d.groups.find((x) => x.s === key && x.kg === 1 && /variant=/.test(x.c[0][1]));
  await wait(2500);
  const r = await tool(st.base, 'create_cart', { cart: { line_items: [{ quantity: q, item: { id: 'gid://shopify/ProductVariant/' + gr.c[0][1].match(/variant=(\d+)/)[1] } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527' }, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
  let c; try { c = JSON.parse(r.body).result?.structuredContent?.cart; } catch { /* shown below */ }
  console.log('CART', key, q, gr.p, r.status, c ? JSON.stringify({ totals: c.totals, fulfillment: c.fulfillment, messages: c.messages }).slice(0, 1800) : r.body.slice(0, 600));
}
