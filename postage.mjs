// What does each store charge to post an order to 2527?
//
// Most stores here run on Shopify, which has an endpoint for shopping assistants. Through it we start a checkout
// with a few rolls and a postcode, read the delivery options and cancel it. Nothing is ever bought, and no name,
// email, phone number or street is sent. The endpoint is meant for light use, so a scan asks three stores at most,
// a handful of questions each, and carries on where it left off next time. Then a store gets a month's rest.
// Stores that can't be asked use the postage they publish on their delivery page (`post` in stores.json).
//
// Usage: node postage.mjs --only key,key [--dir out]     asks those stores their next few questions now
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { SlowDown, callStore } from './assistant.mjs';
import { ROLLS, getJson, packsFor, round2, wait } from './lib.mjs';

export { ROLLS, packsFor };

const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' };
const STORES_A_SCAN = 3;
const ASKS_A_SCAN = 5; // per store
const ASKS_A_MONTH = 16; // per store
const PAUSE = 4000;
const CLOSE = 1; // dollars. Near enough to stop asking
const MONTH = 30;

// Stores that charge in another currency are asked, and remembered, in that currency. Otherwise every move in the
// exchange rate would look like a price nobody asked about.
export const inItsMoney = (cards, fx) => (!fx || fx === 1 ? cards : cards.map((g) => ({ ...g, p: round2(g.p / fx) })));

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
  const other = c?.currency && store.currency && c.currency !== store.currency; // it charges in some other currency than its price list
  let way = other ? null : cheapest(c, kg);
  for (let i = 0; !way && !other && cid && i < 4; i++) { await wait(PAUSE); c = await callStore(store.base, 'get_checkout', { id: cid }); way = cheapest(c, kg); }
  if (cid) await callStore(store.base, 'cancel_checkout', { id: cid }).catch(() => {});
  say(way ? `$${way.cost} (${way.by})` : other ? `priced in ${c.currency}` : 'not offered');
  const sum = (type) => (c?.totals || []).filter((t) => t.type === type).reduce((all, t) => all + t.amount, 0) / 100;
  return way ? { cost: way.cost, paid: round2(sum('subtotal') + sum('items_discount') + sum('discount')) || p } : null;
}

const near = (a, b) => Math.abs(a - b) < 0.011;
// Postage doesn't drop when an order gets heavier, or rise when it gets dearer. So every answer also limits what
// other orders can cost: [no less than, no more than].
export function limits(points, kg, price) {
  const most = Math.min(...points.filter((p) => p[0] > kg - 0.011 && p[1] < price + 0.011).map((p) => p[2]));
  const least = Math.max(0, ...points.filter((p) => p[0] < kg + 0.011 && p[1] > price - 0.011).map((p) => p[2]));
  return [Math.min(least, most), most];
}

// An order's price is what's left to pay after money off for more rolls (card.q). That's what free postage goes by.
export const ordersOf = (cards, rolls = ROLLS) => {
  const out = new Map();
  for (const card of cards) for (const n of rolls) { const packs = packsFor(card.kg, n); const o = { card, packs, kg: round2(packs * card.kg), p: round2(packs * card.p * (1 - (card.q?.[ROLLS.indexOf(n)] || 0))) }; out.set(o.kg + '|' + o.p, o); }
  return [...out.values()];
};

// Until 2 January 2027 the answers had the full price of an order in them. Once a store's money off for more rolls is
// known, put in what was paid. Where that's unclear the higher price stays, which can't make postage look too cheap.
// The reduced orders are ones nobody asked about, so there's room for a few more questions.
export function paidNotFull(rec, cards) {
  for (const r of [rec, rec?.next]) {
    if (!r?.points || r.paid) continue;
    r.points = sorted(r.points.map(([kg, p, cost]) => {
      const cuts = cards.flatMap((g) => ROLLS.map((n, i) => [packsFor(g.kg, n), g.q?.[i] || 0]).filter(([k]) => near(k * g.kg, kg) && near(k * g.p, p)).map(([, cut]) => cut));
      return [kg, cuts.length ? round2(p * (1 - Math.min(...cuts))) : p, cost];
    }));
    r.paid = true;
    if (cards.some((g) => g.q)) Object.assign(r, { done: false, asks: Math.min(r.asks || 0, ASKS_A_MONTH - 6) });
  }
}

// The order to ask about next: at the weight where the most is still open, its cheapest first, then its dearest,
// then halfway, which finds the price where free postage starts. Null when there's nothing left to learn.
export function nextAsk(orders, points, asked = new Set()) {
  const open = new Map();
  for (const o of orders) {
    if (asked.has(o)) continue;
    const [least, most] = limits(points, o.kg, o.p);
    if (most - least <= CLOSE) continue;
    if (!open.has(o.kg)) open.set(o.kg, { list: [], score: 0 });
    const size = open.get(o.kg);
    size.list.push(o);
    size.score += postageFor({}, points, o.kg, o.p) ? 1 : 3; // no idea at all counts for more than a rough one
  }
  const size = [...open.values()].sort((a, b) => b.score - a.score)[0]?.list;
  if (!size) return null;
  size.sort((a, b) => a.p - b.p);
  const here = points.filter((p) => near(p[0], size[0].kg));
  if (!here.length) return size[0];
  return here.some((p) => p[1] > size.at(-1).p) ? size[size.length >> 1] : size.at(-1);
}

const sorted = (points) => [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

// Ask a store up to `max` questions. Answers are [kg, price, postage]; `known` are answers to build on and `before`
// how many questions they took. Single packs come first, they matter most.
export async function askStore(store, cards, { log = console.log, known = [], before = 0, max = ASKS_A_SCAN, pause = PAUSE, askOne = ask } = {}) {
  const points = [...known];
  const asked = new Set();
  let asks = 0;
  let missed = 0;
  const [singles, all] = [ordersOf(cards, [1]), ordersOf(cards)];
  const next = () => (before + asks < ASKS_A_MONTH / 2 && nextAsk(singles, points, asked)) || nextAsk(all, points, asked);
  for (let order; asks < max && missed < 3 && (order = next()); asks++) {
    for (const o of [...singles, ...all]) if (o.kg === order.kg && o.p === order.p) asked.add(o);
    let r;
    try { r = await askOne(store, order, log); } catch (e) { throw Object.assign(e, { points: sorted(points), asks }); }
    if (r == null) missed++; else { missed = 0; points.push([order.kg, r.paid ?? order.p, r.cost ?? r]); }
    await wait(pause);
  }
  return { points: sorted(points), asks, done: missed >= 3 || before + asks >= ASKS_A_MONTH || !next() };
}

// ------------------------------------------------------------------ answering

// Postage for an order as { cost, about }, or null when nobody knows. `about` means it's worked out from other orders.
export function postageFor(store, points, kg, price) {
  const r = store.post;
  if (r) {
    const cost = r.free != null && price >= r.free ? 0 : r.flat ?? r.bands?.find(([max]) => kg <= max)?.[1];
    return cost == null ? null : { cost, ...(r.about ? { about: true } : {}) }; // `about`: its page leaves some doubt for 2527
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
// The card is in Australian dollars. `fx` is what one unit of the store's own currency is worth. Free postage goes by
// what's left to pay after money off for more rolls (card.q).
export function addPostage(store, points, card, fx = 1) {
  delete card.po;
  delete card.pa;
  const each = fx === 1 ? card.p : round2(card.p / fx);
  const all = ROLLS.map((n, i) => { const k = packsFor(card.kg, n); return postageFor(store, points, round2(k * card.kg), round2(k * each * (1 - (card.q?.[i] || 0)))); });
  if (all.every((x) => !x)) return;
  card.po = all.map((x) => (x ? round2(x.cost * fx) : null));
  const about = all.flatMap((x, i) => (x?.about ? [i] : []));
  if (about.length) card.pa = about;
}

export const canAsk = (store) => !store.post && ['shopify', 'ucp', undefined].includes(store.type);

// What `postage` keeps per store: { at, points, asks, done, tried, slow }. A finished set of answers stays up until
// the next month's set, kept under `next` while it's being put together, is finished too. `slow` means it said to
// slow down last time, so it goes to the back of the queue.
export async function refreshStore(store, cards, postage, opt = {}) {
  const now = new Date().toISOString();
  const rec = (postage[store.key] ??= {});
  const old = rec.done && rec.points?.length && Date.now() - Date.parse(rec.at) > MONTH * 864e5;
  const work = old ? (rec.next ??= {}) : rec;
  if (rec.done && !old) work.asks = Math.min(work.asks || 0, ASKS_A_MONTH - 4); // a new size turned up, room for a few more questions
  rec.tried = now;
  const keep = (r) => { if (r.points.length) Object.assign(work, { at: now, points: r.points }); work.asks = (work.asks || 0) + r.asks; };
  try {
    const r = await askStore(store, cards.filter((g) => !g.n), { known: work.points, before: work.asks, ...opt });
    delete rec.slow;
    keep(r);
    work.done = r.done;
    if (r.done && old) {
      if (work.points) postage[store.key] = { ...work, tried: now };
      else { delete rec.next; if (Date.now() - Date.parse(rec.at) > 4 * MONTH * 864e5) rec.points = []; } // no answers any more: the old ones get three more months
    }
  } catch (e) { if (e.points) keep(e); if (e instanceof SlowDown) rec.slow = true; throw e; }
  return postage[store.key];
}

// Which stores to ask in this scan: the ones with questions left first (most blanks first), then the ones whose
// answers are a month old, then the ones that now sell a size nobody asked about.
export function dueStores(stores, cardsOf, postage, now = Date.now(), n = STORES_A_SCAN) {
  const days = (t) => (now - Date.parse(t || 0)) / 864e5;
  if (Object.values(postage).some((r) => days(r.tried) < 0.125)) return []; // some were asked in the last three hours
  const turn = (s) => {
    const r = postage[s.key];
    if (!r || !r.done || r.next) return 3;
    if (days(r.at || r.tried) > MONTH && days(r.tried) > (r.points?.length ? 3 : MONTH)) return 2;
    return days(r.tried) > 3 && r.points?.length && cardsOf(s).some((g) => !postageFor(s, r.points, g.kg, g.p)) ? 1 : 0;
  };
  const blanks = (s) => ordersOf(cardsOf(s)).filter((o) => !postageFor(s, postage[s.key]?.points, o.kg, o.p)).length;
  return stores.filter((s) => canAsk(s) && cardsOf(s).length && turn(s)).map((s) => [s, !postage[s.key]?.slow, turn(s), blanks(s), days(postage[s.key]?.tried)])
    .sort((a, b) => b[1] - a[1] || b[2] - a[2] || b[3] - a[3] || b[4] - a[4]).slice(0, n).map(([s]) => s);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const dir = opt('--dir', 'out');
  const only = opt('--only', '').split(',').filter(Boolean);
  const stores = JSON.parse(await readFile(new URL('./stores.json', import.meta.url), 'utf8')).filter((s) => only.includes(s.key));
  const data = JSON.parse(await readFile(`${dir}/prices.json`, 'utf8'));
  let postage = {}; try { postage = JSON.parse(await readFile(`${dir}/postage.json`, 'utf8')); } catch { /* first time */ }
  for (const s of stores.filter(canAsk)) {
    try { await refreshStore(s, inItsMoney(data.groups.filter((g) => g.s === s.key), data.stores.find((x) => x.key === s.key)?.fx), postage); } catch (e) { console.log(`${s.key} postage: stopped, ${e.message}`); if (e instanceof SlowDown) break; }
  }
  await writeFile(`${dir}/postage.json`, JSON.stringify(postage));
  for (const s of stores) console.log(`RESULT ${s.key} ${JSON.stringify(postage[s.key])}`);
}
