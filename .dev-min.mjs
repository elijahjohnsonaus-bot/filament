import { getText, wait } from './lib.mjs';
import { callStore } from './assistant.mjs';
const S = 'https://store.sunlu.com', J = 'https://store.jayo3d.com';
const pages = [
  `${S}/products/australia-sunlu-basic-filament-collection-pla-pla-pla-2-0-petg-pla-matte-pla-meta-from-everyday-prints-to-pro-results?variant=52244835369242&country=AU`,
  `${S}/products/over-6kg-of-pla-pla-meta-3d-filaments-1kg-2-2lbs-fit-most-of-fdm-printer?variant=45470436688154&country=AU`,
  `${S}/products/sunlu-pla-metallic-3d-filament-1kg?variant=52787875578138&country=AU`,
  `${S}/products/3d-printer-filament-bundle?variant=53847294017818&country=AU`,
  `${J}/products/new-colors-jayo-petg-1-1kg-3d-printing-filament-reusable-spool?variant=58189304430897&country=AU`,
  `${J}/products/au-jayo-high-speed-petg-1-1kg?variant=58189392118065&country=AU`,
  `${J}/products/filament-bundles-5-20-rolls?variant=57875953385777&country=AU`,
];
for (const u of pages) {
  let html = '';
  try { html = await getText(u, { headers: { cookie: 'localization=AU; cart_currency=AUD' }, tries: 2 }); } catch (e) { console.log('==', u, e.message); continue; }
  console.log('\n==', u.slice(0, 120), html.length);
  for (const re of [/at least/gi, /(?:Buy|Over) \d+\+? ?(?:rolls|kg)/gi, /Save \d+%/gi, /min(?:imum)?[_A-Za-z]{0,20}(?:qty|quantity|order)/gi, /multi-?variants?/gi, /quantity_rule/gi, /"min"\s*:/gi]) {
    const m = [...html.matchAll(re)];
    console.log(String(re), m.length);
    for (const x of m.slice(0, 3)) console.log('    ', html.slice(Math.max(0, x.index - 160), x.index + 260).replace(/\s+/g, ' '));
  }
  await wait(3000);
}
const HOME = { address_country: 'AU', address_region: 'NSW', postal_code: '2527', address_locality: 'Albion Park' };
for (const [base, id, n] of [[S, '52244835369242', 4], [S, '52244835369242', 10], [J, '58189392118065', 4]]) {
  try {
    const c = await callStore(base, 'create_checkout', { checkout: { currency: 'AUD', line_items: [{ quantity: n, item: { id: `gid://shopify/ProductVariant/${id}` } }], context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD', intent: 'Comparing the delivered price of filament between stores before choosing one' }, fulfillment: { methods: [{ type: 'shipping', destinations: [HOME] }] } } });
    const { fulfillment, ...rest } = c;
    console.log('\n## checkout', base, id, 'x', n, JSON.stringify({ line_items: c.line_items, totals: c.totals, discounts: c.discounts, messages: c.messages }).slice(0, 2500), Object.keys(rest).join(','));
    if (c.id) await callStore(base, 'cancel_checkout', { id: c.id }).catch((e) => console.log('cancel', e.message));
  } catch (e) { console.log('## checkout', base, id, n, e.message); }
  await wait(4000);
}
