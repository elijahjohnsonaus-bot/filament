// What does each store charge to post one of its packs to 2527?
//
// Most stores here run on Shopify, which has an endpoint for shopping assistants. Through it we start a checkout
// with one pack and a postcode, read the delivery options and cancel it. Nothing is ever bought, and no name,
// email, phone number or street is sent. Each store is asked about once a month, two stores per scan at most.
// Stores that can't be asked use the postage they publish on their delivery page (`post` in stores.json).
//
// Usage: node postage.mjs --only key,key [--dir out]     asks those stores now, on top of what's already known
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { SlowDown, callStore } from './assistant.mjs';
import { getJson, round2, wait } from './lib.mjs';

const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const MAX_ASKS = 12;
const PAUSE = 3000;
const CLOSE = 1; // dollars. Near enough to stop asking
const MONTH = 30;

const costOf = (o) => (o.totals || []).find((t) => t.type === 'total')?.amount / 100;
const NOT_DELIVERY = /pick[- ]?up|collect\b|local delivery|commercial premises only/i;

// Cheapest way to have a pack of this weight delivered, or null. Some checkouts also offer a flat satchel, which
// a spool of filament doesn't fit in. Two parcels from two warehouses are added up.
export function cheapest(checkout, kg = 1) {
  const groups = (checkout?.fulfillment?.methods || []).filter((m) => m.type === 'shipping').flatMap((m) => m.groups || []).map((g) => (g.options || [])
    .filter((o) => !NOT_DELIVERY.test(o.title || '') && !(kg > 0.6 && /satchel/i.test(o.title || ''))).map(costOf).filter((c) => c >= 0).sort((a, b) => a - b));
  if (!groups.length || groups.some((g) => !g.length)) return null;
  return round2(groups.reduce((t, g) => t + g[0], 0));
}

// ------------------------------------------------------------------ asking

async function ask(store, card, log) {
  const link = card.c[0][1];
  const id = link.match(/variant=(\d+)/)?.[1] || (await getJson(`${store.base}/products/${link.match(/\/products\/([^/?#]+)/)?.[1]}.js`, { tries: 1 })).variants?.[0]?.id;
  if (!id) return null;
  let c = await callStore(store.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: 1, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: CONTEXT, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
  const cid = c?.id;
  let cost = cheapest(c, card.kg);
  for (let i = 0; cost == null && cid && i < 4; i++) { await wait(PAUSE); c = await callStore(store.base, 'get_checkout', { id: cid }); cost = cheapest(c, card.kg); }
  if (cid) await callStore(store.base, 'cancel_checkout', { id: cid }).catch(() => {});
  log(`${store.key} postage: ${card.kg} kg at $${card.p} is ${cost == null ? 'not offered' : '$' + cost} | ${card.t}`);
  return cost;
}

const near = (a, b) => Math.abs(a - b) < 0.011;
// Postage doesn't drop when a pack gets heavier, or rise when it gets dearer. So every answer also limits what
// the other packs can cost: [no less than, no more than].
export function limits(points, kg, price) {
  const most = Math.min(...points.filter((p) => p[0] > kg - 0.011 && p[1] < price + 0.011).map((p) => p[2]));
  const least = Math.max(0, ...points.filter((p) => p[0] < kg + 0.011 && p[1] > price - 0.011).map((p) => p[2]));
  return [Math.min(least, most), most];
}
const settled = (points, g) => { const [a, b] = limits(points, g.kg, g.p); return b - a <= CLOSE; };

// The pack to ask about next: where the most products are still unsettled, its cheapest pack first, then its
// dearest, then halfway, which finds the price where free postage starts. Null when nothing is left to learn.
export function nextAsk(cards, points, asked = new Set()) {
  const open = new Map();
  for (const g of cards) if (!asked.has(g) && !settled(points, g)) { if (!open.has(g.kg)) open.set(g.kg, []); open.get(g.kg).push(g); }
  const size = [...open.values()].sort((a, b) => b.length - a.length)[0];
  if (!size) return null;
  size.sort((a, b) => a.p - b.p);
  const here = points.filter((p) => near(p[0], size[0].kg));
  if (!here.length) return size[0];
  return here.some((p) => p[1] > size.at(-1).p) ? size[size.length >> 1] : size.at(-1);
}

// Answers are [kg, pack price, postage]. `known` are answers to build on.
export async function askStore(store, cards, { log = console.log, known = [], max = MAX_ASKS, pause = PAUSE, askOne = ask } = {}) {
  const points = [...known];
  const asked = new Set();
  let missed = 0;
  while (asked.size < max && missed < 3) {
    const card = nextAsk(cards, points, asked);
    if (!card) break;
    asked.add(card);
    const cost = await askOne(store, card, log);
    if (cost == null) missed++; else points.push([card.kg, card.p, cost]);
    await wait(pause);
  }
  return points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

// ------------------------------------------------------------------ answering

// Postage for one pack as { cost, about }, or null when nobody knows. `about` means it's worked out from other packs.
export function postageFor(store, points, kg, price) {
  const r = store.post;
  if (r) {
    if (r.free != null && price >= r.free) return { cost: 0 };
    const cost = r.flat ?? r.bands?.find(([max]) => kg <= max)?.[1];
    return cost == null ? null : { cost };
  }
  if (!points?.length) return null;
  const exact = points.find((p) => near(p[0], kg) && near(p[1], price));
  if (exact) return { cost: exact[2] };
  const [least, most] = limits(points, kg, price);
  if (most - least <= CLOSE) return { cost: most };
  if (isFinite(most)) return { cost: most, about: true }; // never make it look cheaper than it may be
  // Cheaper or heavier than anything asked about. Go by the nearest pack that is at least as heavy, if there is one.
  const over = points.filter((p) => p[0] > kg - 0.011).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  return over ? { cost: Math.max(over[2], least), about: true } : null;
}

export const canAsk = (store) => !store.post && ['shopify', 'ucp', 'jbhifi', undefined].includes(store.type);

// Which stores to ask in this scan: new ones first, then the ones asked longest ago. A store whose postage is
// still fresh is asked early only if it now sells a size we know nothing about.
export function dueStores(stores, cardsOf, postage, now = Date.now(), n = 2) {
  const days = (s) => (now - Date.parse(postage[s.key]?.at || 0)) / 864e5;
  return stores.filter((s) => canAsk(s) && cardsOf(s).length)
    .filter((s) => days(s) > MONTH || (days(s) > 3 && cardsOf(s).some((g) => !postageFor(s, postage[s.key]?.points, g.kg, g.p))))
    .sort((a, b) => days(b) - days(a)).slice(0, n);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const dir = opt('--dir', 'out');
  const only = opt('--only', '').split(',').filter(Boolean);
  const stores = JSON.parse(await readFile(new URL('./stores.json', import.meta.url), 'utf8')).filter((s) => only.includes(s.key));
  const { groups } = JSON.parse(await readFile(`${dir}/prices.json`, 'utf8'));
  let postage = {}; try { postage = JSON.parse(await readFile(`${dir}/postage.json`, 'utf8')); } catch { /* first time */ }
  for (const s of stores) {
    try {
      const points = await askStore(s, groups.filter((g) => g.s === s.key), { known: postage[s.key]?.points });
      if (points.length) postage[s.key] = { at: new Date().toISOString(), points };
    } catch (e) { console.log(`${s.key} postage: stopped, ${e.message}`); if (e instanceof SlowDown) break; }
  }
  await writeFile(`${dir}/postage.json`, JSON.stringify(postage));
  for (const s of stores) console.log(`RESULT ${s.key} ${JSON.stringify(postage[s.key]?.points || [])}`);
}
