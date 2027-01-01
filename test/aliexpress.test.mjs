import test from 'node:test';
import assert from 'node:assert/strict';
import { aliTitle, client, collect, listingRows, signature, wellRated } from '../aliexpress.mjs';
import { titleLooksFilament } from '../lib.mjs';

const sku = (id, props, price, fee, from = 'AU', extra = {}) => ({ sku_id: String(id), sku_properties: JSON.stringify(Object.entries(props).map(([k, v]) => ({ [k]: v }))), sale_price_with_tax: String(price), price_with_tax: '99', shipping_fees: String(fee), currency: 'AUD', ship_from_country: from, ...extra });
const jayo = { product_id: '1005009', en_title: 'JAYO PLA/PETG/SILK/PLA+ 3D Printer Filament 1.1KG 1.75mm Neatly Wound For FDM 3D Printer And 3D Pen', brand: 'JAYO', image_link: 'https://ae-pic-a1.aliexpress-media.com/kf/a.jpg' };

test("signs a request the way AliExpress's own example does", () => {
  assert.equal(signature({ sign_method: 'sha256', timestamp: '1517820392000', method: 'aliexpress.logistics.redefining.getonlinelogisticsinfo', app_key: '123456', access_token: 'test', aliexpress_category_id: '200135143' }, 'helloworld'), 'F7F7926B67316C9D1E8E15F7E66940ED3059B1638C497D77973F30046EFB5BBB');
});

test('each option is priced on its own, with GST and postage, and knows where it ships from', () => {
  const rows = listingRows(jayo, [
    sku(1, { Color: 'PETG Black', 'Ships From': 'AUSTRALIA' }, 11.5, 3.2), sku(2, { Color: 'PETG White', 'Ships From': 'AUSTRALIA' }, 11.5, 3.2),
    sku(3, { Color: 'PLA Black', 'Ships From': 'CHINA' }, 9.9, 24.1, 'CN'), sku(4, { Color: 'PLA Red', 'Ships From': 'CHINA' }, 9.9, 60, 'CN'),
    sku(5, { Color: 'PLA Blue', 'Ships From': 'AUSTRALIA' }, 12, 0, 'AU', { currency: 'USD' }), sku(6, { Color: 'PLA Grey', 'Ships From': 'AUSTRALIA' }, 12, ''),
  ]);
  assert.deepEqual(rows.map((r) => [r.t, r.c, r.kg, r.ip, r.sh, r.p, r.pk, r.w]), [['JAYO PETG', 'Black', 1.1, 11.5, 3.2, 14.7, 13.36, 'AU'], ['JAYO PETG', 'White', 1.1, 11.5, 3.2, 14.7, 13.36, 'AU'], ['JAYO PLA', 'Black', 1.1, 9.9, 24.1, 34, 30.91, 'CN']]); // not the one over $40, in US dollars or with postage unknown
  assert.equal(rows[0].u, 'https://www.aliexpress.com/item/1005009.html?sku_id=1');
  assert.equal(rows[0].b, 'JAYO');
});

test('packs: the size comes from the option, and a listing that never says is left out', () => {
  const kingroon = { product_id: '7', en_title: 'KINGROON 10KG/5KG/1KG PLA Filament 1.75mm 3D Printer Filament', brand: 'KINGROON' };
  assert.deepEqual(listingRows(kingroon, [sku(1, { Color: 'Black', Size: '1KG' }, 20, 0), sku(2, { Color: 'Black', Size: '5KG' }, 75, 0), sku(3, { Color: 'Black', Size: '10KG' }, 130, 0)]).map((r) => [r.kg, r.pk]), [[1, 20], [5, 15], [10, 13]]);
  assert.deepEqual(listingRows(kingroon, [sku(1, { Color: 'Black' }, 20, 0), sku(2, { Color: 'White' }, 20, 0)]), []);
  assert.deepEqual(listingRows({ product_id: '8', en_title: 'SUNLU PLA Filament 1.75mm for 3D Printer', brand: 'SUNLU' }, [sku(1, { Color: 'Black' }, 20, 0)]), []);
  assert.deepEqual(listingRows({ product_id: '9', en_title: 'JAYO PETG Filament 1.1KG 5 Rolls 1.75mm', brand: 'JAYO' }, [sku(1, { Color: 'Black' }, 49.12, 0)]).map((r) => [r.kg, r.pk]), [[5.5, 8.93]]);
});

test('plain names out of a pile of search words', () => {
  const names = (en_title, brand, ...colours) => listingRows({ product_id: '1', en_title, brand }, colours.map((c, i) => sku(i, { Color: c }, 20, 0))).map((r) => `${r.t} | ${r.c}`);
  assert.deepEqual(names(jayo.en_title, 'JAYO', 'Silk PLA Gold', 'PLA+ White', 'PLA-Black', 'PLA Matte Dark Green', 'ABS Red'), ['JAYO Silk PLA | Gold', 'JAYO PLA+ | White', 'JAYO PLA | Black', 'JAYO Matte PLA | Dark Green']);
  assert.deepEqual(names('eSUN PLA+ Filament 1.75mm 1KG 2.2LB Spool 3D Printing Filament PLA PLUS', 'eSUN', 'Cold White'), ['eSUN PLA+ | Cold White']);
});

test('only listings people buy and like, and only filament', () => {
  assert.ok(wellRated({ evaluate_rate: '96.3%', lastest_volume: '412' }));
  for (const p of [{ evaluate_rate: '71.0%', lastest_volume: '412' }, { evaluate_rate: '100%', lastest_volume: '2' }, {}]) assert.ok(!wellRated(p));
  assert.ok(titleLooksFilament(aliTitle(jayo.en_title)));
  for (const t of ['Filament Dryer Box for 3D Printer Filament 1KG', '0.4mm Nozzle for PLA', 'Ender 3 V3 SE 3D Printer with 1KG PLA Filament']) assert.ok(!titleLooksFilament(aliTitle(t)), t);
});

// Both shapes its docs show: "streamlined", and wrapped in the method's name.
const reply = (o, status = 200) => ({ ok: status === 200, status, json: async () => o });
const found = (products) => ({ code: '0', resp_result: { result: { current_record_count: String(products.length), products }, resp_code: '200', resp_msg: 'success' } });
const wrapped = (name, o) => ({ code: '0', [`aliexpress_affiliate_product_${name}_response`]: o });

test('the whole run: signed search, every listing opened once, cards', async () => {
  const seen = [];
  const fetchImpl = async (url, o) => {
    const q = Object.fromEntries(new URLSearchParams(o.body));
    seen.push(q);
    const { sign, ...rest } = q;
    assert.equal(url, 'https://api-sg.aliexpress.com/sync');
    assert.equal(sign, signature(rest, 'S'));
    assert.ok(!o.body.includes('secret'));
    if (q.method === 'aliexpress.affiliate.product.query') {
      const hit = { product_id: 1005009, product_title: jayo.en_title, evaluate_rate: '97.1%', lastest_volume: 900 };
      if (q.keywords === 'petg filament 1kg') return reply(found([hit, { ...hit, product_id: 5, evaluate_rate: '60%' }, { ...hit, product_id: 6, product_title: 'Filament Dryer Box 1KG' }]));
      if (q.keywords === 'jayo filament') return reply(wrapped('query', { resp_result: { result: { products: { product: [hit] } }, resp_code: 200 } }));
      return reply({ code: '0', resp_result: { resp_code: '405', resp_msg: 'The result is empty' } });
    }
    assert.deepEqual([q.method, q.product_id, q.need_deliver_info, q.ship_to_country, q.target_currency], ['aliexpress.affiliate.product.sku.detail.get', '1005009', 'Yes', 'AU', 'AUD']);
    return reply(wrapped('sku_detail_get', { result: { result: { ae_item_info: jayo, ae_item_sku_info: [sku(1, { Color: 'PETG Black', 'Ships From': 'AUSTRALIA' }, 11.5, 3.2), sku(2, { Color: 'PETG Black', 'Ships From': 'CHINA' }, 11.5, 3.2, 'CN')] }, code: '200', success: 'true' } }));
  };
  const cards = await collect(client({ key: 'K', secret: 'S', fetchImpl }), () => {}, 0);
  assert.equal(seen.filter((q) => q.product_id).length, 1);
  assert.deepEqual(cards.map((g) => [g.m, g.kg, g.p, g.sh, g.pk, g.w, g.c.length]), [['PETG', 1.1, 11.5, 3.2, 13.36, 'AU', 1], ['PETG', 1.1, 11.5, 3.2, 13.36, 'CN', 1]]);
});

test('says plainly what is wrong with the keys, and waits when told to slow down', async () => {
  const api = (...answers) => client({ key: 'K', secret: 'S', pause: 0, fetchImpl: async () => answers.shift() });
  await assert.rejects(api(reply({ error_response: { code: 'InvalidApiKey', msg: 'Invalid app Key' } })).ask('m', {}), /refused the keys/);
  await assert.rejects(api(reply({ type: 'ISV', code: 'IncompleteSignature', message: 'The request signature does not conform' })).ask('m', {}), /refused the keys/);
  await assert.rejects(api(reply({ error_response: { code: 'InsufficientPermission', msg: 'no permission' } })).ask('m', {}), /hasn't opened m/);
  assert.deepEqual(await api(reply({ code: 'ApiCallLimit', message: 'This ban will last for 1 more seconds' }), reply(found([]))).ask('m', {}), { current_record_count: '0', products: [] });
});
