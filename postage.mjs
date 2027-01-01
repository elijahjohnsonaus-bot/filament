// What does each store charge to post an order to 2527?
//
// Most stores here run on Shopify, which has an endpoint for shopping assistants. Through it we start a checkout
// with a few rolls and a postcode, read the delivery options and cancel it. Nothing is ever bought, and no name,
// email, phone number or street is sent. Each store is asked about once a month, three stores per scan at most.
// Stores that can't be asked use the postage they publish on their delivery page (`post` in stores.json).
//
// Usage: node postage.mjs --only key,key [--dir out]     asks those stores now, on top of what's already known
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { SlowDown, callStore } from './assistant.mjs';
import { getJson, round2, wait } from './lib.mjs';

const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const MAX_ASKS = 16;
const PAUSE = 3000;
const CLOSE = 1; // dollars. Near enough to stop asking
const MONTH = 30;

// The order sizes the app offers. Four rolls of a 1 kg product is four packs, of a 5 kg pack it's one.
export const ROLLS = [1, 2, 4, 10];
export const packsFor = (kg, rolls) => (kg > 1.5 ? Math.max(1, Math.round(rolls / kg)) : rolls);

const costOf = (o) => (o.totals || []).find((t) => t.type === 'total')?.amount / 100;
// Not a way to have it delivered to a house in 2527. JB Hi-Fi's checkout, for one, says "No shipping options available" for $0.
const NOT_DELIVERY = /pick[- ]?up|collect\b|local delivery|commercial premises only|^no (?:shipping|delivery)|(?:not|un)available|quote|contact us|calculated/i;

// Cheapest way to have this much filament delivered as { cost, by }, or null. Some checkouts also offer a flat
// satchel, which a spool doesn't fit in. Two parcels from two warehouses are added up.
export function cheapest(checkout, kg = 1) {
  const parcels = (checkout?.fulfillment?.methods || []).filter((m) => m.type === 'shipping').flatMap((m) => m.groups || []).map((g) => (g.options || [])
    .map((o) => ({ by: o.title || '', cost: costOf(o) })).filter((o) => o.cost >= 0 && !NOT_DELIVERY.test(o.by) && !(kg > 0.6 && /satchel/i.test(o.by))).sort((a, b) => a.cost - b.cost)[0]);
  if (!parcels.length || parcels.some((o) => !o)) return null;
  return { cost: round2(parcels.reduce((t, o) => t + o.cost, 0)), by: parcels.map((o) => o.by).join(' + ') };
}

// ------------------------------------------------------------------ asking

async function ask(store, order, log) {
  const { card, packs, kg, p } = order;
  const link = card.c[0][1];
  const say = (what) => log(`${store.key} postage: ${packs} x ${card.kg} kg for $${p} is ${what} | ${card.t}`);
  let id = link.match(/variant=(\d+)/)?.[1];
  try { id ||= (await getJson(`${store.base}/products/${link.match(/\/products\/([^/?#]+)/)?.[1]}.js`, { tries: 1 })).variants?.[0]?.id; } catch { /* gone */ }
  if (!id) return null;
  let c;
  try {
    c = await callStore(store.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: packs, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: CONTEXT, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
  } catch (e) { if (e instanceof SlowDown) throw e; say(`refused (${e.message})`); return null; }
  const cid = c?.id;
  let way = cheapest(c, kg);
  for (let i = 0; !way && cid && i < 4; i++) { await wait(PAUSE); c = await callStore(store.base, 'get_checkout', { id: cid }); way = cheapest(c, kg); }
  if (cid) await callStore(store.base, 'cancel_checkout', { id: cid }).catch(() => {});
  say(way ? `$${way.cost} (${way.by})` : 'not offered');
  return way?.cost ?? null;
}

const near = (a, b) => Math.abs(a - b) < 0.011;
// Postage doesn't drop when an order gets heavier, or rise when it gets dearer. So every answer also limits what
// other orders can cost: [no less than, no more than].
export function limits(points, kg, price) {
  const most = Math.min(...points.filter((p) => p[0] > kg - 0.011 && p[1] < price + 0.011).map((p) => p[2]));
  const least = Math.max(0, ...points.filter((p) => p[0] < kg + 0.011 && p[1] > price - 0.011).map((p) => p[2]));
  return [Math.min(least, most), most];
}

export const ordersOf = (cards, rolls = ROLLS) => {
  const out = new Map();
  for (const card of cards) for (const n of rolls) { const packs = packsFor(card.kg, n); const o = { card, packs, kg: round2(packs * card.kg), p: round2(packs * card.p) }; out.set(o.kg + '|' + o.p, o); }
  return [...out.values()];
};

// The order to ask about next: at the weight where the most are still open, its cheapest first, then its dearest,
// then halfway, which finds the price where free postage starts. Null when there's nothing left to learn.
export function nextAsk(orders, points, asked = new Set()) {
  const open = new Map();
  for (const o of orders) {
    if (asked.has(o)) continue;
    const [least, most] = limits(points, o.kg, o.p);
    if (most - least <= CLOSE) continue;
    if (!open.has(o.kg)) open.set(o.kg, []);
    open.get(o.kg).push(o);
  }
  const size = [...open.values()].sort((a, b) => b.length - a.length)[0];
  if (!size) return null;
  size.sort((a, b) => a.p - b.p);
  const here = points.filter((p) => near(p[0], size[0].kg));
  if (!here.length) return size[0];
  return here.some((p) => p[1] > size.at(-1).p) ? size[size.length >> 1] : size.at(-1);
}

// Answers are [kg, price, postage]. `known` are answers to build on. Single packs come first, they matter most.
export async function askStore(store, cards, { log = console.log, known = [], max = MAX_ASKS, pause = PAUSE, askOne = ask } = {}) {
  const points = [...known];
  let asks = 0;
  for (const [orders, upTo] of [[ordersOf(cards, [1]), max / 2], [ordersOf(cards), max]]) {
    const asked = new Set();
    for (let missed = 0; asks < upTo && missed < 3;) {
      const order = nextAsk(orders, points, asked);
      if (!order) break;
      asked.add(order);
      asks++;
      let cost;
      try { cost = await askOne(store, order, log); } catch (e) { e.points = points; throw e; }
      if (cost == null) missed++; else points.push([order.kg, order.p, cost]);
      await wait(pause);
    }
  }
  return sorted(points);
}
const sorted = (points) => points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

// ------------------------------------------------------------------ answering

// Postage for an order as { cost, about }, or null when nobody knows. `about` means it's worked out from other orders.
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
  // Cheaper than any order this heavy that was asked about. Go by the nearest one, or by what smaller orders pay if that's more.
  const over = points.filter((p) => p[0] > kg - 0.011).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  const smaller = points.filter((p) => p[0] < kg + 0.011 && p[1] < price + 0.011).map((p) => p[2]);
  return over ? { cost: Math.max(over[2], least, ...smaller), about: true } : null; // heavier than everything: no idea
}

// Writes the postage for 1, 2, 4 and 10 rolls on a card: po = [dollars or null, ...], pa = which of them are "about".
export function addPostage(store, points, card) {
  delete card.po;
  delete card.pa;
  const all = ROLLS.map((n) => { const k = packsFor(card.kg, n); return postageFor(store, points, round2(k * card.kg), round2(k * card.p)); });
  if (all.every((x) => !x)) return;
  card.po = all.map((x) => (x ? x.cost : null));
  const about = all.flatMap((x, i) => (x?.about ? [i] : []));
  if (about.length) card.pa = about;
}

// Ask one store and note the answers in `postage`. If the store says to slow down, what was learnt so far is kept
// for next time. If it can't be asked at all, its old answers stay up for four months at most.
export async function refreshStore(store, cards, postage, opt = {}) {
  const now = new Date().toISOString();
  const was = postage[store.key];
  try {
    const points = await askStore(store, cards, { known: was?.next, ...opt });
    if (!points.length) throw new Error('no delivery prices came back');
    postage[store.key] = { at: now, points };
  } catch (e) {
    if (e instanceof SlowDown) { if (e.points?.length) postage[store.key] = { ...was, next: sorted(e.points) }; throw e; }
    postage[store.key] = { ...(Date.now() - Date.parse(was?.at || 0) < 120 * 864e5 ? was : {}), tried: now, error: e.message };
  }
  return postage[store.key];
}

export const canAsk = (store) => !store.post && ['shopify', 'ucp', undefined].includes(store.type);

// Which stores to ask in this scan: new ones first, then the ones asked longest ago. A store asked less than a
// month ago is only asked again if it now sells a size we know nothing about.
export function dueStores(stores, cardsOf, postage, now = Date.now(), n = 3) {
  const days = (s) => (now - Date.parse(postage[s.key]?.tried || postage[s.key]?.at || 0)) / 864e5;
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
  for (const s of stores.filter(canAsk)) {
    try { const r = await refreshStore(s, groups.filter((g) => g.s === s.key), postage, { known: postage[s.key]?.points }); if (r.error) console.log(`${s.key} postage: ${r.error}`); } catch (e) { console.log(`${s.key} postage: stopped, ${e.message}`); break; }
  }
  await writeFile(`${dir}/postage.json`, JSON.stringify(postage));
  for (const s of stores) console.log(`RESULT ${s.key} ${JSON.stringify(postage[s.key]?.next || postage[s.key]?.points || [])}`);
}
