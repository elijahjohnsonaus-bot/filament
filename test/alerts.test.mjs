import test from 'node:test';
import assert from 'node:assert/strict';
import { appCode, dealNews, decide, isNight, review, words } from '../alerts.mjs';

const app = await appCode();
const H = 36e5;
const NOW = Date.parse('2027-01-10T22:00:00Z');
const card = (x) => ({ s: 'sovol', b: 'Sovol', t: 'Sovol PETG', m: 'PETG', kg: 1, d: 1.75, p: 20, pk: 20, c: [['Black', '/products/a?variant=1', '#000000', 'K'], ['White', '/products/a?variant=2', '#ffffff', 'W']], po: [5, 5, 0, 0], ...x });
const stores = { sovol: { name: 'Sovol' }, other: { name: 'Other Shop' } };
const world = (shops, more = {}) => ({ app, stores, deals: [], data: { shops: app.prepare(shops.map((g) => structuredClone(g)), (g) => stores[g.s].name), ebay: [], ali: [] }, ...more });
const look = (cards, f, at) => app.lookUp(world(cards).data, app.filters(f), at);

test("finds products with the app's own code: filters, colours, postage", () => {
  const cards = [card(), card({ s: 'other', t: 'Other PLA', b: 'Other', m: 'PLA', p: 15, pk: 15 }), card({ t: 'Sovol PETG 10kg', kg: 10, p: 150, pk: 15, po: [0, 0, 0, 0] })];
  assert.equal(look(cards, { m: ['PETG'], rolls: 10 }).best.o.pk, 15);
  assert.equal(look(cards, { m: ['PETG'], rolls: 1 }).best.o.pk, 25, 'postage for one roll is in the price');
  assert.equal(look(cards, { m: ['PETG'], rolls: 4 }).best.o.pk, 20);
  assert.equal(look(cards, { m: ['PETG'], rolls: 1, bare: true }).best.o.pk, 20, 'or left out');
  assert.equal(look(cards, { m: ['PLA'], col: 'K', rolls: 1 }).n, 1);
  assert.equal(look(cards, { m: ['PLA'], col: 'R', rolls: 1 }).best, null);
  assert.equal(look(cards, { q: 'sovol white', rolls: 1 }, 25).n, 1);
  assert.equal(look([card({ po: undefined })], { rolls: 1 }).best, null, "a price without its postage isn't a promise");
  assert.equal(look([card({ d: 2.85 })], { rolls: 1 }).best, null);
  assert.equal(look([card({ d: 2.85 })], { rolls: 1, dia: '2.85' }).n, 1);
});

test('a box with a roll of black and a roll of white counts as two rolls, and is found under both colours', () => {
  const twin = card({ kg: 2, p: 29.32, pk: 14.66, po: [0, 0, 0, 0], c: [['Black+White', '/products/a?variant=3', '#17181b/#f6f6f3', 'MKW']] });
  for (const f of [{ rolls: 2 }, { rolls: 4 }, { rolls: 10 }, { rolls: 2, col: 'K' }, { rolls: 2, col: 'W' }, { rolls: 2, col: 'M' }]) assert.equal(look([twin], f).n, 1, JSON.stringify(f));
  for (const f of [{ rolls: 1 }, { rolls: 2, col: 'R' }]) assert.equal(look([twin], f).n, 0, JSON.stringify(f));
  const alert = { id: 'a', name: 'PETG, Black', at: 15, f: { col: 'K', rolls: 2 } };
  assert.equal(words(alert, look([twin], alert.f, 15), app, stores).body, 'Sovol PETG at Sovol. 2 kg for $29.32, free postage, Black+White.');
});

test('only shows packs that fit the number of rolls somebody wants', () => {
  const sizes = [0.25, 1, 1.1, 2, 2.5, 3, 5, 5.5, 6, 10, 22];
  const cards = sizes.map((kg) => card({ t: `Sovol PETG ${kg}`, kg, p: kg * 20, po: [0, 0, 0, 0] }));
  const most = (rolls) => Math.max(...app.find(world(cards).data.shops, app.filters({ rolls }), 'shops').map((r) => r.g.kg));
  assert.deepEqual([1, 2, 4, 10].map(most), [1.1, 2.5, 5.5, 22]);
  const text = (kg, rolls) => { const g = cards.find((c) => c.kg === kg); return app.packText(g, app.order(g, app.filters({ rolls }), 'shops')).join(', '); };
  assert.deepEqual([text(1, 1), text(1, 2), text(2, 2), text(2, 4), text(5, 4), text(1, 10)], ['1 kg for $20, free postage', '2 × 1 kg for $40, free postage', '2 kg for $40, free postage', '2 × 2 kg for $80, free postage', '5 kg for $100, free postage', '10 × 1 kg for $200, free postage']);
});

test('takes off what the checkout takes off for more rolls', () => {
  const g = card({ p: 18.95, pk: 18.95, cp: 25, po: [7, 7, 7, 0], q: [0, 0, 0.15, 0.4] });
  const [{ g: ready }] = app.find(world([g]).data.shops, app.filters({ rolls: 10 }), 'shops');
  const pay = (f) => { const o = app.order(ready, app.filters(f), 'shops'); return [o.p, o.sh, +o.pk.toFixed(2), Math.round(o.off * 100)]; };
  assert.deepEqual([1, 2, 4, 10].map((rolls) => pay({ rolls })), [[18.95, 7, 25.95, 24], [37.9, 7, 22.45, 24], [64.43, 7, 17.86, 36], [113.7, 0, 11.37, 55]]);
  assert.deepEqual(pay({ rolls: 10, bare: true }), [113.7, undefined, 11.37, 55]);
  assert.equal(app.packText(ready, app.order(ready, app.filters({ rolls: 10 }), 'shops')).join(', '), '10 × 1 kg for $113.70, free postage');
  // A single roll isn't reduced, ten of them are.
  const plain = world([card({ q: [0, 0, 0, 0.4] })]).data;
  assert.deepEqual([1, 10].map((rolls) => app.find(plain.shops, app.filters({ rolls, sale: true }), 'shops').length), [0, 1]);
});

test("doesn't offer fewer than the store sells at a time", () => {
  const three = card({ l: 3 });
  assert.deepEqual([1, 2, 4, 10].map((rolls) => look([three], { rolls }).n), [0, 0, 1, 1]);
});

test('understands what older versions of the app remembered', () => {
  const got = (from) => { const { rolls, bare } = app.filters(from); return [rolls, bare]; };
  assert.deepEqual(got({ rolls: 0, size: '' }), [1, true]);
  assert.deepEqual(got({ rolls: 10, size: 'one' }), [2, false], 'small packs with the postage for ten: a roll or two');
  assert.deepEqual(got({ rolls: 1, size: 'one' }), [1, false]);
  assert.deepEqual(got({ rolls: 1, size: 'bulk' }), [10, false]);
  assert.deepEqual(got({ rolls: 10, size: '' }), [10, false]);
  assert.deepEqual([got({}), got(null), got({ rolls: 'x' })], [[1, false], [1, false], [1, false]]);
});

test('goes by the price people see, rounded to cents', () => {
  const c = [card({ kg: 1.1, p: 15.95, pk: 14.5, po: [0, 0, 0, 0] })];
  assert.equal(look([{ ...c[0], pk: 14.504 }], { rolls: 1 }, 14.5).n, 1);
  assert.equal(look([{ ...c[0], pk: 14.506 }], { rolls: 1 }, 14.5).n, 0);
});

test('one product is followed at every store that sells it', () => {
  const cards = [card({ po: [0, 0, 0, 0] }), card({ s: 'other', t: 'PETG Sovol', p: 18, pk: 18, po: [0, 0, 0, 0] }), card({ t: 'Sovol PETG HF', p: 9, pk: 9, po: [0, 0, 0, 0] })];
  const { data } = world(cards);
  const { n, best } = app.lookUp(data, app.filters({ item: data.shops[0].id, rolls: 1 }));
  assert.deepEqual([n, best.o.pk, best.g.s], [2, 18, 'other']);
});

test('looks on eBay and AliExpress too, unless the alert is about certain stores', () => {
  const w = world([card()]);
  w.data.ebay = app.prepare([{ t: 'PETG', b: '', m: 'PETG', kg: 1, p: 12, sh: 0, pk: 12, c: [['Black', 'https://www.ebay.com.au/itm/1', '#000000', 'K']] }, { t: 'No postage shown', b: '', m: 'PETG', kg: 1, p: 5, pk: 5, c: [['', 'https://www.ebay.com.au/itm/2', '']] }], () => 'ebay');
  assert.deepEqual([app.lookUp(w.data, app.filters({ m: ['PETG'], rolls: 1 })).best.view, app.lookUp(w.data, app.filters({ m: ['PETG'], rolls: 1 })).best.o.pk], ['ebay', 12]);
  assert.equal(app.lookUp(w.data, app.filters({ m: ['PETG'], s: ['sovol'], rolls: 1 })).best.view, 'shops');
});

test('speaks up once, not at every scan', () => {
  const alert = { id: 'a', at: 15 };
  const hit = (pk) => ({ o: { pk } });
  let r = decide(alert, hit(14.66), undefined, NOW);
  assert.ok(r.tell);
  for (const pk of [14.66, 14.9, 14.66, 14.3]) { r = decide(alert, hit(pk), r.told, NOW); assert.ok(!r.tell, String(pk)); }
  assert.ok((r = decide(alert, hit(14), r.told, NOW)).tell, 'clearly cheaper again');
  r = decide(alert, null, r.told, NOW);
  assert.ok(!decide(alert, hit(14), r.told, NOW + 20 * H).tell, 'gone for one scan');
  r = decide(alert, null, r.told, NOW + 40 * H);
  assert.ok(decide(alert, hit(14), r.told, NOW + 50 * H).tell, 'gone for two days, so news again');
});

test("doesn't tell people what they could see when they set the alert", () => {
  const alert = { id: 'a', at: 20, seen: 14.66 };
  let r = decide(alert, { o: { pk: 14.66 } }, undefined, NOW);
  assert.ok(!r.tell);
  assert.ok(decide(alert, { o: { pk: 13.9 } }, r.told, NOW).tell);
});

test('an alert without a price is for when something comes in stock', () => {
  const alert = { id: 'a', name: '“silk”', at: null, f: { q: 'silk', rolls: 1 } };
  assert.deepEqual(decide(alert, null, undefined, NOW), { told: null });
  const r = decide(alert, { o: { pk: 30 } }, undefined, NOW);
  assert.ok(r.tell);
  assert.ok(!decide(alert, { o: { pk: 10 } }, r.told, NOW).tell, "it's been in stock all along");
});

test('says what, where and for how much, and opens the app there', () => {
  const alert = { id: 'a', name: 'PETG, Black', at: 16, f: { m: ['PETG'], col: 'K', rolls: 2 } };
  const w = world([card({ kg: 2, p: 29.32, pk: 14.66, po: [0, 0, 0, 0] }), card({ s: 'other', p: 15.5, pk: 15.5, po: [0, 0, 0, 0] })]);
  const m = words(alert, app.lookUp(w.data, app.filters(alert.f), 16), app, stores);
  assert.equal(m.title, '$14.66 per kg: PETG, Black');
  assert.equal(m.body, 'Sovol PETG at Sovol. 2 kg for $29.32, free postage, Black. 1 more at $16 or less.');
  assert.deepEqual(JSON.parse(new URLSearchParams(m.open).get('show')), { m: ['PETG'], col: 'K', rolls: 2, v: 'shops' });
  const p = world([card({ p: 14.36, pk: 14.36, po: [9.95, 9.95, 0, 0], pa: [0] })]);
  assert.equal(words({ ...alert, at: 30 }, app.lookUp(p.data, app.filters({ rolls: 1, col: 'K' }), 30), app, stores).body, 'Sovol PETG at Sovol. 1 kg for $14.36 + about $9.95 postage, Black.');
});

test('one message for new deals, and none for old or ended ones', () => {
  const alert = { id: 'deals', made: '2027-01-09T00:00:00Z' };
  const d = (x) => ({ id: 1, t: 'PLA 1kg $12 Delivered', s: 'Amazon AU', pk: 12, on: '2027-01-10T01:00:00.000Z', ...x });
  assert.equal(dealNews(alert, [d({ on: '2027-01-08T00:00:00.000Z' }), d({ over: true }), d({ end: '2027-01-10T20:00:00.000Z' })], undefined, NOW, app).message, undefined);
  const one = dealNews(alert, [d()], undefined, NOW, app);
  assert.deepEqual([one.message.title, one.message.body], ['New deal: $12 per kg', 'PLA 1kg $12 Delivered']);
  assert.equal(dealNews(alert, [d()], one.told, NOW, app).message, undefined, 'told once');
  const two = dealNews(alert, [d(), d({ on: '2027-01-10T05:00:00.000Z', t: 'PETG 1kg $10', pk: 10 })], undefined, NOW, app).message;
  assert.deepEqual([two.title, two.body], ['2 new filament deals', 'PETG 1kg $10\nPLA 1kg $12 Delivered']);
});

test('goes through all alerts of a phone and forgets the ones it deleted', () => {
  const f = { m: ['PETG'], rolls: 4 };
  const w = world([card()]);
  const many = Array.from({ length: 6 }, (_, i) => ({ id: 'x' + i, name: 'PETG', at: 20, f }));
  const first = review({ list: many, told: { old: { pk: 3 } } }, w, NOW);
  assert.deepEqual([first.send.length, Object.keys(first.told)], [3, ['x0', 'x1', 'x2']]);
  const second = review({ list: many, told: first.told }, w, NOW);
  assert.deepEqual([second.send.map((m) => m.id), Object.keys(second.told).length], [['x3', 'x4', 'x5'], 6]);
  assert.equal(review({ list: many, told: second.told }, w, NOW).send.length, 0);
});

test('lets people sleep', () => {
  const at = (iso) => isNight(Date.parse(iso));
  assert.deepEqual([at('2027-01-10T11:30:00Z'), at('2027-01-10T19:30:00Z'), at('2027-01-10T20:30:00Z'), at('2027-01-10T08:00:00Z'), at('2027-07-10T20:30:00Z'), at('2027-07-10T21:11:00Z')], [true, true, false, false, true, false]);
});
