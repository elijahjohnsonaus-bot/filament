import test from 'node:test';
import assert from 'node:assert/strict';
import { perKg, readDeals, readFeed } from '../deals.mjs';

const item = (id, title, { url = 'https://shop.test/x', on = 'Wed, 30 Dec 2026 19:26:49 +1100', meta = '', state = '' } = {}) => `<item>
 <title>${title}</title>
 <link>https://www.ozbargain.com.au/node/${id}</link>
 <description><![CDATA[<div>...</div>]]></description>
 <ozb:meta comment-count="6" link="https://www.ozbargain.com.au/goto/${id}" ${meta} votes-pos="5" votes-neg="0" url="${url}" />
 ${state ? `<ozb:title-msg type="${state}">${state}</ozb:title-msg>` : ''}
 <pubDate>${on}</pubDate>
</item>`;
const feed = (...items) => `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>OzBargain - 3D Printer Filament</title><link>https://www.ozbargain.com.au/tag/3d-printer-filament/feed</link>${items.join('\n')}</channel></rss>`;

test('price per kg comes from the title, or not at all', () => {
  const is = (title, want) => assert.equal(perKg(title), want, title);
  is('Essential PETG - Transparent Yellow 1kg $15 + $5.49 Delivery ($0 C&C WA) @ Creative Monkey', 15);
  is('Elegoo Rapid PETG 4x1kg $63.99 Delivered @ Amazon AU', 16);
  is('ELEGOO Filament: Buy 3, Get 2 Free (Add 5): 5x 1kg Rapid PETG $50.95 ($49.75 eBay Plus) + Del ($0 to Metro Areas) @ ELEGOO eBay', 10.19);
  is('JAYO 3D Printer Filament PETG Black 5x 1.1kg A$49.12 Delivered ($8.93/kg) @ AWTECH Store AliExpress', 8.93);
  is('Jayo 3D Printer PETG Filament Bundle 5x 1.1kg (5.5kg) ~A$64 Delivered @ 3DJAYO Online Store AliExpress', 11.64);
  is('3D Filaments Volume Discount up to 12% off + Shipping Credit: e.g. 20 kg from $12.37/kg & + $24 Shipping Credit @ 3DMA', 12.37);
  is('Basic Matte PLA 1kg 3D Printer Filament $11.99 + Delivery ($0 SA C&C) @ 3D Radical Prints', 11.99);
  is('Bambu PLA Filament from $13.19, PETG from $12.09 When Buying 10 or More + 1 Free Gift + Delivery ($0 with $77 Order) @ Bambu Lab', null);
  is('20% off All Filament + Delivery ($0 over $99 Spend) @ Some Shop', null);
  is('Creality K1 Printer + 1kg PLA $499 Delivered @ Amazon AU', null);
});

test('reads the feed: where it is, when it ends, and whether it still counts', () => {
  const [a, b, c, ...more] = readFeed(feed(
    item(1, 'Essential PETG 1kg $15 + $5.49 Delivery ($0 C&amp;C WA) @ Creative Monkey', { meta: 'expiry="2027-01-04T02:00:00+11:00"' }),
    item(2, '5x 1kg Rapid PETG $50.95 @ ELEGOO eBay', { url: 'https://www.ebay.com.au/itm/397522916287?var=665908176630', meta: 'expiry="2026-12-27T00:00:00+11:00"', state: 'expired' }),
    item(3, '[NSW, VIC] PLA 1kg $9 Delivered @ Amazon AU', { url: 'https://www.amazon.com.au/dp/B0X' }),
    item(4, '[SA] Panchroma CoPE 1kg $9.95 In-Store Only @ 3D Printing Solutions (Adelaide)'),
    item(5, 'PLA 1kg $9 Pick up Only @ Somewhere'),
    item(6, '[Targeted] PLA 1kg $5 @ eBay', { state: 'targeted' }),
  ));
  assert.deepEqual([a.id, a.t, a.s, a.w, a.pk, a.end, a.over], [1, 'Essential PETG 1kg $15 + $5.49 Delivery ($0 C&C WA)', 'Creative Monkey', undefined, 15, '2027-01-03T15:00:00.000Z', undefined]);
  assert.deepEqual([b.s, b.w, b.pk, b.over], ['ELEGOO eBay', 'eBay', 10.19, true]);
  assert.deepEqual([c.id, c.w, c.pk], [3, 'Amazon', 9]);
  assert.equal(more.length, 0);
});

test('old posts without an end date count as over, and a feed that fails keeps the last list for a few days', async () => {
  const now = Date.parse('2027-01-01T10:00:00Z');
  const got = await readDeals(null, { now, get: async () => feed(item(1, 'PLA 1kg $10 @ A'), item(2, 'PLA 1kg $10 @ B', { on: 'Wed, 30 Sep 2026 19:26:49 +1000' })) });
  assert.deepEqual(got.list.map((d) => !!d.over), [false, true]);
  const fail = { get: async () => { throw new Error('HTTP 503'); } };
  assert.equal(await readDeals(got, { ...fail, now: now + 864e5 }), got);
  assert.equal(await readDeals(got, { ...fail, now: now + 5 * 864e5 }), undefined);
  assert.equal(await readDeals(undefined, { now, get: async () => '<html>Just a page</html>' }), undefined);
});
