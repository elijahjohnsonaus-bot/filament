import test from 'node:test';
import assert from 'node:assert/strict';
import { client, collect, ebayTitle, goodSeller, listingRows, toCards } from '../ebay.mjs';
import { titleLooksFilament } from '../lib.mjs';

const aspects = (o) => Object.entries(o).map(([name, value]) => ({ type: 'STRING', name, value }));
const option = (id, o, price, post, extra = {}) => ({
  itemId: `v1|111|${id}`, title: 'JAYO PLA PETG 3D Printer Filament 1.75mm 1.1KG', price: { value: String(price), currency: 'AUD' },
  itemWebUrl: `https://www.ebay.com.au/itm/403897961265?var=${id}&hash=abc`, localizedAspects: aspects({ Brand: 'JAYO', ...o }),
  shippingOptions: post == null ? [] : [{ shippingCost: { value: String(post), currency: 'AUD' } }], estimatedAvailabilities: [{ estimatedAvailabilityStatus: 'IN_STOCK' }], ...extra,
});

test('each option of a multi-option listing is priced on its own, with postage to 2527', () => {
  const rows = listingRows([
    option('673783004529', { Material: 'PLA', Colour: 'Black' }, 22.99, 0),
    option('673783004530', { Material: 'PLA', Colour: 'White' }, 22.99, 0),
    option('673783004531', { Material: 'PETG', Colour: 'Black' }, 24.2, 5.5),
    option('673783004532', { Material: 'TPU', Colour: 'Black' }, 30, 0),
    option('673783004533', { Material: 'PETG', Colour: 'Red' }, 24.2, 5.5, { estimatedAvailabilities: [{ estimatedAvailabilityStatus: 'OUT_OF_STOCK' }] }),
  ], '[BUY 10 PAY 6] JAYO PLA PETG TPU 3D Printer Filament 1.75mm 1.1KG');
  const cards = toCards(rows);
  assert.equal(cards.length, 2);
  const [pla, petg] = cards;
  assert.equal(pla.m, 'PLA');
  assert.equal(pla.t, 'JAYO PLA');
  assert.equal(pla.kg, 1.1);
  assert.equal(pla.pk, 20.9);
  assert.deepEqual(pla.c.map((c) => c[0]), ['Black', 'White']);
  assert.equal(pla.c[0][1], 'https://www.ebay.com.au/itm/403897961265?var=673783004529');
  assert.equal(petg.p, 24.2);
  assert.equal(petg.sh, 5.5);
  assert.equal(petg.pk, 27);
});

test('a cheap roll with dear postage is ranked by what you actually pay', () => {
  const r = listingRows([{ itemId: 'v1|1|0', title: 'PLA+ 3D Printer Filament 1KG', price: { value: '8.92', currency: 'AUD' }, itemWebUrl: 'https://www.ebay.com.au/itm/127982972738', shippingOptions: [{ shippingCost: { value: '13.44', currency: 'AUD' } }] }], 'PLA+ 3D Printer Filament 1KG');
  assert.equal(r[0].pk, 22.36);
});

test('seller names never leave the collector, and poor sellers are skipped', () => {
  assert.equal(goodSeller({ feedbackScore: 5000, feedbackPercentage: '99.1' }), true);
  assert.equal(goodSeller({ feedbackScore: 12, feedbackPercentage: '100' }), false);
  const rows = listingRows([option('673783004529', { Material: 'PLA' }, 22, 0, { seller: { username: 'somebody' } })], 'JAYO PLA Filament 1KG');
  assert.equal(JSON.stringify(rows).includes('somebody'), false);
});

test('the whole run: token, search, open groups, cards', async () => {
  const seen = [];
  const fetchImpl = async (url, o) => {
    seen.push([url, o]);
    const json = (x) => ({ ok: true, status: 200, json: async () => x });
    if (url.includes('/oauth2/token')) return json({ access_token: 'T' });
    if (url.includes('/item_summary/search')) {
      return json({ itemSummaries: url.includes('q=pla+filament+1kg') ? [
        { itemId: 'v1|5|0', title: 'eSUN PLA+ Filament 1.75mm 1KG Black', price: { value: '21', currency: 'AUD' }, seller: { feedbackScore: 900, feedbackPercentage: '99.9' }, itemWebUrl: 'https://www.ebay.com.au/itm/555555555555', shippingOptions: [{ shippingCost: { value: '0.00', currency: 'AUD' } }] },
        { itemId: 'v1|111|1', title: 'JAYO PLA PETG 3D Printer Filament 1.75mm 1.1KG', itemGroupHref: 'https://api.ebay.com/buy/browse/v1/item/get_items_by_item_group?item_group_id=403897961265', price: { value: '19', currency: 'AUD' }, seller: { feedbackScore: 900, feedbackPercentage: '99.9' } },
      ] : [] });
    }
    if (url.includes('item_group_id=403897961265')) return json({ items: [option('673783004529', { Material: 'PLA', Colour: 'Black' }, 22.99, 0), option('673783004531', { Material: 'PETG', Colour: 'Black' }, 24.2, 5.5)] });
    throw new Error('unexpected ' + url);
  };
  const cards = await collect(client({ id: 'a', secret: 'b', fetchImpl }), () => {});
  assert.deepEqual(cards.map((c) => [c.t, c.m, c.pk]), [['JAYO PLA', 'PLA', 20.9], ['eSUN PLA+', 'PLA', 21], ['JAYO PETG', 'PETG', 27]]);
  const search = seen.find(([u]) => u.includes('item_summary/search'));
  assert.equal(search[1].headers['x-ebay-c-marketplace-id'], 'EBAY_AU');
  assert.equal(search[1].headers['x-ebay-c-enduserctx'], 'contextualLocation=country%3DAU%2Czip%3D2527');
  assert.match(decodeURIComponent(search[0]), /itemLocationCountry:AU/);
});

test('"3D Printer" tacked onto a filament title does not hide the listing, a real printer still goes', () => {
  assert.equal(titleLooksFilament(ebayTitle('JAYO PETG Grey Filament 1.75mm 1.1KG Spool Tangle Free 3D Printer')), true);
  assert.equal(titleLooksFilament(ebayTitle('Creality Ender 3 3D Printer with 1kg PLA Filament')), false);
  assert.equal(titleLooksFilament(ebayTitle('FDM 3D Printer Auto Levelling')), false);
});
