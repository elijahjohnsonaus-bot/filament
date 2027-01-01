// What does each store charge to post one of its packs to 2527?
// Shopify gives shopping assistants an official way to ask (https://shopify.dev/docs/agents): start a checkout
// with one pack and a destination, read the delivery options, cancel it. Nothing is bought, and no name, email or
// phone number is ever sent. It is slow on purpose, and each store is only asked about once a month.
// Usage: node postage.mjs [--dir out] [--only key,key] [--all]     updates postage.json in that folder
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { UA, round2, wait } from './lib.mjs';

const PROFILE = process.env.AGENT_PROFILE || 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@main/filaoz-agent.json';
const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const BANDS = [0.6, 1.25, 2.5, 3.5, 5.5, 8.5, 12, 22.5]; // kg of filament in the pack
const MAX_ASKS = 8;
const PAUSE = 3000;
export const MONTH = 30 * 864e5;

export class SlowDown extends Error {}
let n = 0;
export async function callStore(base, name, args, fetchImpl = fetch) {
  const r = await fetchImpl(`${base}/api/ucp/mcp`, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'user-agent': UA }, signal: AbortSignal.timeout(40000),
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { meta: { 'ucp-agent': { profile: PROFILE }, 'idempotency-key': randomUUID() }, ...args } } }),
  });
  if (r.status === 429) throw new SlowDown(`asked to slow down for ${r.headers.get('retry-after') || '?'} s`);
  const x = JSON.parse(await r.text());
  if (x.error) throw new Error(x.error.data?.content || x.error.message);
  const j = x.result?.structuredContent || JSON.parse(x.result?.content?.[0]?.text || 'null');
  return j?.checkout || j?.cart || j;
}

const costOf = (o) => (o.totals || []).find((t) => t.type === 'total')?.amount / 100;
export const deliveryOptions = (c) => (c?.fulfillment?.methods || []).filter((m) => m.type === 'shipping').flatMap((m) => m.groups || []).map((g) => (g.options || [])
  .filter((o) => !/pick[- ]?up|collect|local delivery|\bcommercial premises only\b/i.test(o.title || '')).map((o) => ({ title: o.title, cost: costOf(o) })).filter((o) => o.cost >= 0).sort((a, b) => a.cost - b.cost));
// Cheapest way to have it delivered. Two parcels from two warehouses are added up.
export function cheapest(c) {
  const groups = deliveryOptions(c);
  if (!groups.length || groups.some((g) => !g.length)) return null;
  return { title: groups.map((g) => g[0].title).join(' + '), cost: round2(groups.reduce((t, g) => t + g[0].cost, 0)) };
}

async function ask(store, card, log) {
  const id = card.c[0][1].match(/variant=(\d+)/)[1];
  const at = { type: 'shipping', destinations: [HOME] };
  let c = await callStore(store.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: 1, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: CONTEXT, fulfillment: { methods: [at] } } });
  const cid = c?.id;
  let best = cheapest(c);
  for (let i = 0; !best && cid && i < 4; i++) { await wait(3000); c = await callStore(store.base, 'get_checkout', { id: cid }); best = cheapest(c); }
  log(`${store.key} | ${card.kg} kg, $${card.p} | ${best ? `$${best.cost} ${best.title}` : 'no delivery option'} | ${deliveryOptions(c).flat().map((o) => `${o.title} ${o.cost}`).join(' ; ')} | ${card.t}`);
  if (cid) await callStore(store.base, 'cancel_checkout', { id: cid }).catch(() => {});
  return best;
}

// One ask per pack size, then the dearest packs, because postage often drops or goes free above a price.
export function samples(cards) {
  const usable = cards.filter((g) => /variant=\d+/.test(g.c[0][1]));
  const out = [];
  for (let i = 0; i < BANDS.length; i++) {
    const band = usable.filter((g) => g.kg <= BANDS[i] && g.kg > (BANDS[i - 1] || 0)).sort((a, b) => a.p - b.p || b.kg - a.kg);
    if (band.length) out.push({ band: BANDS[i], card: band[0] });
    if (band.length > 1 && band.at(-1).p > band[0].p * 1.5) out.push({ band: BANDS[i], card: band.at(-1), extra: true });
  }
  return out.sort((a, b) => Boolean(a.extra) - Boolean(b.extra)).slice(0, MAX_ASKS);
}

export async function askStore(store, cards, log = console.log) {
  const points = [];
  for (const { band, card } of samples(cards)) {
    await wait(PAUSE);
    const best = await ask(store, card, log);
    if (best) points.push([band, card.p, best.cost]);
  }
  return points;
}

// ------------------------------------------------------------------ using it

// Postage in dollars for one pack, or null when nobody knows. `rule` is what the store publishes (see stores.json), `points` is what it answered.
export function postageFor(store, points, kg, price) {
  const r = store.post;
  if (r) {
    if (r.free != null && price >= r.free) return 0;
    if (r.flat != null) return r.flat;
    const step = (r.bands || []).find(([max]) => kg <= max);
    if (step) return step[1];
  }
  const fits = (points || []).filter(([max]) => max >= kg);
  if (!fits.length) return null;
  const band = Math.min(...fits.map((p) => p[0]));
  const same = fits.filter((p) => p[0] === band).sort((a, b) => a[1] - b[1]);
  // Between a cheap pack that pays postage and a dear one that doesn't, only the far side of the dear one is sure to be free.
  return [...same].reverse().find((p) => price >= p[1])?.[2] ?? same[0][2];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const dir = opt('--dir', 'out');
  const only = opt('--only', '').split(',').filter(Boolean);
  const data = JSON.parse(await readFile(`${dir}/prices.json`, 'utf8'));
  let out = {}; try { out = JSON.parse(await readFile(`${dir}/postage.json`, 'utf8')); } catch { /* first time */ }
  const queue = data.stores.filter((s) => s.count && (!only.length || only.includes(s.key)));
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let s; (s = queue.shift());) {
      try { const points = await askStore(s, data.groups.filter((g) => g.s === s.key)); if (points.length) out[s.key] = { at: new Date().toISOString().slice(0, 10), points }; } catch (e) { console.log(`${s.key} | stopped: ${e.message}`); }
    }
  }));
  await writeFile(`${dir}/postage.json`, JSON.stringify(out) + '\n');
  console.log('RESULT ' + JSON.stringify(out));
}
