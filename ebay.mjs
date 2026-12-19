// eBay AU via the official Browse API. Needs free developer keys in the
// EBAY_CLIENT_ID and EBAY_CLIENT_SECRET secrets. Without them the scan skips eBay.
import { parseWeight, parseMaterial, parseDiameter, titleLooksFilament } from './lib.mjs';

const QUERIES = ['pla filament', 'pla+ filament', 'silk pla filament', 'petg filament', 'abs filament', 'asa filament', 'tpu filament', '3d printer filament 1kg'];
const CATEGORY = '183065'; // 3D Printer Filament on eBay AU
const PAGES = 5; // 200 items a page

async function token(id, secret, fetchImpl) {
  const res = await fetchImpl('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') },
    body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope'),
  });
  if (!res.ok) throw new Error(`eBay token HTTP ${res.status} (check the keys)`);
  return (await res.json()).access_token;
}

export function normaliseEbay(store, it) {
  const title = (it.title || '').trim();
  if (!titleLooksFilament(title)) return null;
  if (it.price?.currency !== 'AUD') return null;
  const price = parseFloat(it.price.value);
  if (!isFinite(price) || price <= 0) return null;
  // Titles listing several weights ("1KG 5KG 10KG") are variation listings: the price is the cheapest one, so skip.
  const kgs = new Set([...title.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s?kg\b/gi)].map((m) => +m[1]));
  if (kgs.size > 1 && !/\d\s*(?:x|×)\s*\d/i.test(title)) return null;
  const w = parseWeight([title], 0);
  if (!w.kg) return null;
  const mat = parseMaterial(title);
  const ship = it.shippingOptions?.[0]?.shippingCost;
  const sh = ship ? Math.round(parseFloat(ship.value) * 100) / 100 : null;
  const orig = parseFloat(it.marketingPrice?.originalPrice?.value);
  const img = it.image?.imageUrl || it.thumbnailImages?.[0]?.imageUrl || '';
  return {
    id: `${store.key}:${it.itemId}`,
    s: store.key,
    t: title,
    v: it.seller?.username || '',
    c: '',
    m: mat.base,
    f: mat.finish,
    d: parseDiameter(title),
    kg: w.kg,
    e: 0,
    p: Math.round(price * 100) / 100,
    cp: isFinite(orig) && orig > price ? Math.round(orig * 100) / 100 : null,
    pk: Math.round((price / w.kg) * 100) / 100,
    a: 1,
    r: /refill|no spool|spoolless|without spool|minimal packaging|eco ?pack/i.test(title) ? 1 : 0,
    u: it.itemWebUrl,
    i: img,
    sh: isFinite(sh) ? sh : null,
  };
}

export async function fetchEbay(store, { id, secret, fetchImpl = fetch, log = console.log } = {}) {
  const tok = await token(id, secret, fetchImpl);
  const seen = new Map();
  for (const q of QUERIES) {
    for (let page = 0; page < PAGES; page++) {
      const params = new URLSearchParams({
        q,
        category_ids: CATEGORY,
        filter: 'buyingOptions:{FIXED_PRICE},conditions:{NEW},deliveryCountry:AU,priceCurrency:AUD,price:[3..400]',
        limit: '200',
        offset: String(page * 200),
      });
      const res = await fetchImpl('https://api.ebay.com/buy/browse/v1/item_summary/search?' + params, {
        headers: {
          authorization: 'Bearer ' + tok,
          'x-ebay-c-marketplace-id': 'EBAY_AU',
          // Quote shipping to the user's postcode.
          'x-ebay-c-enduserctx': 'contextualLocation=country%3DAU%2Czip%3D2527',
        },
      });
      if (!res.ok) throw new Error(`eBay search HTTP ${res.status}`);
      const j = await res.json();
      const batch = j.itemSummaries || [];
      for (const it of batch) seen.set(it.itemId, it);
      log(`  ebay "${q}" page ${page + 1}: ${batch.length}`);
      if (batch.length < 200) break;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  return [...seen.values()];
}
