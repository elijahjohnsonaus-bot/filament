import test from 'node:test';
import assert from 'node:assert/strict';
import { SlowDown, callStore } from '../assistant.mjs';
import { addPostage, canAsk, cheapest, dueStores, inItsMoney, ordersOf, packsFor, paidNotFull, postageFor, refreshStore } from '../postage.mjs';
import { asFeed, scanUcp } from '../stores/ucp.mjs';

const quiet = () => {};
const card = (kg, p, t = 'PLA') => ({ kg, p, t, c: [['Black', '/products/a?variant=1']] });
const options = (...groups) => ({ fulfillment: { methods: [{ type: 'shipping', groups: groups.map((g) => ({ options: g.map(([title, dollars]) => ({ title, totals: [{ type: 'total', amount: Math.round(dollars * 100) }] })) })) }] } });

test('takes the cheapest real delivery, not pick-up, a satchel or "nothing available"', () => {
  assert.equal(cheapest(options([['Standard', 9.95], ['Express', 14]])).cost, 9.95);
  assert.equal(cheapest(options([['Free local pickup', 0], ['Aramex', 9.42]])).cost, 9.42);
  const satchel = options([['[Aramex]Satchel A4', 10.63], ['[Aramex]Parcel', 12.31]]);
  assert.equal(cheapest(satchel, 1).cost, 12.31);
  assert.equal(cheapest(satchel, 0.5).cost, 10.63);
  assert.equal(cheapest(options([['Standard', 10]], [['Standard', 12]])).cost, 22);
  assert.equal(cheapest(options([['No shipping options available', 0]])), null);
  assert.equal(cheapest(options([])), null);
  assert.equal(cheapest({}), null);
});

test('four rolls is four singles, two 2 kg packs or one 5 kg pack', () => {
  assert.deepEqual([1, 0.5, 2, 5, 10].map((kg) => packsFor(kg, 4)), [4, 4, 2, 1, 1]);
  assert.deepEqual([1, 5].map((kg) => packsFor(kg, 10)), [10, 2]);
});

// Made-up stores that charge by a rule. Asking has to find that rule out in a handful of questions a day.
const learn = async (cards, rule) => {
  const postage = {};
  let asks = 0;
  let rounds = 0;
  do { const before = asks; await refreshStore({ key: 'x' }, cards, postage, { log: quiet, pause: 0, askOne: async (s, o) => { asks++; return rule(o.kg, o.p); } }); rounds++; assert.ok(asks - before <= 5, 'too many questions at once'); } while (!postage.x.done);
  return { asks, rounds, points: postage.x.points || [] };
};
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => +(from + i * step).toFixed(2));

test('finds out a flat fee with free postage over $99', async () => {
  const cards = range(18.95, 95, 2.5).map((p) => card(1, p));
  const rule = (kg, p) => (p >= 99 ? 0 : 10);
  const { asks, points } = await learn(cards, rule);
  assert.ok(asks <= 16, asks + ' asks');
  let wrong = 0;
  for (const o of ordersOf(cards)) { const a = postageFor({}, points, o.kg, o.p); assert.ok(a, `nothing for ${o.kg} kg at $${o.p}`); if (Math.abs(a.cost - rule(o.kg, o.p)) > 1) { assert.ok(a.about, 'a wrong answer must say "about"'); assert.ok(a.cost > rule(o.kg, o.p), 'never cheaper than it is'); wrong++; } }
  assert.ok(wrong <= 4, wrong + ' wrong');
});

test('finds out postage that goes by weight', async () => {
  const cards = [...range(20, 60, 4).map((p) => card(1, p)), card(0.5, 30), card(3, 80), card(5, 120)];
  const rule = (kg) => (kg <= 0.5 ? 9 : kg <= 3 ? 12 : kg <= 5 ? 16 : 30);
  const { points } = await learn(cards, rule);
  for (const o of ordersOf(cards)) assert.equal(postageFor({}, points, o.kg, o.p).cost, rule(o.kg, o.p), `${o.kg} kg`);
});

test('always free needs next to no asking, and a store that never answers is left alone', async () => {
  const cards = range(20, 60, 4).map((p) => card(1, p));
  const free = await learn(cards, () => 0);
  assert.ok(free.asks <= 4, free.asks + ' asks');
  assert.equal(postageFor({}, free.points, 4, 100).cost, 0);
  const silent = await learn(cards, () => null);
  assert.deepEqual([silent.asks, silent.rounds, silent.points], [3, 1, []]);
});

test('published rules, and what to say when nobody knows', () => {
  const bambu = { post: { flat: 8, free: 77 } };
  assert.deepEqual([[1, 24], [4, 96], [1, 77]].map(([kg, p]) => postageFor(bambu, null, kg, p).cost), [8, 0, 0]);
  const gear = { post: { bands: [[1.1, 10]] } };
  assert.equal(postageFor(gear, null, 1, 30).cost, 10);
  assert.equal(postageFor(gear, null, 4, 120), null);
  assert.equal(postageFor({}, undefined, 1, 20), null);
  assert.equal(postageFor({}, [[1, 20, 10]], 5, 100), null); // heavier than anything we know
  assert.deepEqual(postageFor({}, [[1, 20, 10], [4, 80, 0]], 1, 15), { cost: 10, about: true }); // cheaper than anything we know
  assert.deepEqual(postageFor({}, [[1, 15, 13], [2, 30, 26], [4, 86, 0]], 4, 60), { cost: 26, about: true }); // free at $86 says nothing about $60
});

test('puts the postage for 1, 2, 4 and 10 rolls on a card', () => {
  const g = { ...card(1, 24), po: 'old', pa: 'old' };
  addPostage({ post: { flat: 8, free: 77 } }, null, g);
  assert.deepEqual([g.po, g.pa], [[8, 8, 0, 0], undefined]);
  addPostage({}, [[1, 20, 10], [1, 50, 10], [4, 80, 14]], g);
  // $96 might be enough for free postage at a store where only an $80 order was asked about, so that's "about" too.
  assert.deepEqual([g.po, g.pa], [[10, 14, 14, null], [1, 2]]);
  addPostage({}, undefined, g);
  assert.ok(!('po' in g) && !('pa' in g));
  // Four at 25% off come to $72, which isn't enough for free postage over $77.
  const less = { ...card(1, 24), q: [0, 0.15, 0.25, 0.45] };
  addPostage({ post: { flat: 8, free: 77 } }, null, less);
  assert.deepEqual(less.po, [8, 8, 8, 0]);
});

test('free postage goes by what is left to pay after money off for more rolls', async () => {
  // $7, free from $77 to pay. 15% off for four, 40% off for ten.
  const q = [0, 0, 0.15, 0.4];
  const cards = [18.95, 19.95, 22.95, 24.95].map((p) => ({ ...card(1, p), q }));
  const full = { x: { points: [[1, 18.95, 7], [4, 75.8, 7], [4, 99.8, 0], [5, 77.95, 0], [10, 189.5, 0]], asks: 16, done: true } };
  const old = { ...card(1, 19.95), q };
  paidNotFull(full.x, [...cards, card(5, 77.95)]);
  assert.deepEqual(full.x.points, [[1, 18.95, 7], [4, 64.43, 7], [4, 84.83, 0], [5, 77.95, 0], [10, 113.7, 0]]);
  addPostage({}, full.x.points, old);
  assert.deepEqual([old.po, old.pa], [[7, 7, 7, 0], [0, 1, 2]], 'four for $67.83 are not posted for free');
  assert.deepEqual([full.x.done, full.x.asks], [false, 10], 'it may ask about the reduced orders');
  const again = structuredClone(full.x);
  paidNotFull(full.x, cards);
  assert.deepEqual(full.x, again, 'only once');
  const postage = {};
  const ask = async (s, o) => ({ cost: o.p >= 77 ? 0 : 7, paid: o.p });
  do await refreshStore({ key: 'x' }, cards, postage, { log: quiet, pause: 0, askOne: ask }); while (!postage.x.done);
  for (const o of ordersOf(cards)) assert.ok(postageFor({}, postage.x.points, o.kg, o.p).cost >= (o.p >= 77 ? 0 : 7), `${o.kg} kg for $${o.p}`);
});

test('a store that charges in US dollars keeps its answers when the exchange rate moves', () => {
  const points = [[1, 23.99, 5], [4, 95.96, 0]]; // US dollars
  for (const fx of [1.5433, 1.4981, 1]) {
    const g = card(1, +(23.99 * fx).toFixed(2));
    assert.equal(inItsMoney([g], fx)[0].p, 23.99);
    addPostage({}, points, g, fx);
    assert.deepEqual([g.po[0], g.po[2], g.pa], [+(5 * fx).toFixed(2), 0, [1]]);
  }
});

test('asks three stores a scan: unfinished ones, then month-old ones, then new sizes', () => {
  const now = Date.parse('2027-02-20T00:00:00Z');
  const ago = (d) => new Date(now - d * 864e5).toISOString();
  const rec = (at, tried, more = {}) => ({ at: ago(at), tried: ago(tried), points: [[1, 20, 10]], done: true, ...more });
  const stores = [{ key: 'size' }, { key: 'old' }, { key: 'older' }, { key: 'fresh' }, { key: 'half' }, { key: 'new' }, { key: 'silent' }, { key: 'rule', post: { flat: 8 } }, { key: 'bambu', type: 'bambu' }, { key: 'empty' }];
  const postage = { old: rec(40, 40), older: rec(50, 50), fresh: rec(10, 10), size: rec(5, 5), half: rec(1, 1, { done: false }), silent: { tried: ago(5), done: true } };
  const cards = (s) => (s.key === 'empty' ? [] : s.key === 'size' ? [card(1, 20), card(3, 60)] : [card(1, 20)]);
  const due = (n) => dueStores(stores, cards, postage, now, n).map((s) => s.key);
  assert.deepEqual(due(), ['new', 'half', 'older']);
  assert.deepEqual(due(9), ['new', 'half', 'older', 'old', 'size']);
  postage.half.slow = true;
  assert.deepEqual(due(9), ['new', 'older', 'old', 'size', 'half'], 'one that keeps saying slow down must not hold up the rest');
  postage.fresh.tried = ago(0.1);
  assert.deepEqual(due(9), [], 'nobody is asked twice within three hours, however often the scan runs');
  assert.ok(!canAsk({ type: 'jbhifi' }));
});

test('told to slow down: stops, and carries on from there next time', async () => {
  const cards = range(20, 60, 4).map((p) => card(1, p));
  const postage = {};
  let asks = 0;
  const opt = { pause: 0, log: quiet };
  await assert.rejects(refreshStore({ key: 'x' }, cards, postage, { ...opt, askOne: async () => { if (++asks === 3) throw new SlowDown('asked to slow down'); return 10; } }), SlowDown);
  assert.deepEqual([postage.x.points.length, postage.x.asks, postage.x.done, postage.x.slow], [2, 2, undefined, true]);
  await refreshStore({ key: 'x' }, cards, postage, { ...opt, askOne: async () => 10 });
  assert.equal(postage.x.slow, undefined);
  assert.ok(postage.x.points.length > 2);
});

test('a monthly refresh keeps the old answers up until the new set is finished', async () => {
  const cards = range(20, 60, 4).map((p) => card(1, p));
  const opt = { pause: 0, log: quiet };
  const old = { at: '2026-11-01T00:00:00.000Z', points: [[1, 20, 7]], asks: 9, done: true };
  const postage = { x: structuredClone(old) };
  await refreshStore({ key: 'x' }, cards, postage, { ...opt, max: 2, askOne: async () => 10 });
  assert.deepEqual([postage.x.points, postage.x.next.points.length], [old.points, 2]);
  while (postage.x.next) await refreshStore({ key: 'x' }, cards, postage, { ...opt, askOne: async () => 10 });
  assert.ok(postage.x.done && postage.x.points.length > 2 && postage.x.points.every((p) => p[2] === 10));
  const gone = { x: { ...structuredClone(old), at: new Date(Date.now() - 40 * 864e5).toISOString() } };
  await refreshStore({ key: 'x' }, cards, gone, { ...opt, askOne: async () => null });
  assert.deepEqual([gone.x.points, gone.x.next], [old.points, undefined]);
  gone.x.at = '2026-01-01T00:00:00.000Z';
  await refreshStore({ key: 'x' }, cards, gone, { ...opt, askOne: async () => null });
  assert.deepEqual(gone.x.points, []);
});

test('talks to the store endpoint: says who is asking, reads the answer, spots refusals', async () => {
  const seen = [];
  const reply = (status, body, headers) => async (url, init) => { seen.push([url, JSON.parse(init.body), init.headers]); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }); };
  const ok = await callStore('https://x', 'get_checkout', { id: 'c1' }, reply(200, { result: { structuredContent: { checkout: { id: 'c1' } } } }));
  assert.equal(ok.id, 'c1');
  assert.equal(seen[0][0], 'https://x/api/ucp/mcp');
  assert.equal(seen[0][1].params.name, 'get_checkout');
  assert.match(seen[0][1].params.arguments.meta['ucp-agent'].profile, /filaoz-agent\.json$/);
  assert.match(seen[0][2]['user-agent'], /^FilaOz/);
  await assert.rejects(callStore('https://x', 'a', {}, reply(429, 'no', { 'retry-after': '714' })), SlowDown);
  await assert.rejects(callStore('https://x', 'a', {}, reply(200, { error: { message: 'Invalid params', data: 'Tool not found: a' } })), /Tool not found/);
});

test('a catalogue product reads like a product feed one', () => {
  const p = asFeed({ title: 'Matte PLA V2 Blue', handle: 'blue', description: { html: '<p>1 kg</p>' }, tags: ['PLA'], options: [{ name: 'Title' }], media: [{ type: 'image', url: 'https://cdn.shopify.com/a.png' }],
    variants: [{ id: 'gid://shopify/ProductVariant/507', title: 'Default Title', price: { amount: 1299, currency: 'AUD' }, list_price: { amount: 1899, currency: 'AUD' }, availability: { available: true }, options: [{ name: 'Title', label: 'Default Title' }] }] });
  assert.deepEqual([p.handle, p.body_html, p.image, p.variants[0].id, p.variants[0].price, p.variants[0].compare_at_price, p.variants[0].available], ['blue', '<p>1 kg</p>', 'https://cdn.shopify.com/a.png', '507', 12.99, 18.99, true]);
});

test('reads a whole catalogue page by page and finds out who makes what', async () => {
  const item = (n, title) => ({ id: 'p' + n, title, handle: 'h' + n, description: {}, tags: [], options: [], media: [], variants: [{ id: 'gid://shopify/ProductVariant/' + n, title: 'Default Title', price: { amount: 1999, currency: 'AUD' }, availability: { available: true }, options: [] }] });
  const all = [item(1, 'Matte Red PLA V2'), item(2, 'Camouflage Matte Gradient PLA'), item(3, 'PETG Blue V5')];
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const { catalog } = JSON.parse(init.body).params.arguments;
    asked.push([catalog.query, catalog.pagination.cursor]);
    const pick = catalog.query === 'vendor:Siddament' ? [all[0]] : catalog.query === 'vendor:ZIRO' ? [all[1]] : catalog.pagination.cursor ? [all[2]] : all.slice(0, 2);
    return Response.json({ result: { structuredContent: { products: pick, pagination: catalog.query !== 'filament' || catalog.pagination.cursor ? { has_next_page: false } : { has_next_page: true, cursor: 'c2' } } } });
  };
  try {
    const { rows } = await scanUcp({ key: 'siddament', base: 'https://s', currency: 'AUD', rollKg: 1, defaultKg: 1, makers: ['Siddament', 'ZIRO'] }, { log: quiet });
    assert.deepEqual(rows.map((r) => [r.t, r.b, r.c, r.p]), [['Siddament Matte PLA V2', 'Siddament', 'Red', 19.99], ['ZIRO Matte Gradient PLA', 'ZIRO', 'Camouflage', 19.99], ['PETG V5', '', 'Blue', 19.99]]);
    assert.deepEqual(asked, [['vendor:Siddament', undefined], ['vendor:ZIRO', undefined], ['filament', undefined], ['filament', 'c2']]);
  } finally { globalThis.fetch = realFetch; }
});

test('a published rule that leaves doubt says "about", free postage included', () => {
  const rule = { post: { flat: 9.95, free: 149, about: true } };
  assert.deepEqual([postageFor(rule, null, 1, 13.56), postageFor(rule, null, 10, 159.6)], [{ cost: 9.95, about: true }, { cost: 0, about: true }]);
  assert.deepEqual(postageFor({ post: { flat: 8, free: 77 } }, null, 4, 80), { cost: 0 });
});
