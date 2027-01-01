import { readFile } from 'node:fs/promises';
import { UA, wait } from './lib.mjs';
const PROFILE = 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@rebuild/filaoz-agent.json';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
let n = 0;
async function tool(base, name, args) {
  const r = await fetch(base + '/api/ucp/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': UA }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { meta: { 'ucp-agent': { profile: PROFILE } }, ...args } } }) });
  const t = await r.text();
  let j = null; try { const x = JSON.parse(t); j = x.result?.structuredContent || JSON.parse(x.result?.content?.[0]?.text || 'null') || x.error; } catch { /* raw below */ }
  return { status: r.status, retry: r.headers.get('retry-after'), j: j?.cart || j, raw: t };
}
const dest = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const context = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament across stores before choosing one' };
for (const key of ['3dbro', 'extruded', 'snapmaker-au', 'phaser3d']) {
  const st = d.stores.find((x) => x.key === key); const gr = d.groups.find((x) => x.s === key && x.kg === 1 && /variant=/.test(x.c[0][1]));
  const id = 'gid://shopify/ProductVariant/' + gr.c[0][1].match(/variant=(\d+)/)[1];
  for (const q of [1, 4]) {
    await wait(2500);
    const r = await tool(st.base, 'create_cart', { cart: { line_items: [{ quantity: q, item: { id } }], context, fulfillment: { methods: [{ type: 'shipping', destinations: [dest] }] } } });
    console.log('CART', key, `${q} x ${gr.t} $${gr.p}`, r.status, r.retry || '', JSON.stringify({ totals: r.j?.totals, fulfillment: r.j?.fulfillment, messages: r.j?.messages }).slice(0, 2200));
  }
}
