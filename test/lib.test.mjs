import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRows } from '../group.mjs';
import { baseMaterial, cleanColour, cleanTitle, finishesOf, normaliseProduct, parseDiameter, parseWeight, splitLine, titleLooksFilament } from '../lib.mjs';

const store = { key: 'x', base: 'https://x.test' };
const one = (p) => normaliseProduct(store, { id: 1, handle: 'h', tags: [], options: [], ...p });
const v = (title, price, more = {}) => ({ id: title, title, price: String(price), available: true, grams: 1300, ...more });

test('diameter reads 1.75mm and 2.85mm with no space', () => {
  assert.equal(parseDiameter('eSUN PLA 1.75mm 1kg'), 1.75);
  assert.equal(parseDiameter('PolyLite PLA Grey 2.85mm 1kg'), 2.85);
  assert.equal(parseDiameter('Black PLA 2.85mm NOT 1.75mm'), 2.85);
  assert.equal(parseDiameter('PLA+ 1.75mm & 2.85mm 3kg'), null);
  assert.equal(parseDiameter('PLA 1kg'), null);
});

test('weights', () => {
  const kg = (t, g, d) => parseWeight([t], g, d).kg;
  assert.equal(kg('PLA 1kg*4 rolls'), 4);
  assert.equal(kg('12 x 500 gram spools'), 6);
  assert.equal(kg('PLA+ 10kg (5kg x 2)'), 10);
  assert.equal(kg('PLA 1kg Six Pack'), 6);
  assert.equal(kg('PLA Pro White x10', 13000), 10);
  assert.equal(kg('1.1KG PETG, Add 6 rolls to cart'), 1.1);
  assert.equal(kg('PLA Basic Orange', 0, 1), 1);
  assert.equal(kg('PLA Basic Orange', 0), null);
  assert.equal(kg('PLA Matte', 1320), 1);
  assert.equal(kg('GEEETECH PLA 3D Printer Filament 1.75mm, 1kg Spool,4 Rolls Bundle', 5240), 4);
  assert.equal(kg('PLA 1,000g'), 1);
  assert.equal(kg('PLA CMYK Lithophane Bundle 1kg'), 4);
  assert.equal(kg('PLA CMYK Lithophane 1kg'), 1);
});

test('materials and finishes', () => {
  assert.equal(baseMaterial('PC (Polycarbonate)'), 'PC');
  assert.deepEqual(finishesOf('PC (Polycarbonate)'), []);
  assert.equal(baseMaterial('Breakaway Support for PLA'), 'Support');
  assert.equal(baseMaterial('Fiberon PETG-rCF08'), 'PETG');
  assert.equal(baseMaterial('Polymaker PolySupport for PLA 750g'), 'Support');
  assert.equal(baseMaterial('Lab Coat White HTPLA'), 'PLA');
  assert.equal(baseMaterial('PA12CF'), 'Nylon');
  assert.deepEqual(finishesOf('Panchroma Matte PLA'), ['Matte']);
});

test('names and colours', () => {
  assert.equal(cleanTitle('eSUN PLA+ HS High Speed 3D Print Filament 1.75mm 1kg'), 'eSUN PLA+ HS High Speed');
  assert.equal(cleanTitle('PETG Refill 10-100kg Deals'), 'PETG Refill');
  assert.equal(cleanTitle('12KG Soleyin Ultra PLA 3D Printing Filament ($20/Roll)'), 'Soleyin Ultra PLA');
  assert.equal(cleanColour('White HEX Code #FFFFFF'), 'White');
  assert.equal(cleanColour('Jade White (10100)'), 'Jade White');
  assert.equal(cleanColour('PLA+ Light Gold'), 'Light Gold');
  assert.equal(cleanColour('Grey PETG V2'), 'Grey');
  assert.deepEqual(splitLine('Matte Deep Violet PLA V2', 'PLA'), { line: 'Matte PLA V2', colour: 'Deep Violet' });
  assert.deepEqual(splitLine('Olive Green', 'PLA'), { line: 'PLA', colour: 'Olive Green' });
  assert.deepEqual(splitLine('Dragon Scale Purple HTPLA', 'PLA'), { line: 'HTPLA', colour: 'Dragon Scale Purple' });
  assert.deepEqual(splitLine('Up Fila TPU (White Shore 95A)', 'TPU'), { line: 'Up Fila TPU 95A', colour: 'White Shore' });
});

test('not filament, or not something to buy here', () => {
  assert.equal(one({ title: 'PLA Pellets 1KG', variants: [v('Default Title', 9.99)] }).length, 0);
  assert.equal(one({ title: 'PLA 1.75mm 1kg, Price Per Spool, Minimum Order 50 Spools', variants: [v('Black', 11)] }).length, 0);
  assert.equal(one({ title: 'PLA Filament EU Stock Only', variants: [v('Black', 20)] }).length, 0);
  assert.equal(one({ title: 'Filament Mystery Box 10 Rolls Random Materials', variants: [v('Default Title', 150)] }).length, 0);
  assert.equal(one({ title: 'PLA Matte Pink - Broken Spool 1kg', variants: [v('Default Title', 11.99)] }).length, 0);
  assert.equal(one({ title: 'Crushed Mint Petal Gradient PLA 1kg', variants: [v('Default Title', 27.99)] }).length, 1);
  assert.equal(titleLooksFilament('Bambu Lab A1 3D Printer'), false);
  assert.equal(titleLooksFilament('SUNLU PLA 3D Printer Filament 1.75mm 1KG'), true);
});

test('keeps only the Australian warehouse of a multi-country product', () => {
  const p = { title: 'SUNLU PLA 3D Printer Filament 1KG', options: [{ name: 'Shipment' }, { name: 'Color' }], variants: [
    v('Ship to USA / Black', 20, { option1: 'Ship to USA', option2: 'Black' }), v('Ship to Australia / Black', 21, { option1: 'Ship to Australia', option2: 'Black' }),
  ] };
  const r = one(p);
  assert.equal(r.length, 1);
  assert.equal(r[0].p, 21);
  assert.equal(r[0].c, 'Black');
  assert.equal(r[0].t, 'SUNLU PLA');
});

test('a listing that covers several materials, with the material in the colour name', () => {
  const rows = normaliseProduct({ key: 'x', base: 'https://x', brand: 'JAYO' }, { title: 'JAYO PLA/PETG/SILK 3D Printer Filament 1KG', handle: 'a', options: [{ name: 'Color' }], variants: ['PLA Black', 'PETG White', 'Silk PLA Gold', 'Red'].map((v, i) => ({ id: i, title: v, option1: v, price: '20', available: true })) });
  assert.deepEqual(rows.slice(0, 3).map((r) => [r.t, r.m, r.c, r.f]), [['JAYO PLA', 'PLA', 'Black', []], ['JAYO PETG', 'PETG', 'White', []], ['JAYO Silk PLA', 'PLA', 'Gold', ['Silk']]]);
});

test('a listing that covers several materials is named after the option', () => {
  const r = one({ title: '[Australia Only] SUNLU Basic Filament Collection - PLA, PLA+, PETG & PLA Matte', options: [{ name: 'Material' }, { name: 'Color' }], variants: [v('PETG / Black', 17, { option1: 'PETG', option2: 'Black' })] });
  assert.equal(r[0].t, 'SUNLU PETG');
  assert.equal(r[0].m, 'PETG');
  assert.deepEqual(r[0].f, []);
});

test("the option's own weight beats an old stock code, and two rolls joined by a plus are added up", () => {
  const r = normaliseProduct({ key: 'x', base: 'https://x', brand: 'Inslogic' }, { title: 'Inslogic PLA Pro Filament', handle: 'a', tags: 'filament', options: [{ name: 'Color' }, { name: 'Net Weight' }], variants: [
    ['Black (Pantone Black 6 C / HEX #101820)', '1KG Filament with Spool', 'F-IN-PLAPRO-BK+BK-1*2KG-C+N'], ['White (HEX - #FFFFFF)', '1KG Filament with Spool + 1KG Refill', null]].map(([option1, option2, sku], i) => ({ id: i, title: `${option1} / ${option2}`, option1, option2, sku, price: '38', grams: 1000, available: true })) });
  assert.deepEqual(r.map((x) => [x.c, x.kg, x.e, x.pk]), [['Black', 1, 0, 38], ['White', 2, 0, 19]]);
});

test('a mixed box lists its colours the same way everywhere', () => {
  assert.equal(cleanColour('White*5+Black*5'), 'White ×5, Black ×5');
  assert.equal(cleanColour('Black+White'), 'Black+White');
});

test('implausible PLA and PETG prices are dropped', () => {
  assert.equal(one({ title: 'PLA 1kg', variants: [v('Black', 3)] }).length, 0);
  assert.equal(one({ title: 'PLA 100kg', variants: [v('Black', 1297)] }).length, 0);
});

test('product lines and colours come apart cleanly, brands are spelled one way', () => {
  const store = { key: 'x', base: 'https://x', defaultKg: 1 };
  const one = (title, opt) => normaliseProduct(store, { title, product_type: 'Filament', handle: 'h', options: [{ name: opt ? opt[0] : 'Title' }], variants: [{ id: 1, title: opt?.[1] || 'Default Title', option1: opt?.[1] || 'Default Title', price: '30', available: true, grams: 1200 }] }).map((r) => [r.t, r.c])[0];
  assert.deepEqual(one('Snapmaker PETG Translucent - Gray(7F8896)'), ['Snapmaker PETG Translucent', 'Gray']);
  assert.deepEqual(one('Buy 4 Get 1 Free', ['Item', 'Snapmaker Matte PLA - Terracotta Red(D84B2E)']), ['Snapmaker Matte PLA', 'Terracotta Red']);
  assert.deepEqual(one('Bambu PLA Basic (Refill)', ['Color', 'Bambu Green (10501)']), ['Bambu Lab PLA Basic', 'Bambu Green']);
  assert.deepEqual(one('Bambu Lab PLA Basic Bambu Green'), ['Bambu Lab PLA Basic', 'Bambu Green']);
  assert.deepEqual(one('Snapmaker Matte PLA 3D Printer Filament (Carbon Black)'), ['Snapmaker Matte PLA', 'Carbon Black']);
  assert.deepEqual(one('PLA Filament Fashion3d', ['Color', 'Blue']), ['Fashion3D PLA', 'Blue']);
  assert.deepEqual(one('ANYCUBIC PLA Filament 1.75mm Accuracy + - 0.02mm 1kg Spool', ['Color', 'Red']), ['Anycubic PLA', 'Red']);
});

test('a "net weight" that is really the gross one is not believed, even when the feed has no weight to compare', () => {
  const r = normaliseProduct({ ...store, rollKg: 1, defaultKg: 1 }, { title: 'PETG Blue V5', handle: 'h', tags: ['PETG'], options: [], body_html: 'Net weight: 1.35 kg Spool: clear plastic', variants: [v('Default Title', 16.99, { grams: 0 })] });
  assert.deepEqual([r[0].kg, r[0].e, r[0].pk], [1, 0, 16.99]);
});

test('a kit is weighed by its name, not by the first item in its stock code', () => {
  const r = one({ title: 'Up Fila ABS Rainbow 12 Pack', body_html: '2 x Up Fila ABS Black 500 gram 1.75mm', variants: [v('Default Title', 409, { grams: 12000, sku: 'C-21-02-Black (2 x 500 grams) + C-21-01-White (2 x 500 grams)' })] });
  assert.equal(r[0].kg, 6);
});

test('a minimum order counts as the pack', () => {
  const [r] = one({ title: 'JAYO PLA-CF Carbon Fiber Filament 1.1KG', body_html: '<li>Minimum order quantity: <b>3 rolls</b>.</li>', variants: [v('Black', 30, { compare_at_price: '40' })] });
  assert.deepEqual([r.kg, r.p, r.cp, r.pk, r.n], [3.3, 90, 120, 27.27, 'Buy 3+ rolls']);
  assert.equal(one({ title: 'JAYO PLA 1.1KG', body_html: 'minimum tolerance 0.02', variants: [v('Black', 30)] })[0].n, '');
});

test('a print bed sheet named after a plastic is not filament', () => {
  assert.equal(one({ title: 'Prusa CORE One PA Nylon Powder-coated Print Sheet', variants: [v('Default Title', 83.99)] }).length, 0);
});

test('a pack that lists every mix of rolls is one card per material', () => {
  const shop = { ...store, brand: 'TinyFab', rollKg: 1 };
  const mixes = ['3 × PLA Black', '2 × PLA Black + 1 × PLA White', '2 × PLA Black + 1 × PETG White', '1 × PLA Black + 1 × PLA Matte White + 1 × PLA Grey', '3 × PETG White', '2 × PETG White + 1 × PETG Black', '3 × PLA White', '3 × PLA Grey', '3 × PETG Silver'];
  const r = normaliseProduct(shop, { title: 'Essential Starter Pack', handle: 'pack', vendor: 'TinyFab 3D', product_type: '3D Printer Filament Bundle', tags: [], options: [{ name: 'Pack' }], variants: mixes.map((m, i) => ({ id: i, title: m, option1: m, price: '39.90', available: true, grams: 3834 })) });
  const cards = groupRows(r, { x: 'https://x.test' });
  assert.deepEqual(cards.map((g) => [g.t, g.m, g.kg, g.pk, g.c.map((c) => c[0])]), [['TinyFab PLA Essential Starter Pack', 'PLA', 3, 13.3, ['Mix your own colours']], ['TinyFab PETG Essential Starter Pack', 'PETG', 3, 13.3, ['Mix your own colours']]]);
});

test('stores that name products "line - colour", and boxes only the description sizes', () => {
  const shop = { ...store, brand: 'Creative Monkey', rollKg: 1, dashColour: true, packs: { box: 12 } };
  const of = (title, more = {}) => normaliseProduct(shop, { title, handle: 'h', vendor: 'Creative Monkey', tags: [], options: [{ name: 'Title' }], variants: [v('Default Title', 17.99)], ...more }).map((r) => [r.t, r.c, r.kg, r.pk, r.e])[0];
  assert.deepEqual(of('Essential PETG - Traffic Red'), ['Creative Monkey Essential PETG', 'Traffic Red', 1, 17.99, 0]);
  assert.deepEqual(of('Essential PETG - Transparent Yellow'), ['Creative Monkey Essential PETG Transparent', 'Yellow', 1, 17.99, 0]);
  assert.deepEqual(of('Tri-Colour Silk PLA -  Purple, Gold & Black'), ['Creative Monkey Tri-Colour Silk PLA', 'Purple, Gold & Black', 1, 17.99, 0]);
  const box = normaliseProduct(shop, { title: 'Essential PETG - by the Box', handle: 'box', tags: [], options: [{ name: 'Color' }], variants: [v('Black', 179.99, { option1: 'Black', grams: 16000 })] })[0];
  assert.deepEqual([box.t, box.c, box.kg, box.pk], ['Creative Monkey Essential PETG - by the Box', 'Black', 12, 15]);
});
