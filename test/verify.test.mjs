import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, pagePrices, selfCheck, verify } from '../verify.mjs';

const ld = (offers) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', offers })}</script>`;
const offer = (id, price, currency = 'AUD', availability = 'http://schema.org/InStock') => ({ '@type': 'Offer', url: `https://x/products/a?variant=${id}`, price, priceCurrency: currency, availability });

test('reads the price of the right option, in any of the ways stores write it', () => {
  const html = ld([offer(1, '24.95'), offer(2, '30.00')]);
  assert.equal(judge(pagePrices(html), { id: '2', price: 30, currency: 'AUD' }).verdict, 'match');
  assert.equal(judge(pagePrices(html), { id: '2', price: 24.95, currency: 'AUD' }).verdict, 'different');
  assert.equal(judge(pagePrices(ld([offer(1, '15.00', 'USD')])), { id: '1', price: 24.95, currency: 'AUD' }).verdict, 'currency');
  assert.equal(judge(pagePrices(ld([offer(1, '24.95', 'AUD', 'https://schema.org/OutOfStock')])), { id: '1', price: 24.95, currency: 'AUD' }).verdict, 'sold out on the page');
  assert.equal(judge(pagePrices('<span itemprop="price" content="27.99">$27.99</span>'), { id: null, price: 27.99, currency: 'AUD' }).verdict, 'match');
  assert.equal(judge(pagePrices('{"price":{"amount":22.95,"currencyCode":"AUD"},"product":{"title":"PLA"},"id":"77","sku":""}'), { id: '77', price: 22.95, currency: 'AUD' }).verdict, 'match');
  assert.equal(judge(pagePrices('<p>hi</p>'), { id: '1', price: 1, currency: 'AUD' }).verdict, 'no price on page');
});

test('a price list that disagrees with the store pages is refused, one that agrees is kept', async () => {
  const s = { base: 'https://x', currency: 'AUD' };
  const g = { t: 'PLA', p: 24.95, kg: 1, c: [['Black', '/products/a?variant=1']] };
  const run = (html) => selfCheck(s, [g, g, g], { get: async () => html, pause: 0 });
  assert.equal((await run(ld([offer(1, '24.95')]))).ok, true);
  const bad = await run(ld([offer(1, '31.75')]));
  assert.equal(bad.ok, false);
  assert.equal(bad.seen.length, 3);
  assert.equal((await run('<p>no price</p>')).ok, null);
  assert.equal((await selfCheck(s, [], { pause: 0 })).ok, null);
});

test('the weekly check notices when a published postage rule is gone', async () => {
  const data = { stores: [{ key: 'a', name: 'A', base: 'https://a', currency: 'AUD', ok: true, count: 1 }, { key: 'b', name: 'B', base: 'https://b', currency: 'AUD', ok: true, count: 1 }], groups: ['a', 'b'].map((s) => ({ s, t: 'PLA', p: 24.95, kg: 1, c: [['Black', '/products/a?variant=1']] })) };
  const run = async (delivery, product) => Object.fromEntries((await verify(data, { each: 1, rules: { a: { says: 'over $77' }, b: { says: '$7.9', page: '/pages/post' } }, get: async (u) => (/pages/.test(u) ? delivery : ld([offer(1, '24.95')]) + product) })).map((r) => [r.key, [r.matched, r.post]]));
  assert.deepEqual(await run('<p>Under A$79 you pay <b>$7.9</b></p>', '<li>Free on orders over\n $77</li>'), { a: [1, true], b: [1, true] });
  assert.deepEqual(await run('<p>Under A$99 you pay $9.9</p>', '<li>Free on orders over $99</li>'), { a: [1, false], b: [1, false] });
});
