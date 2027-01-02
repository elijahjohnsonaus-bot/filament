import test from 'node:test';
import assert from 'node:assert/strict';
import { swatch } from '../colours.mjs';
import { groupRows } from '../group.mjs';
import { cutsFrom, makeRow, normaliseProduct } from '../lib.mjs';
import { manualEbay } from '../market.mjs';
import { bambuRows } from '../stores/bambu.mjs';
import { crealityRows } from '../stores/creality.mjs';
import { catalogRows } from '../stores/filamentaustralia.mjs';
import { offerOn } from '../stores/jbhifi.mjs';
import { netoProducts } from '../stores/neto.mjs';
import { asFeed as wooFeed } from '../stores/woo.mjs';
import { pageProduct } from '../stores/schema.mjs';

const flight = (rows) => `<script>self.__next_f.push([1,${JSON.stringify(Object.entries(rows).map(([k, v]) => `${k}:${JSON.stringify(v)}`).join('\n') + '\n')}])</script>`;

test('Bambu Lab: single roll, refill, sold out and the bulk-sale steps', () => {
  const sku = (id, colour, type, price, more = {}) => ({ id, price, discountPrice: null, isSoldOut: false, mediaFile: { url: 'https://store.bblcdn.com/a.jpg' }, productSkuPropertyList: [
    { propertyKey: 'Color', propertyValue: colour }, { propertyKey: 'Type', propertyValue: type }, { propertyKey: 'Size', propertyValue: '1 kg' }], ...more });
  const html = flight({ a1: { name: 'PLA Basic', isFilament: true, productSkuList: '$a2' }, a2: ['$a3', '$a4', '$a5'],
    a3: sku('1', 'Jade White (10100)', 'Refill', 23.99, { gradientDiscountSkus: '$a6' }), a4: sku('2', 'Black (10101)', 'Filament with spool', 28.99), a5: sku('3', 'Red (10200)', 'Refill', 23.99, { isSoldOut: true }),
    a6: [{ gradientDiscountPrice: 20.3915, thresholdValue: 2 }, { gradientDiscountPrice: 17.9925, thresholdValue: 4 }, { gradientDiscountPrice: 13.1945, thresholdValue: 10 }, { gradientDiscountPrice: 11.995, thresholdValue: 20 }] });
  const store = { key: 'bambu-au', base: 'https://au.store.bambulab.com' };
  const cards = groupRows(bambuRows(store, 'pla-basic-filament', html), { 'bambu-au': store.base });
  assert.deepEqual(cards.map((c) => [c.t, c.kg, c.p, c.pk, c.r, c.n, c.q, c.c[0][0], c.c[0][1]]), [
    ['Bambu Lab PLA Basic', 20, 239.9, 12, 1, 'Buy 20+ rolls', undefined, 'Jade White', '/products/pla-basic-filament?id=1'],
    ['Bambu Lab PLA Basic', 1, 23.99, 23.99, 1, undefined, [0, 0.15, 0.25, 0.45], 'Jade White', '/products/pla-basic-filament?id=1'],
    ['Bambu Lab PLA Basic', 1, 28.99, 28.99, undefined, undefined, undefined, 'Black', '/products/pla-basic-filament?id=2'],
  ]);
});

test('Creality: reads its own page data and folds pick-your-own bundles into one card', () => {
  const money = (amount) => ({ amount, currencyCode: 'AUD' });
  const node = (id, title, price, ok = true) => ({ id: `gid://shopify/ProductVariant/${id}`, title, price: money(price), compareAtPrice: money('44.99'), availableForSale: ok });
  const store = { key: 'creality-au', base: 'https://store.creality.com/au', defaultKg: 1 };
  const one = crealityRows(store, 'hyper-pla', flight({ b: { page: { handle: 'hyper-pla', title: 'Hyper Series PLA 3D Printing Filament 1kg', variants: { nodes: [node(1, 'Black', '31.99'), node(2, 'White', '31.99', false)] } } } }));
  assert.deepEqual(one.map((r) => [r.t, r.c, r.p, r.cp, r.a]), [['Creality Hyper Series PLA', 'Black', 31.99, 44.99, 1], ['Creality Hyper Series PLA', 'White', 31.99, 44.99, 0]]);
  const step = (n, off) => `<div class="ladder-tier"><p class="ladder-tier-threshold">Buy ${n}</p><div class="ladder-tier-discount"><span class="ladder-tier-discount-badge"><span class="value">${off}%</span><span class="suffix">OFF</span></span></div><p class="ladder-tier-unit-price"><span class="value">$1 AUD</span></p></div>`;
  const ladder = crealityRows(store, 'hyper-pla', step(2, 10) + step(5, 20) + step(8, 25) + flight({ b: { page: { handle: 'hyper-pla', title: 'Hyper Series PLA 3D Printing Filament 1kg', variants: { nodes: [node(1, 'Black', '31.99')] } } } }));
  assert.deepEqual(ladder[0].q, [0, 0.1, 0.1, 0.25]);
  const colours = ['Black', 'White', 'Red', 'Blue', 'Green', 'Grey', 'Pink'];
  const nodes = colours.flatMap((a, i) => colours.map((b, k) => node(i * 10 + k, `${a} / ${b} / White`, '259')));
  const mix = groupRows(crealityRows(store, 'ten', flight({ b: { handle: 'ten', title: '10KG Hyper PLA 3D Printing Filament ($26/Roll)', variants: { nodes } } })), { 'creality-au': store.base });
  assert.equal(mix.length, 1);
  assert.deepEqual([mix[0].t, mix[0].kg, mix[0].pk, mix[0].c[0][0]], ['Creality Hyper PLA', 10, 25.9, 'Mix your own colours']);
});

test('JB Hi-Fi: money off for six or more, from the product page', () => {
  const page = '{"SubType":"BundleBuy","Heading":"Bargain Buy - Get 30% OFF# when you buy 6 or more Bambu Lab PLA Basic, PLA Matte or ABS 1KG Filaments in the same transaction"}';
  assert.deepEqual([offerOn(page), offerOn('<p>Nothing on offer</p>')], [[[6, 0.3]], []]);
  assert.deepEqual([cutsFrom([[6, 0.3]], 1), cutsFrom([[2, 0.1], [5, 0.2]], 5), cutsFrom(undefined, 1)], [[0, 0, 0, 0.3], [0, 0, 0, 0.1], [0, 0, 0, 0]]);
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

test('WooCommerce: every colour with its own price and stock', () => {
  const store = { key: '3dma', base: 'https://3dma.au', brand: '3DMA', rollKg: 1 };
  const prices = (price, regular) => ({ price, regular_price: regular, currency_code: 'AUD', currency_minor_unit: 2 });
  const p = { id: 512, name: 'Ultra PLA+ High Flow &#8211; New', slug: 'ultra', type: 'variable', permalink: 'https://3dma.au/product/ultra/', sku: 'U', description: '<p>Low waste.</p>', short_description: '', prices: prices('1596', '1995'), images: [], categories: [{ name: 'PLA Range' }], weight: '1.25', is_in_stock: true, is_purchasable: true };
  const v = (id, variation, price, ok = true) => ({ id, parent: 512, variation, prices: prices(price, '1995'), is_in_stock: ok, is_purchasable: true, weight: '1.25', sku: 'U-' + id, permalink: `https://3dma.au/product/ultra/?attribute_pa_colour=${id}&#038;x=1`, images: [{ src: 'https://3dma.au/a.jpg' }] });
  const rows = normaliseProduct(store, wooFeed(p, [v(1, 'Colour: Orange', '1596'), v(2, 'Colour: Purple, Gold & Black', '1596'), v(3, 'Colour: Red', '1596', false)]));
  assert.deepEqual(rows.map((r) => [r.c, r.p, r.cp, r.a, r.kg, r.e]), [['Orange', 15.96, 19.95, 1, 1, 0], ['Purple, Gold & Black', 15.96, 19.95, 1, 1, 0], ['Red', 15.96, 19.95, 0, 1, 0]]);
  assert.equal(rows[0].u, 'https://3dma.au/product/ultra/?attribute_pa_colour=1&x=1');
  assert.match(rows[0].t, /^3DMA Ultra PLA\+ High Flow/);
  const two = wooFeed({ ...p, name: 'PLA' }, [v(1, 'Colour: Black, Size: 5kg', '7000')]);
  assert.deepEqual([two.options.map((o) => o.name), two.variants[0].option1, two.variants[0].option2], [['Colour', 'Size'], 'Black', '5kg']);
  const plain = normaliseProduct(store, wooFeed({ ...p, name: 'Silk PLA 1kg', type: 'simple' }));
  assert.deepEqual([plain.length, plain[0].p, plain[0].u], [1, 15.96, 'https://3dma.au/product/ultra/']);
});

test('a shop that describes its products in schema.org data', () => {
  const offer = (colour, price, stock) => ({ '@type': 'Product', sku: 'b-' + colour, name: 'Basic PETG in ' + colour, color: colour, image: 'https://x/a.jpg', offers: { '@type': 'Offer', url: 'https://x/products/b?colour=' + colour, price, priceCurrency: 'AUD', availability: 'https://schema.org/' + stock } });
  const html = `<script type="application/ld+json">{"@type":"OnlineStore"}</script><script type="application/ld+json">${JSON.stringify({ '@type': 'ProductGroup', name: 'Basic PETG', description: 'PETG, basic finish, 1.75 mm, 1 kg spool.', brand: { name: 'Spool3D' }, hasVariant: [offer('White', 15.9, 'InStock'), offer('Black', 15.9, 'OutOfStock')] })}</script>`;
  const rows = normaliseProduct({ key: 's', base: 'https://x', brand: 'Spool3D' }, pageProduct(html, 'https://x/products/b'));
  assert.deepEqual(rows.map((r) => [r.t, r.m, r.c, r.kg, r.e, r.p, r.a, r.d, r.u]), [['Spool3D Basic PETG', 'PETG', 'White', 1, 0, 15.9, 1, null, 'https://x/products/b?colour=White'], ['Spool3D Basic PETG', 'PETG', 'Black', 1, 0, 15.9, 0, null, 'https://x/products/b?colour=Black']]);
  assert.equal(pageProduct('<h1>Not found</h1>', 'https://x/products/c'), null);
});

test('swatches', () => {
  assert.equal(swatch('Forest Green')[1], 'G');
  assert.equal(swatch('Galaxy Black')[1], 'K');
  assert.equal(swatch('Translucent Red')[1], 'R');
  assert.deepEqual(swatch('Black/Red'), ['#17181b/#d3262b', 'M']);
  assert.deepEqual(swatch('Black/Red', true), ['#17181b/#d3262b', 'MKR'], 'a roll of each');
  assert.deepEqual(swatch('White ×5, Black ×5', true)[1], 'MWK');
  assert.deepEqual(swatch('Black ×5', true)[1], 'K');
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
