import test from 'node:test';
import assert from 'node:assert/strict';
import { SlowDown } from '../assistant.mjs';
import { addDeals, askDeals, cutsIn, dueForDeals, refreshDeals } from '../bulk.mjs';

let id = 100;
const card = (page, p, more = {}) => ({ t: page, kg: 1, p, pk: p / (more.kg || 1), c: [['Black', `/products/${page}?variant=${++id}`]], ...more });
// A made-up store: `rule(card, how many of it, rolls in the whole cart, everything in it)` is the part that comes off.
const shop = (cards, rule, stock = {}) => {
  const byId = new Map(cards.map((g) => [g.c[0][1].match(/variant=(\d+)/)[1], g]));
  const asked = [];
  const fill = async (store, lines) => {
    asked.push(lines.length === 1 ? `${byId.get(lines[0][0]).t} x ${lines[0][1]}` : `${lines.length} things`);
    const got = lines.map(([v, q]) => [v, Math.min(q, stock[byId.get(v).t] ?? 99)]);
    const rolls = got.reduce((a, [, q]) => a + q, 0);
    return new Map(got.map(([v, q]) => [v, { cut: rule(byId.get(v), q, rolls, got.map(([x]) => byId.get(x))), q }]));
  };
  return { asked, learn: () => askDeals({ key: 'x' }, cards, { fill, pause: 0, log: () => {} }) };
};
const show = (r) => Object.fromEntries(Object.entries(r.off).map(([k, v]) => [k.split('|')[0], v]));
const tiers = (list) => (n) => list.findLast(([from]) => n >= from)?.[1] || 0;

test('reads what comes off each line of a checkout', () => {
  const line = (v, q, full, off) => ({ item: { id: `gid://shopify/ProductVariant/${v}` }, quantity: q, totals: [{ type: 'subtotal', amount: full }, ...(off ? [{ type: 'items_discount', amount: -off }] : []), { type: 'total', amount: full - off }] });
  assert.deepEqual([...cutsIn({ line_items: [line(1, 10, 18950, 7580), line(2, 4, 7600, 456), line(3, 10, 17000, 0)] })], [['1', { cut: 0.4, q: 10 }], ['2', { cut: 0.06, q: 4 }], ['3', { cut: 0, q: 10 }]]);
  const free = { line_items: [line(7, 7, 12600, 756), line(7, 1, 1800, 1800), line(7, 2, 3600, 324)] };
  assert.deepEqual([...cutsIn(free)], [['7', { cut: 0.16, q: 10 }]], 'buy some, get one free');
  assert.equal(cutsIn(null).size, 0);
});

test('mix and match: one product tells what the whole deal takes off', async () => {
  const deal = tiers([[4, 0.15], [10, 0.4]]);
  const cards = [card('pla', 18.95, { m: 'PLA' }), card('pla-plus', 21, { m: 'PLA' }), card('petg', 22, { m: 'PETG' }), card('glue', 9)];
  const s = shop(cards, (g, q, rolls) => (g.t === 'glue' ? 0 : deal(rolls)));
  const r = await s.learn();
  assert.deepEqual(s.asked, ['4 things', 'glue x 10', 'pla x 10', 'pla x 4', 'pla x 2', 'petg x 4']);
  assert.deepEqual(show(r), { pla: [0, 0, 0.15, 0.4], 'pla-plus': [0, 0, 0.15, 0.4], petg: [0, 0, 0.15, 0.4] });
  assert.equal(r.asks, 6);
  // The same 40% for ten, but the PETG has nothing off for four.
  const apart = shop([card('pla', 18.95, { m: 'PLA' }), card('petg', 22, { m: 'PETG' })], (g, q, rolls) => (g.t === 'petg' ? tiers([[10, 0.4]]) : deal)(rolls));
  assert.deepEqual(show(await apart.learn()), { pla: [0, 0, 0.15, 0.4], petg: [0, 0, 0, 0.4] });
});

test("a full cart earns more than ten rolls do, so that isn't what it says", async () => {
  const deal = tiers([[6, 0.1], [10, 0.2], [20, 0.5]]);
  const r = await shop([card('pla', 20), card('petg', 22), card('abs', 30)], (g, q, rolls) => deal(rolls)).learn();
  assert.deepEqual(show(r), { pla: [0, 0, 0, 0.2], petg: [0, 0, 0, 0.2], abs: [0, 0, 0, 0.2] });
});

test('two deals at once, money off a single roll, and ten for one price', async () => {
  const jayo = await shop([card('new', 18), card('old', 19), card('old2', 20)], (g, q, rolls) => tiers([[4, 0.06], [10, g.t === 'new' ? 0.16 : 0.15]])(rolls)).learn();
  assert.deepEqual(show(jayo), { new: [0, 0, 0.06, 0.16], old: [0, 0, 0.06, 0.15], old2: [0, 0, 0.06, 0.15] });
  const flash = shop([card('petg', 36.99)], () => 0.2);
  assert.deepEqual([show(await flash.learn()), flash.asked], [{ petg: [0.2, 0.2, 0.2, 0.2] }, ['petg x 10', 'petg x 10', 'petg x 4', 'petg x 2', 'petg x 1']]);
  // Any ten for $149: every price is a part of its own. Five are looked into, the others get what the full cart said.
  const cards = [28.95, 27.95, 26, 25, 24, 23, 22].map((p, i) => card('p' + i, p));
  const ten = await shop(cards, (g, q) => (q >= 10 ? +(1 - 14.9 / g.p).toFixed(5) : 0)).learn();
  assert.deepEqual(show(ten).p0, [0, 0, 0, 0.48532]);
  assert.equal(Object.keys(ten.off).length, 7);
});

test('a store that only gives a cart the best of its deals', async () => {
  // 20% off boxes of twelve, 30% off ten rolls of PLA, 10% off ten rolls of PETG. Never two of them at once.
  const deal = (g, q, rolls, cart) => { const best = cart.some((x) => x.kg === 12) ? 'box' : cart.some((x) => x.m === 'PLA') ? 'PLA' : 'PETG'; return best === 'box' ? (g.kg === 12 ? 0.2 : 0) : g.m === best && q >= 10 ? { PLA: 0.3, PETG: 0.1 }[best] : 0; };
  const r = await shop([card('box', 155, { kg: 12 }), card('pla', 16, { m: 'PLA' }), card('petg', 17, { m: 'PETG' }), card('tpu', 30, { m: 'TPU' })], deal).learn();
  assert.deepEqual(show(r), { box: [0.2, 0.2, 0.2, 0.2], pla: [0, 0, 0, 0.3], petg: [0, 0, 0, 0.1] });
});

test('asks about something the store has ten of, and about packs by the pack', async () => {
  const deal = tiers([[10, 0.3]]);
  const s = shop([card('few', 15), card('plenty', 16)], (g, q, rolls) => deal(rolls), { few: 3 });
  assert.deepEqual(show(await s.learn()), { few: [0, 0, 0, 0.3], plenty: [0, 0, 0, 0.3] });
  assert.equal(s.asked[1], 'plenty x 10');
  const five = shop([card('big', 78, { kg: 5 })], (g, q) => (q >= 2 ? 0.1 : 0));
  assert.deepEqual([show(await five.learn()), five.asked], [{ big: [0, 0, 0, 0.1] }, ['big x 2', 'big x 2', 'big x 1']]);
});

test('no deals takes one question, however many products there are', async () => {
  const s = shop(Array.from({ length: 90 }, (_, i) => card('p' + i, 20 + i)), () => 0);
  const r = await s.learn();
  assert.deepEqual([r, s.asked], [{ off: {}, asks: 1 }, ['40 things']]);
  const big = shop(Array.from({ length: 90 }, (_, i) => card('p' + i, 20 + i)), (g, q, rolls) => tiers([[10, 0.1]])(rolls));
  assert.equal(Object.keys((await big.learn()).off).length, 90);
  assert.deepEqual(big.asked.slice(0, 3), ['40 things', '40 things', '10 things']);
});

test('asks new stores first, then the ones with deals every day, and the rest twice a week', async () => {
  const now = Date.parse('2027-02-20T00:00:00Z');
  const ago = (h) => new Date(now - h * 36e5).toISOString();
  const rec = (h, off = {}, more = {}) => ({ at: ago(h), tried: ago(h), off, ...more });
  const some = { 'a|1|20': [0, 0, 0, 0.1] };
  const stores = ['none', 'none-old', 'deal', 'deal-old', 'deal-older', 'new', 'slow'].map((key) => ({ key })).concat({ key: 'rule', post: { flat: 8 } }, { key: 'bambu', type: 'bambu' });
  const known = { none: rec(50), 'none-old': rec(100), deal: rec(5, some), 'deal-old': rec(20, some), 'deal-older': rec(30, some), slow: rec(2, some, { slow: true }) };
  assert.deepEqual(dueForDeals(stores, () => [1], known, now).map((s) => s.key), ['new', 'deal-older', 'deal-old', 'none-old', 'slow']);
  assert.deepEqual(dueForDeals(stores, () => [], known, now), []);
});

test('stops when told to slow down or when it has asked enough, and keeps what it knew', async () => {
  const cards = { a: [card('a', 20)], b: [card('b', 20)], c: [card('c', 20)] };
  const stores = Object.keys(cards).map((key) => ({ key }));
  const opt = { pause: 0, log: () => {} };
  const known = { b: { at: '2027-01-01T00:00:00.000Z', tried: '2027-01-01T00:00:00.000Z', off: { old: [0, 0, 0, 0.1] } } };
  let n = 0;
  const fill = async (s, lines) => { n++; if (s.key === 'b') throw new SlowDown('asked to slow down'); return new Map(lines.map(([v, q]) => [v, { cut: 0, q }])); };
  await refreshDeals(stores, (s) => cards[s.key], known, { ...opt, fill });
  assert.deepEqual([n, known.a.off, known.c.off, known.b.slow, known.b.off], [3, {}, {}, true, { old: [0, 0, 0, 0.1] }]);
  // Told to slow down halfway: what it found out by then is kept, and it goes on at the next scan.
  const half = {};
  let m = 0;
  await refreshDeals([{ key: 'h' }], () => [card('pla', 20, { m: 'PLA' }), card('petg', 21, { m: 'PETG' })], half, { ...opt, fill: async (s, lines) => { if (++m === 5) throw new SlowDown('asked to slow down'); return new Map(lines.map(([v, q]) => [v, { cut: lines.length > 1 || q >= 4 ? 0.1 : 0, q }])); } });
  assert.deepEqual([Object.keys(half.h.off), half.h.slow], [['pla|1|20'], true]);
  n = 0;
  const few = {};
  await refreshDeals(stores, (s) => cards[s.key], few, { ...opt, max: 2, fill: async (s, lines) => { n++; return new Map(lines.map(([v, q]) => [v, { cut: 0, q }])); } });
  assert.deepEqual([n, Object.keys(few)], [2, ['a', 'b']]);
  await refreshDeals([{ key: 'z' }], () => [card('z', 1)], few, { ...opt, fill: async () => { throw new Error('HTTP 500'); } });
  assert.deepEqual([few.z.off, few.z.slow, !!few.z.tried], [undefined, undefined, true]);
});

test('goes on a card for the price it was asked at, and not for ever', () => {
  const at = '2027-02-20T00:00:00.000Z';
  const now = Date.parse(at) + 36e5;
  const rec = { at, off: { 'pla|1|18.95': [0, 0, 0.15, 0.4] } };
  const g = { ...card('pla', 18.95), q: 'old' };
  addDeals(rec, g, 1, now);
  assert.deepEqual(g.q, [0, 0, 0.15, 0.4]);
  addDeals(rec, g, 1, now + 6 * 864e5);
  assert.ok(!('q' in g));
  const other = { ...card('pla', 17.5) };
  addDeals(rec, other, 1, now);
  assert.ok(!('q' in other), 'the price changed since');
  const usd = { ...card('pla', +(18.95 * 1.5433).toFixed(2)) };
  addDeals(rec, usd, 1.5433, now);
  assert.ok(usd.q, 'a store that charges in US dollars');
  addDeals(undefined, g, 1, now);
  assert.ok(!('q' in g));
});
