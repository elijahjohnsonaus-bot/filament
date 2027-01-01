// What does each store charge to post one of its packs to 2527?
// Uses the endpoint Shopify gives shopping assistants for exactly this (see https://shopify.dev/docs/agents):
// put one pack in an empty cart, say where it is going, read the delivery options, cancel the cart.
// Nothing is bought, no name, email or street is sent. Slow on purpose, and run rarely: postage seldom changes.
// Usage: node postage.mjs [--dir out] [--only key,key]   writes postage.json
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { UA, wait } from './lib.mjs';

const PROFILE = process.env.AGENT_PROFILE || 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@main/filaoz-agent.json';
const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const PAUSE = 2500;

let n = 0;
export async function callStore(base, name, args, fetchImpl = fetch) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetchImpl(`${base}/api/ucp/mcp`, {
      method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': UA }, signal: AbortSignal.timeout(40000),
      body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { meta: { 'ucp-agent': { profile: PROFILE }, 'idempotency-key': randomUUID() }, ...args } } }),
    });
    if (r.status === 429 && attempt < 2) { await wait(Math.min(Number(r.headers.get('retry-after')) || 30, 120) * 1000); continue; }
    const x = JSON.parse(await r.text());
    if (x.error) throw new Error(x.error.data?.content || x.error.message);
    const j = x.result?.structuredContent || JSON.parse(x.result?.content?.[0]?.text || 'null');
    return j?.cart || j;
  }
}

// Cheapest way to have it delivered (not picked up), in dollars. null while the store is still working it out.
export function cheapest(cart) {
  const options = (cart?.fulfillment?.methods || []).filter((m) => m.type === 'shipping').flatMap((m) => m.groups || []).map((g) => (g.options || [])
    .filter((o) => !/pick[- ]?up|collect|local delivery/i.test(o.title || '')).map((o) => ({ title: o.title, cost: (o.totals || []).find((t) => t.type === 'total')?.amount / 100 })).filter((o) => o.cost >= 0).sort((a, b) => a.cost - b.cost)[0]);
  if (!options.length || options.some((o) => !o)) return null;
  return { title: options.map((o) => o.title).join(' + '), cost: Math.round(options.reduce((t, o) => t + o.cost, 0) * 100) / 100 };
}

async function quote(store, card) {
  const id = card.c[0][1].match(/variant=(\d+)/)?.[1];
  if (!id) return null;
  let cart = await callStore(store.base, 'create_cart', { cart: { line_items: [{ quantity: 1, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: CONTEXT, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
  let best = cheapest(cart);
  for (let i = 0; !best && i < 4 && cart?.id; i++) { await wait(2500 + i * 1500); cart = await callStore(store.base, 'get_cart', { id: cart.id }); best = cheapest(cart); }
  const all = (cart?.fulfillment?.methods || []).flatMap((m) => m.groups || []).flatMap((g) => g.options || []).map((o) => `${o.title} ${(o.totals || []).find((t) => t.type === 'total')?.amount / 100}`);
  if (cart?.id) await callStore(store.base, 'cancel_cart', { id: cart.id }).catch(() => {});
  return { kg: card.kg, p: card.p, cost: best?.cost ?? null, how: best?.title || '', all, warn: (cart?.messages || []).map((m) => m.content).join(' ') };
}

// One quote per pack size, and a second where the dearest pack of that size costs a good bit more (free postage often starts at a price).
export function samples(cards) {
  const byKg = new Map();
  for (const g of cards) if (/variant=\d+/.test(g.c[0][1])) { if (!byKg.has(g.kg)) byKg.set(g.kg, []); byKg.get(g.kg).push(g); }
  return [...byKg.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, l]) => { l.sort((a, b) => a.p - b.p); const lo = l[0]; const hi = l.at(-1); return hi.p > lo.p * 1.35 ? [lo, hi] : [lo]; });
}

if (process.argv[1]?.endsWith('postage.mjs')) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const only = opt('--only', '').split(',').filter(Boolean);
  const data = JSON.parse(await readFile(`${opt('--dir', 'out')}/prices.json`, 'utf8'));
  let out = {}; try { out = JSON.parse(await readFile('postage.json', 'utf8')); } catch { /* first run */ }
  await Promise.all(data.stores.filter((s) => s.count && (!only.length || only.includes(s.key))).map(async (s) => {
    const points = [];
    for (const card of samples(data.groups.filter((g) => g.s === s.key))) {
      await wait(PAUSE);
      try { const q = await quote(s, card); if (q) { points.push(q); console.log(`${s.key} | ${q.kg} kg, $${q.p} | ${q.cost == null ? 'no delivery option' : `$${q.cost} ${q.how}`} | ${q.all.join(' ; ')}${q.warn ? ' | ' + q.warn : ''} | ${card.t}`); } } catch (e) { console.log(`${s.key} | ${card.kg} kg | ${e.message}`); if (!points.length) break; }
    }
    const good = points.filter((q) => q.cost != null).map((q) => [q.kg, q.p, q.cost]);
    if (good.length) out[s.key] = { at: new Date().toISOString().slice(0, 10), points: good };
  }));
  await writeFile('postage.json', JSON.stringify(out, null, 1) + '\n');
}
