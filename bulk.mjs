// What does a store take off when somebody buys more than one roll?
//
// "Buy 4 and save 15%" is mostly in the cart only, not in a store's price list. So this fills one checkout with ten
// rolls of everything a store sells and reads what comes off each line. A cart that full can earn more than ten rolls
// would. So one product per deal is then asked about on its own: ten rolls, four, two and one.
// Nothing is ever bought, and no name or address is sent: the checkouts are left alone and lapse. It's the same endpoint
// postage.mjs uses, which allows about 100 calls an hour for all stores together. Bambu Lab, Creality and JB Hi-Fi have
// it on their product pages instead, so their own readers in stores/ take it from there.
import { SlowDown, callStore } from './assistant.mjs';
import { ROLLS, packsFor, round2, wait } from './lib.mjs';
import { canAsk } from './postage.mjs';

const CONTEXT = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the price of filament between stores before choosing one' };
const LINES = 40; // products in one checkout
const CARTS = 4; // full checkouts a store gets in a row
const DEALS = 5; // deals asked about on their own
const ASKS_A_SCAN = 45;
const PAUSE = 3000;
const AGAIN = { deals: 18, none: 96 }; // hours until a store is asked again
const BELIEVED = 5; // days. A deal nobody could check for that long may be over

const kindOf = (g) => (g.m === 'PLA' || g.m === 'PETG' ? g.m : 'other');
const pageOf = (g) => g.c[0][1].match(/\/products\/([^/?#]+)/)?.[1] || '';
const idOf = (g) => g.c[0][1].match(/variant=(\d+)/)?.[1];
const packs = (g) => ROLLS.map((n) => packsFor(g.kg, n));
// An answer is about one product at one price, in the store's own currency. When the price changes, it's asked again.
const keyOf = (g, fx = 1) => [pageOf(g), g.kg, fx === 1 ? g.p : round2(g.p / fx)].join('|');

// What comes off each product in a checkout, as a part of its price, and how many of it there were to have. One product can
// be on several lines: "buy 5, get 1 free" splits it.
export function cutsIn(checkout) {
  const found = new Map();
  for (const l of checkout?.line_items || []) {
    const id = String(l.item?.id).match(/\d+$/)?.[0];
    const sum = (type) => (l.totals || []).filter((t) => t.type === type).reduce((all, t) => all + t.amount, 0);
    const x = found.get(id) || { full: 0, off: 0, q: 0 };
    found.set(id, { full: x.full + sum('subtotal'), off: x.off - sum('items_discount'), q: x.q + l.quantity });
  }
  return new Map([...found].map(([id, x]) => [id, { cut: Math.round((x.off / x.full) * 1e5) / 1e5 || 0, q: x.q }]));
}

// lines: [[variant id, how many], ...]
async function fillCart(store, lines) {
  const c = await callStore(store.base, 'create_checkout', { checkout: { currency: 'AUD', line_items: lines.map(([id, quantity]) => ({ quantity, item: { id: `gid://shopify/ProductVariant/${id}` } })), context: CONTEXT } });
  if (!c?.line_items) throw new Error(`no checkout (${(c?.messages || []).map((m) => m.code).join(', ') || 'nothing came back'})`);
  return cutsIn(c);
}

// Finds a store's deals: { off: { product: [for 1, 2, 4 and 10 rolls, as a part of the price] }, asks }
export async function askDeals(store, cards, { log = console.log, pause = PAUSE, fill = fillCart } = {}) {
  let asks = 0;
  const off = {};
  const ask = async (lines) => {
    if (asks) await wait(pause);
    try { const r = await fill(store, lines); asks++; return r; } catch (e) { throw Object.assign(e, { off, asks }); }
  };
  const items = new Map();
  for (const g of [...cards].sort((a, b) => a.pk - b.pk)) { const k = keyOf(g); if (idOf(g) && !g.n && !items.has(k)) items.set(k, { k, g, id: idOf(g), q: packs(g) }); }

  // Full carts, single rolls and packs apart. Some stores only give the best of their deals to a cart, so whatever had
  // nothing off goes in another cart without the rest, until nothing comes off any more.
  const deals = new Map(); // everything of one kind with the same part off is taken to be in the same deal
  for (const pack of [false, true]) {
    let left = [...items.values()].filter((x) => x.g.kg > 1.5 === pack);
    for (let more = true; more && left.length;) {
      more = false;
      for (let i = 0; i < CARTS && i * LINES < left.length; i++) {
        const part = left.slice(i * LINES, (i + 1) * LINES);
        const got = await ask(part.map((x) => [x.id, x.q.at(-1)]));
        for (const x of part) {
          Object.assign(x, { cut: 0, got: 0 }, got.has(x.id) && { cut: got.get(x.id).cut, got: got.get(x.id).q });
          if (x.cut < 0.01) continue;
          more = true;
          x.deal = `${Math.round(x.cut * 100)}|${x.q}`;
          const key = `${x.deal}|${kindOf(x.g)}`;
          deals.set(key, [...(deals.get(key) || []), x]);
        }
        if (!more) break; // nothing off the forty cheapest, so there's nothing to find
      }
      left = left.filter((x) => !x.deal);
    }
  }

  const cost = (x) => x.g.pk * (1 - x.cut);
  const packed = (list) => (list[0].g.kg > 1.5 ? 1 : 0); // single rolls first
  const ranked = [...deals.values()].sort((a, b) => packed(a) - packed(b) || Math.min(...a.map(cost)) - Math.min(...b.map(cost)));
  const near = (a, b) => Math.abs(a - b) < 0.006;
  const one = async (x, i) => (await ask([[x.id, x.q[i]]])).get(x.id)?.cut || 0;
  const known = new Map();
  let same = true; // ten rolls of one product earn what a full cart does
  for (const list of ranked.slice(0, DEALS)) {
    const x = list.find((y) => y.got >= y.q.at(-1)) || list[0]; // one it has enough of
    let cuts = known.get(x.deal); // PETG with the same part off as the PLA: one question shows whether it's the same deal
    const first = cuts?.findIndex(Boolean) ?? -1;
    if (first < 0 || !near(await one(x, first), cuts[first])) {
      cuts = [0, 0, 0, 0];
      for (let i = 3; i >= 0; i--) {
        cuts[i] = i < 3 && x.q[i] === x.q[i + 1] ? cuts[i + 1] : await one(x, i);
        if (cuts[i] < 0.01) { cuts[i] = 0; break; } // fewer rolls won't earn more
      }
      known.set(x.deal, cuts);
    }
    const alike = near(cuts[3], x.cut);
    same &&= alike;
    if (cuts[3]) for (const y of list) off[y.k] = alike ? [...cuts.slice(0, 3), y.cut] : cuts;
    log(`${store.key} deals: ${x.q.map((q, i) => `${q} x ${x.g.kg} kg ${Math.round(cuts[i] * 100)}% off`).join(', ')} | ${list.length} products like ${x.g.t}`);
  }
  for (const list of ranked.slice(DEALS)) if (same) for (const y of list) off[y.k] = [0, 0, 0, y.cut]; // the rest: ten rolls is all that's known
  if (!deals.size) log(`${store.key} deals: none for more rolls`);
  return { off, asks };
}

// Which stores to ask, the ones with deals every day. `known` keeps { at, off, tried, slow } per store.
export function dueForDeals(stores, cardsOf, known, now = Date.now()) {
  const hours = (t) => (now - Date.parse(t || 0)) / 36e5;
  const turn = (r) => (!r ? 3 : r.slow && hours(r.tried) > 0.5 ? 2 : hours(r.tried) < AGAIN.deals ? 0 : Object.keys(r.off || {}).length ? 2 : hours(r.at) > AGAIN.none ? 1 : 0);
  return stores.filter((s) => canAsk(s) && turn(known[s.key]) && cardsOf(s).length).map((s) => [s, known[s.key]])
    .sort(([, a], [, b]) => !!a?.slow - !!b?.slow || turn(b) - turn(a) || Date.parse(a?.tried || 0) - Date.parse(b?.tried || 0)).map(([s]) => s);
}

export async function refreshDeals(stores, cardsOf, known, { log = console.log, max = ASKS_A_SCAN, ...opt } = {}) {
  let asks = 0;
  for (const s of dueForDeals(stores, cardsOf, known)) {
    if (asks >= max) break;
    const now = new Date().toISOString();
    const rec = (known[s.key] ??= {});
    rec.tried = now;
    delete rec.slow;
    try { const r = await askDeals(s, cardsOf(s), { log, ...opt }); asks += r.asks; known[s.key] = { at: now, tried: now, off: r.off }; } catch (e) {
      log(`${s.key} deals: stopped, ${e.message}`);
      asks += e.asks || 0;
      if (!rec.at && Object.keys(e.off || {}).length) Object.assign(rec, { at: now, off: e.off }); // better than nothing
      if (e instanceof SlowDown) { rec.slow = true; break; }
    }
  }
  return asks;
}

// Writes what comes off for 1, 2, 4 and 10 rolls on a card, as parts of its price: q = [0, 0, 0.15, 0.4]
export function addDeals(rec, card, fx = 1, now = Date.now()) {
  delete card.q;
  const off = rec?.off?.[keyOf(card, fx)];
  if (off?.some(Boolean) && now - Date.parse(rec.at) < BELIEVED * 864e5) card.q = off;
}
