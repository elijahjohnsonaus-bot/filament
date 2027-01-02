// JB Hi-Fi. Its filament collections have no feed, but each product does. The list of filament
// products comes from the sitemap once a week; the prices are read every scan.
// Marketplace items (sold by someone else through JB) carry a "Seller" option and are skipped.
// "Get 30% off when you buy 6 or more" is on the product pages only. One page per product line is read for it, once a day.
import { getJson, getText, normaliseProduct, wait } from '../lib.mjs';
import { sitemapLocs } from './next.mjs';

const WANTED = /(?:^|-)(?:pla|petg)(?:-|$)/;
const WEEK = 6.5 * 864e5;
const DAY = 18 * 36e5;
export const offerOn = (html) => [...html.matchAll(/Get (\d+)% OFF#? when you buy (\d+) or more/gi)].map((m) => [+m[2], +m[1] / 100]).slice(0, 1);
const lineOf = (title) => String(title).replace(/\s*\([^)]*\)/g, '').trim(); // without the colour

export async function scanJbHifi(store, { state, log }) {
  const mem = state[store.key] || {};
  const full = !mem.handles?.length || !(Date.now() - Date.parse(mem.at) < WEEK);
  let handles = mem.handles || [];
  if (full) {
    const maps = sitemapLocs(await getText(`${store.base}/sitemap.xml`)).filter((u) => /sitemap_products/.test(u));
    const found = new Set();
    for (const u of maps) {
      for (const p of sitemapLocs(await getText(u))) { const h = p.split('/products/')[1]; if (h && /filament/.test(h) && WANTED.test(h)) found.add(h); }
      await wait(250);
    }
    handles = [...found];
    log(`${store.key}: ${handles.length} filament products in ${maps.length} sitemaps`);
  }
  const rows = [];
  const own = [];
  const offers = Date.now() - Date.parse(mem.offers?.at) < DAY ? mem.offers : { at: new Date().toISOString(), lines: {} };
  for (const h of handles) {
    await wait(300);
    let p;
    try { p = await getJson(`${store.base}/products/${h}.js`); } catch (e) { if (e.status === 404) continue; throw e; }
    if (p.options?.[0]?.name === 'Seller') continue;
    own.push(h);
    const line = lineOf(p.title);
    if (!(line in offers.lines)) { await wait(300); offers.lines[line] = offerOn(await getText(`${store.base}/products/${h}`).catch(() => '')); }
    rows.push(...normaliseProduct(store, {
      ...p, steps: offers.lines[line], handle: h, product_type: 'Filament', vendor: p.vendor, tags: [], options: [], image: p.featured_image ? 'https:' + String(p.featured_image).replace(/^https?:/, '') : '',
      variants: p.variants.map((v) => ({ ...v, price: v.price / 100, compare_at_price: v.compare_at_price ? v.compare_at_price / 100 : null, grams: v.weight, url: `${store.base}/products/${h}` })),
    }));
  }
  state[store.key] = { at: full ? new Date().toISOString() : mem.at, handles: own, offers };
  log(`${store.key}: ${own.length} sold by JB itself`);
  return { rows };
}
