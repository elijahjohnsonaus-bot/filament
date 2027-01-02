// What does each checkout take off for 4 and for 10 rolls?
import { readFile } from 'node:fs/promises';
import { wait } from './lib.mjs';
import { callStore } from './assistant.mjs';
const stores = JSON.parse(await readFile('./stores.json', 'utf8'));
const data = await (await fetch('https://raw.githubusercontent.com/elijahjohnsonaus-bot/filament/data/prices.json')).json();
const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const sum = (c, t) => (c.totals || []).filter((x) => x.type === t).reduce((a, x) => a + x.amount, 0) / 100;
async function ask(s, g, n) {
  const id = g.c[0][1].match(/variant=(\d+)/)?.[1];
  if (!id) return 'no id';
  const c = await callStore(s.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: n, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' }, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
  if (c.id) await callStore(s.base, 'cancel_checkout', { id: c.id }).catch(() => {});
  return `${n} x $${g.p}: subtotal ${sum(c, 'subtotal')}, items_discount ${sum(c, 'items_discount')}, discount ${sum(c, 'discount')}, post ${sum(c, 'fulfillment')}, total ${sum(c, 'total')}${c.discounts ? ' ' + JSON.stringify(c.discounts).slice(0, 200) : ''} ${(c.messages || []).map((m) => m.code).filter((x) => !/required$/.test(x)).join(',')}`;
}
await Promise.all(stores.filter((s) => !s.type || ['shopify', 'ucp'].includes(s.type)).map(async (s) => {
  const mine = data.groups.filter((g) => g.s === s.key && g.kg > 0.9 && g.kg < 1.3 && !g.n).sort((a, b) => a.pk - b.pk);
  const pick = [];
  const pages = new Set();
  const many = { jayo: 6, sunlu: 3 }[s.key] || 1;
  for (const g of mine) { const h = g.c[0][1].split('?')[0]; if (!pages.has(h) && pick.length < many) { pages.add(h); pick.push(g); } }
  for (const g of pick) for (const n of [4, 10]) {
    try { console.log(`${s.key} | ${g.t.slice(0, 45)} | ${await ask(s, g, n)}`); } catch (e) { console.log(`${s.key} | ${g.t.slice(0, 45)} | ${n} | ${e.message.slice(0, 100)}`); break; }
    await wait(4000);
  }
}));
