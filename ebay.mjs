// eBay AU through eBay's own Browse API (free developer keys), priced for a buyer in 2527.
// Opens every multi-option listing so each PLA/PETG option is priced on its own, then hands the
// result to the FilaOz worker. Listings are never written to this public repo.
// Usage: node ebay.mjs            (needs EBAY_CLIENT_ID and EBAY_CLIENT_SECRET)
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { groupRows } from './group.mjs';
import { normaliseProduct, round2, titleLooksFilament, wait } from './lib.mjs';

const API = 'https://api.ebay.com';
const WORKER = process.env.FILAOZ_URL || 'https://filament.elijahjohnsonaus.workers.dev';
const POSTCODE = '2527';
const CATEGORY = '183065'; // 3D Printer Filament on eBay AU
const QUERIES = ['pla filament 1kg', 'pla+ filament', 'silk pla filament', 'matte pla filament', 'high speed pla filament', 'petg filament 1kg',
  'bambu lab filament', 'sunlu filament', 'jayo filament', 'esun filament', 'elegoo filament', 'creality filament', 'polymaker filament', 'anycubic filament', 'kingroon filament', 'geeetech filament'];
const PAGES = 3; // of 200
// eBay allows 5,000 calls a day on free keys. Four runs a day at this cap stay under it.
const MAX_CALLS = 1100;
const KEEP = 500;
const MIN_SCORE = 100; // leave out brand-new and poorly rated sellers
const MIN_PERCENT = 97;

export function client({ id, secret, fetchImpl = fetch }) {
  let calls = 0;
  let token = null;
  return {
    get calls() { return calls; },
    async get(pathOrUrl) {
      if (!token) {
        const res = await fetchImpl(`${API}/identity/v1/oauth2/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') },
          body: 'grant_type=client_credentials&scope=' + encodeURIComponent(`${API}/oauth/api_scope`),
        });
        if (!res.ok) throw new Error(`eBay refused the keys (HTTP ${res.status}). Check both secrets are the Production ones and the keyset is switched on.`);
        token = (await res.json()).access_token;
      }
      const url = pathOrUrl.startsWith('http') ? pathOrUrl : API + pathOrUrl;
      if (!url.startsWith(API + '/buy/browse/')) throw new Error('unexpected eBay address');
      for (let attempt = 0; ; attempt++) {
        calls++;
        const res = await fetchImpl(url, { headers: {
          authorization: 'Bearer ' + token, 'x-ebay-c-marketplace-id': 'EBAY_AU', 'accept-language': 'en-AU',
          'x-ebay-c-enduserctx': `contextualLocation=${encodeURIComponent(`country=AU,zip=${POSTCODE}`)}`,
        } });
        if (res.ok) return res.json();
        if (res.status === 403) throw new Error('eBay has not opened the Browse API to these keys yet (HTTP 403).');
        if (attempt >= 2 || (res.status !== 429 && res.status < 500)) { const e = new Error(`eBay HTTP ${res.status}`); e.status = res.status; throw e; }
        await wait(3000 * (attempt + 1));
      }
    },
  };
}

const aud = (m) => (m?.currency === 'AUD' && isFinite(parseFloat(m.value)) ? parseFloat(m.value) : null);
const postage = (it) => {
  const costs = (it.shippingOptions || []).map((s) => aud(s.shippingCost)).filter((x) => x != null);
  return costs.length ? Math.min(...costs) : null;
};
// Sellers in the filament category pad titles with "3D Printer". Only a title with no filament or weight in it is a real printer.
export const ebayTitle = (t) => (/filament/i.test(t) && /\d\s?kg\b/i.test(t) && !/\b(?:ender|kobra|neptune|bambu lab (?:a1|p1|x1|h2)|k1|k2|printer kit|with printer)\b/i.test(t) ? t.replace(/\b(?:for\s+)?(?:fdm\s+)?3D[\s-]*Print(?:ers?|ing)\b/gi, ' ').replace(/\s+/g, ' ').trim() : t);
const cleanLink = (u) => { try { const x = new URL(u); const v = x.searchParams.get('var'); return `https://www.ebay.com.au${x.pathname.replace(/\/itm\/(?:[^/]+\/)?(\d+).*/, '/itm/$1')}${v ? '?var=' + v : ''}`; } catch { return ''; } };
export const goodSeller = (s) => Number(s?.feedbackScore) >= MIN_SCORE && Number(s?.feedbackPercentage) >= MIN_PERCENT;

// Turn a listing (one item, or every option of a multi-option one) into the same shape as a shop product.
export function listingRows(items, rawTitle) {
  const title = ebayTitle(rawTitle);
  const store = { key: 'ebay', base: 'https://www.ebay.com.au', allFilament: true };
  const names = [...new Set(items.flatMap((it) => (it.localizedAspects || []).map((a) => a.name)))];
  const value = (it, n) => (it.localizedAspects || []).find((a) => a.name === n)?.value ?? '';
  const varying = items.length > 1 ? names.filter((n) => new Set(items.map((it) => value(it, n))).size > 1).slice(0, 3) : [];
  const post = new Map();
  const variants = items.map((it, i) => {
    const url = cleanLink(it.itemWebUrl) || `#${i}`;
    post.set(url, postage(it));
    const opts = Object.fromEntries(varying.map((n, k) => ['option' + (k + 1), value(it, n)]));
    const stock = it.estimatedAvailabilities?.[0]?.estimatedAvailabilityStatus;
    return { id: it.itemId, title: varying.map((n) => value(it, n)).join(' / '), ...opts, price: aud(it.price), compare_at_price: aud(it.marketingPrice?.originalPrice), available: stock !== 'OUT_OF_STOCK', grams: 0, url };
  }).filter((v) => v.price);
  const brand = names.includes('Brand') ? value(items[0], 'Brand') : '';
  return normaliseProduct(store, {
    title, vendor: /^(?:unbranded|does not apply|n\/?a)$/i.test(brand) ? '' : brand, product_type: 'Filament', tags: [], options: varying.map((name) => ({ name })), image: items[0]?.image?.imageUrl || '', variants,
  }).filter((r) => r.a && r.kg && r.kg <= 20 && (r.m === 'PLA' || r.m === 'PETG') && /^https:\/\/www\.ebay\.com\.au\/itm\/\d+/.test(r.u))
    .map((r) => { const sh = post.get(r.u); return { ...r, sh, ip: r.p, p: round2(r.p + (sh || 0)), pk: round2((r.p + (sh || 0)) / r.kg), cp: null }; });
}

export function toCards(rows) {
  const info = new Map(rows.map((r) => [r.u, r]));
  return groupRows(rows, {}).map((g) => {
    const r = info.get(g.c[0][1]);
    return { ...g, p: r.ip, sh: r.sh == null ? undefined : round2(r.sh) };
  });
}

export async function collect(api, log = console.log) {
  const singles = new Map();
  const groups = new Map();
  let skipped = 0;
  for (const q of QUERIES) {
    for (let page = 0; page < PAGES; page++) {
      const params = new URLSearchParams({
        q, category_ids: CATEGORY, sort: 'price', limit: '200', offset: String(page * 200),
        filter: 'buyingOptions:{FIXED_PRICE},conditions:{NEW},itemLocationCountry:AU,deliveryCountry:AU,priceCurrency:AUD,price:[6..400]',
      });
      const j = await api.get('/buy/browse/v1/item_summary/search?' + params);
      const batch = j.itemSummaries || [];
      for (const it of batch) {
        if (!goodSeller(it.seller)) { skipped++; continue; }
        if (!titleLooksFilament(ebayTitle(it.title))) continue;
        const gid = it.itemGroupHref && new URL(it.itemGroupHref).searchParams.get('item_group_id');
        if (gid) groups.set(gid, it); else singles.set(it.itemId, it);
      }
      if (batch.length < 200) break;
      await wait(150);
    }
  }
  log(`${singles.size} single listings, ${groups.size} multi-option listings, ${skipped} skipped for seller rating`);
  const rows = [...singles.values()].flatMap((it) => {
    // A single listing whose title names several sizes doesn't say which one the price is for.
    const sizes = new Set([...it.title.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s?kg\b/gi)].map((m) => +m[1]));
    return sizes.size > 1 && !/\d\s*(?:x|×)\s*\d/i.test(it.title) ? [] : listingRows([it], it.title);
  });
  let opened = 0;
  for (const [gid, it] of groups) {
    if (api.calls >= MAX_CALLS) { log(`stopped at ${opened} of ${groups.size} multi-option listings to stay under eBay's daily limit`); break; }
    try {
      const j = await api.get('/buy/browse/v1/item/get_items_by_item_group?item_group_id=' + encodeURIComponent(gid));
      rows.push(...listingRows(j.items || [], j.items?.[0]?.primaryItemGroup?.itemGroupTitle || it.title));
      opened++;
    } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
    await wait(80);
  }
  const cards = toCards(rows).slice(0, KEEP);
  log(`${opened} multi-option listings opened, ${rows.length} PLA/PETG options, ${cards.length} cards kept, ${api.calls} eBay calls used`);
  return cards;
}

// GitHub signs a short-lived pass saying which repo and branch this job belongs to; the worker checks it.
export async function upload(name, body) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: u, ACTIONS_ID_TOKEN_REQUEST_TOKEN: t } = process.env;
  if (!u) throw new Error('not running on GitHub Actions, nothing uploaded');
  const pass = (await (await fetch(`${u}&audience=filaoz`, { headers: { authorization: 'bearer ' + t } })).json()).value;
  const res = await fetch(`${WORKER}/${name}.json`, { method: 'POST', headers: { authorization: 'Bearer ' + pass, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`worker said HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.text();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--test-upload')) {
    console.log('worker says: ' + (await upload('ebay', { test: true })));
  } else if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_CLIENT_SECRET) {
    console.log('::notice::eBay is not switched on yet: add EBAY_CLIENT_ID and EBAY_CLIENT_SECRET under Settings > Secrets and variables > Actions.');
  } else {
    const cards = await collect(client({ id: process.env.EBAY_CLIENT_ID, secret: process.env.EBAY_CLIENT_SECRET }));
    if (!cards.length) throw new Error('eBay returned no usable PLA or PETG listings');
    const body = { schema: 2, checkedAt: new Date().toISOString(), postcode: POSTCODE, groups: cards };
    if (process.argv.includes('--out')) await writeFile(process.argv[process.argv.indexOf('--out') + 1], JSON.stringify(body));
    else console.log('worker says: ' + (await upload('ebay', body)));
  }
}
