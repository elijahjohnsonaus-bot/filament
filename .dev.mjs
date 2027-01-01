// Ask one store for a postage estimate through Shopify's own endpoint for shopping assistants.
import { readFile } from 'node:fs/promises';
import { UA, wait } from './lib.mjs';
const PROFILE = 'https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/rebuild/ucp-agent.json';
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
const list = await call(s.base, 'tools/list', {});
console.log('LIST', list.status, list.body.slice(0, 200));
try { const j = JSON.parse(list.body); for (const t of j.result.tools) console.log('TOOL', t.name, '|', (t.description || '').slice(0, 160).replace(/\n/g, ' ')); const c = j.result.tools.find((t) => t.name === 'create_cart'); console.log('CARTSCHEMA', JSON.stringify(c.inputSchema).slice(0, 6000)); } catch (e) { console.log(e.message); }
await wait(1500);
const dest = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const cart = await tool(s.base, 'create_cart', { cart: { line_items: [{ quantity: 1, item: { id } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament across stores before choosing one' } } });
console.log('CART', cart.status, cart.retry, cart.body.slice(0, 3500));
await wait(1500);
const cart2 = await tool(s.base, 'create_cart', { cart: { line_items: [{ quantity: 1, item: { id } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527' }, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
console.log('CART2', cart2.status, cart2.retry, cart2.body.slice(0, 3500));
