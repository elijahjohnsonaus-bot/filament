// The real thing, at a few stores: what comes off for more rolls?
import { readFile } from 'node:fs/promises';
import { callStore } from './assistant.mjs';
import { askDeals, cutsIn } from './bulk.mjs';
import { inItsMoney } from './postage.mjs';
import { wait } from './lib.mjs';
const stores = JSON.parse(await readFile('./stores.json', 'utf8'));
const data = await (await fetch('https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/data/prices.json')).json();
const cards = (k) => inItsMoney(data.groups.filter((g) => g.s === k), data.stores.find((s) => s.key === k)?.fx);
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the price of filament between stores before choosing one' };
const fill = async (store, lines) => {
  const t = Date.now();
  const c = await callStore(store.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: lines.map(([id, quantity]) => ({ quantity, item: { id: `gid://shopify/ProductVariant/${id}` } })), context: CONTEXT } });
  if (c?.id) await callStore(store.base, 'cancel_checkout', { id: c.id }).catch((e) => console.log('cancel', e.message));
  const cuts = cutsIn(c);
  const short = lines.filter(([id, q]) => cuts.get(id)?.q < q).length;
  console.log(`   ${store.key}: asked ${lines.length} lines x ${lines[0][1]}, got ${c?.line_items?.length} back, ${short} short of stock, ${Date.now() - t} ms, ${JSON.stringify(c?.totals?.map((x) => [x.type, x.amount / 100]))}, ${[...new Set((c?.messages || []).map((m) => m.code))].join(' ')}`);
  if (!c?.line_items) console.log('   ', JSON.stringify(c).slice(0, 600));
  return cuts;
};
for (const key of process.argv.slice(2)) {
  const store = stores.find((s) => s.key === key);
  try { const r = await askDeals(store, cards(key), { fill }); console.log(`RESULT ${key} ${r.asks} asks, ${Object.keys(r.off).length} products`, JSON.stringify(Object.entries(r.off).slice(0, 60))); } catch (e) { console.log(`RESULT ${key} ${e.message}`); }
  await wait(2000);
}
console.log('CALLS', globalThis.CALLS.length, JSON.stringify(globalThis.CALLS.filter((x) => x[3] !== 200)));
