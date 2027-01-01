import test from 'node:test';
import assert from 'node:assert/strict';
import { SlowDown, callStore } from '../assistant.mjs';
import { addPostage, askStore, canAsk, cheapest, dueStores, ordersOf, packsFor, postageFor, refreshStore } from '../postage.mjs';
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

// Made-up stores that charge by a rule. Asking has to find that rule out in a handful of questions.
const learn = async (cards, rule, max) => { let asks = 0; const points = await askStore({ key: 'x' }, cards, { log: quiet, pause: 0, ...(max ? { max } : {}), askOne: async (s, o) => { asks++; return rule(o.kg, o.p); } }); return { asks, points }; };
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
  assert.ok(free.asks <= 4);
  assert.equal(postageFor({}, free.points, 4, 100).cost, 0);
  const silent = await learn(cards, () => null);
  assert.equal(silent.asks, 6);
  assert.deepEqual(silent.points, []);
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
});

test('asks three stores a scan, the longest ago first, and leaves the rest', () => {
  const now = Date.parse('2027-02-20T00:00:00Z');
  const stores = [{ key: 'new' }, { key: 'old' }, { key: 'older' }, { key: 'fresh' }, { key: 'size' }, { key: 'failed' }, { key: 'rule', post: { flat: 8 } }, { key: 'bambu', type: 'bambu' }, { key: 'empty' }];
  const at = (d) => ({ at: new Date(now - d * 864e5).toISOString(), points: [[1, 20, 10]] });
  const postage = { old: at(40), older: at(50), fresh: at(10), size: at(5), failed: { ...at(60), tried: new Date(now - 864e5).toISOString() } };
  const cards = (s) => (s.key === 'empty' ? [] : s.key === 'size' ? [card(1, 20), card(3, 60)] : [card(1, 20)]);
  assert.deepEqual(dueStores(stores, cards, postage, now).map((s) => s.key), ['new', 'older', 'old']);
  assert.deepEqual(dueStores(stores, cards, postage, now, 9).map((s) => s.key), ['new', 'older', 'old', 'size']);
  assert.ok(!canAsk({ type: 'jbhifi' }));
});

test('told to slow down: stops, keeps the old answers, and carries on from there next time', async () => {
  const cards = range(20, 60, 4).map((p) => card(1, p));
  const postage = { x: { at: '2026-11-01T00:00:00.000Z', points: [[1, 20, 7]] } };
  let asks = 0;
  const askOne = async () => { if (++asks === 3) throw new SlowDown('asked to slow down'); return 10; };
  await assert.rejects(refreshStore({ key: 'x' }, cards, postage, { askOne, pause: 0, log: quiet }), SlowDown);
  assert.deepEqual(postage.x.points, [[1, 20, 7]]);
  assert.equal(postage.x.next.length, 2);
  await refreshStore({ key: 'x' }, cards, postage, { askOne: async () => 10, pause: 0, log: quiet });
  assert.equal(postage.x.next, undefined);
  assert.ok(postage.x.points.every((p) => p[2] === 10));
  await refreshStore({ key: 'x' }, cards, postage, { askOne: async () => null, pause: 0, log: quiet });
  assert.ok(postage.x.points.length && postage.x.error && postage.x.tried);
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
    return Response.json({ result: { structuredContent: { products: pick, pagination: catalog.query || catalog.pagination.cursor ? { has_next_page: false } : { has_next_page: true, cursor: 'c2' } } } });
  };
  try {
    const { rows } = await scanUcp({ key: 'siddament', base: 'https://s', currency: 'AUD', rollKg: 1, defaultKg: 1, makers: ['Siddament', 'ZIRO'] }, { log: quiet });
    assert.deepEqual(rows.map((r) => [r.t, r.b, r.c, r.p]), [['Siddament Matte PLA V2', 'Siddament', 'Red', 19.99], ['ZIRO Matte Gradient PLA', 'ZIRO', 'Camouflage', 19.99], ['PETG V5', '', 'Blue', 19.99]]);
    assert.deepEqual(asked.at(-1), [undefined, 'c2']);
  } finally { globalThis.fetch = realFetch; }
});
