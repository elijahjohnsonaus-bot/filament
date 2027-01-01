import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, pagePrices, selfCheck } from '../verify.mjs';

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
