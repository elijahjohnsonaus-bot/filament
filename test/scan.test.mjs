import test from 'node:test';
import assert from 'node:assert/strict';
import { swatch } from '../colours.mjs';
import { groupRows } from '../group.mjs';
import { makeRow } from '../lib.mjs';
import { manualEbay } from '../market.mjs';
import { bambuRows } from '../stores/bambu.mjs';
import { crealityRows } from '../stores/creality.mjs';
import { catalogRows } from '../stores/filamentaustralia.mjs';
import { netoProducts } from '../stores/neto.mjs';

const flight = (rows) => `<script>self.__next_f.push([1,${JSON.stringify(Object.entries(rows).map(([k, v]) => `${k}:${JSON.stringify(v)}`).join('\n') + '\n')}])</script>`;

test('Bambu Lab: single roll, refill, sold out and the bulk-sale step', () => {
  const sku = (id, colour, type, price, more = {}) => ({ id, price, discountPrice: null, isSoldOut: false, mediaFile: { url: 'https://store.bblcdn.com/a.jpg' }, productSkuPropertyList: [
    { propertyKey: 'Color', propertyValue: colour }, { propertyKey: 'Type', propertyValue: type }, { propertyKey: 'Size', propertyValue: '1 kg' }], ...more });
  const html = flight({ a1: { name: 'PLA Basic', isFilament: true, productSkuList: '$a2' }, a2: ['$a3', '$a4', '$a5'],
    a3: sku('1', 'Jade White (10100)', 'Refill', 23.99, { gradientDiscountSkus: '$a6' }), a4: sku('2', 'Black (10101)', 'Filament with spool', 28.99), a5: sku('3', 'Red (10200)', 'Refill', 23.99, { isSoldOut: true }),
    a6: [{ gradientDiscountPrice: 20.3915, thresholdValue: 2 }, { gradientDiscountPrice: 13.1945, thresholdValue: 10 }] });
  const store = { key: 'bambu-au', base: 'https://au.store.bambulab.com' };
  const cards = groupRows(bambuRows(store, 'pla-basic-filament', html), { 'bambu-au': store.base });
  assert.deepEqual(cards.map((c) => [c.t, c.kg, c.p, c.pk, c.r, c.n, c.c[0][0], c.c[0][1]]), [
    ['Bambu Lab PLA Basic', 10, 131.95, 13.19, 1, 'Buy 10+ rolls', 'Jade White', '/products/pla-basic-filament?id=1'],
    ['Bambu Lab PLA Basic', 1, 23.99, 23.99, 1, undefined, 'Jade White', '/products/pla-basic-filament?id=1'],
    ['Bambu Lab PLA Basic', 1, 28.99, 28.99, undefined, undefined, 'Black', '/products/pla-basic-filament?id=2'],
  ]);
  assert.equal(cards[1].z, 1);
});

test('Creality: reads its own page data and folds pick-your-own bundles into one card', () => {
  const money = (amount) => ({ amount, currencyCode: 'AUD' });
  const node = (id, title, price, ok = true) => ({ id: `gid://shopify/ProductVariant/${id}`, title, price: money(price), compareAtPrice: money('44.99'), availableForSale: ok });
  const store = { key: 'creality-au', base: 'https://store.creality.com/au', defaultKg: 1 };
  const one = crealityRows(store, 'hyper-pla', flight({ b: { page: { handle: 'hyper-pla', title: 'Hyper Series PLA 3D Printing Filament 1kg', variants: { nodes: [node(1, 'Black', '31.99'), node(2, 'White', '31.99', false)] } } } }));
  assert.deepEqual(one.map((r) => [r.t, r.c, r.p, r.cp, r.a]), [['Creality Hyper Series PLA', 'Black', 31.99, 44.99, 1], ['Creality Hyper Series PLA', 'White', 31.99, 44.99, 0]]);
  const colours = ['Black', 'White', 'Red', 'Blue', 'Green', 'Grey', 'Pink'];
  const nodes = colours.flatMap((a, i) => colours.map((b, k) => node(i * 10 + k, `${a} / ${b} / White`, '259')));
  const mix = groupRows(crealityRows(store, 'ten', flight({ b: { handle: 'ten', title: '10KG Hyper PLA 3D Printing Filament ($26/Roll)', variants: { nodes } } })), { 'creality-au': store.base });
  assert.equal(mix.length, 1);
  assert.deepEqual([mix[0].t, mix[0].kg, mix[0].pk, mix[0].c[0][0]], ['Creality Hyper PLA', 10, 25.9, 'Mix your own colours']);
});

test('3D Printer Gear: product tiles', () => {
  const html = `<article class="wrapper-thumbnail col-xs-12"><meta itemprop="priceCurrency" content="AUD"></article>
  <article class="wrapper-thumbnail col-xs-12 col-sm-6"><meta itemprop="brand" content="Bambu Lab"/><meta itemprop="mpn" content="1"/><a href="https://www.3dprintergear.com.au/x"><img src="/a.jpg"></a>
  <span itemprop="availability" content="in_stock">In Stock</span><h3 itemprop="name"><a href="/x">Bambu Lab PLA Basic Orange (Refill)</a></h3><span itemprop="price" content="27.99">$27.99</span><meta itemprop="priceCurrency" content="AUD"></article>`;
  const p = netoProducts({ base: 'https://www.3dprintergear.com.au', currency: 'AUD' }, html);
  assert.equal(p.length, 1);
  assert.deepEqual([p[0].title, p[0].variants[0].price, p[0].variants[0].available], ['Bambu Lab PLA Basic Orange (Refill)', 27.99, true]);
});

test('Filament Australia catalogue', () => {
  const r = catalogRows({ key: 'fa', base: 'https://www.filamentaustralia.com.au' }, { skus: { 'pla-bondi-blue-r': { p: 1699, s: 4 }, 'asa-cf-black-r': { p: 3699, s: 0 } } });
  assert.deepEqual(r.map((x) => [x.m, x.c, x.p, x.a, x.r, x.u]), [['PLA', 'Bondi Blue', 16.99, 1, 1, 'https://www.filamentaustralia.com.au/pla/bondi-blue/'], ['ASA', 'Black', 36.99, 0, 1, 'https://www.filamentaustralia.com.au/asa-cf/black/']]);
});

test('swatches', () => {
  assert.equal(swatch('Forest Green')[1], 'G');
  assert.equal(swatch('Galaxy Black')[1], 'K');
  assert.equal(swatch('Translucent Red')[1], 'R');
  assert.deepEqual(swatch('Black/Red'), ['#17181b/#d3262b', 'M']);
  assert.deepEqual(swatch('Rainbow 01'), ['many', 'M']);
  assert.deepEqual(swatch('Home Craft'), ['', '']);
});

test('trade pallets and weightless oddments never reach the app', () => {
  const base = { store: { key: 'x' }, title: 'PLA', base: 'PLA', price: 1297, avail: true, url: 'u' };
  assert.equal(makeRow({ ...base, kg: 100 }), null);
  assert.equal(groupRows([makeRow({ ...base, price: 20, kg: null })].filter(Boolean), {}).length, 0);
});

test('hand-checked eBay rows: postage counts, old rows drop off', () => {
  const now = Date.parse('2027-01-01T03:00:00Z');
  const row = { store: 'ebay-au-web', title: 'Filament Works PLA+ 3D Printer Filament 1KG', url: 'https://www.ebay.com.au/itm/127982972738', currency: 'AUD', price: 8.92, kg: 1, shipping: 13.44, checkedAt: '2027-01-01T01:47:00Z' };
  const r = manualEbay({ listings: [row, { ...row, url: 'https://www.ebay.com.au/itm/1', checkedAt: '2026-12-20T00:00:00Z' }, { ...row, url: 'https://evil.test/itm/2' }] }, now);
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].pk, 22.36);
  assert.deepEqual(r.rejected, { 'stale or missing checkedAt': 1, 'url not on eBay AU': 1 });
});
