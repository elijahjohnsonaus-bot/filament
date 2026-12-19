// Listings gathered by an outside agent (Claude Duet) for marketplaces with no free feed:
// Amazon AU, eBay AU (web) and AliExpress. The agent writes market.json; every row is
// checked here before it can reach the app, and the app marks them "unverified".
import { createHash } from 'node:crypto';
import { parseWeight, parseMaterial, parseDiameter, titleLooksFilament } from './lib.mjs';

export const MARKET_STORES = {
  'amazon-au': { name: 'Amazon AU', base: 'https://www.amazon.com.au', hosts: ['amazon.com.au'] },
  'ebay-au-web': { name: 'eBay AU (web)', base: 'https://www.ebay.com.au', hosts: ['ebay.com.au'] },
  aliexpress: { name: 'AliExpress', base: 'https://www.aliexpress.com', hosts: ['aliexpress.com', 'aliexpress.us'] },
};
const MAX_AGE_H = 72;

export function checkMarketRow(row, now = Date.now()) {
  const reject = (why) => ({ why });
  const st = MARKET_STORES[row?.store];
  if (!st) return reject('unknown store');
  const title = String(row.title || '').trim();
  if (!title) return reject('no title');
  let url;
  try { url = new URL(row.url); } catch { return reject('bad url'); }
  if (url.protocol !== 'https:' || !st.hosts.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))) return reject('url not on ' + st.name);
  if (row.currency !== 'AUD') return reject('price not in AUD');
  const price = Number(row.price);
  if (!isFinite(price) || price < 3 || price > 400) return reject('price out of range');
  const age = (now - Date.parse(row.checkedAt)) / 36e5;
  if (!isFinite(age) || age > MAX_AGE_H || age < -1) return reject('stale or missing checkedAt');
  // One option (colour, material, size) of a listing that offers several, priced on its own.
  const option = row.option == null ? '' : String(row.option).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (row.option != null && !option) return reject('empty option');
  if (!titleLooksFilament(option ? title + ' ' + option : title)) return reject('not filament');
  const kgsIn = (s) => new Set([...s.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s?kg\b/gi)].map((m) => +m[1]));
  const optKgs = kgsIn(option);
  if (optKgs.size > 1) return reject('variation listing');
  const kgs = kgsIn(title);
  if (!optKgs.size && kgs.size > 1 && !/\d\s*(?:x|×)\s*\d/i.test(title)) return reject('variation listing');
  const fromTitle = parseWeight([optKgs.size ? option : title], 0).kg;
  let kg = Number(row.kg);
  if (!isFinite(kg) || kg <= 0) kg = fromTitle;
  if (!kg) return reject('no weight');
  if (fromTitle && Math.abs(fromTitle - kg) / fromTitle > 0.05) return reject('weight disagrees with title');
  if (kg < 0.2 || kg > 20) return reject('weight out of range');
  const pk = Math.round((price / kg) * 100) / 100;
  if (pk < 5 || pk > 150) return reject('price per kg implausible');
  let sh = row.shipping == null ? null : Number(row.shipping);
  if (sh != null && (!isFinite(sh) || sh < 0 || sh > 100)) sh = null;
  // An option that names its own material (e.g. "PETG Black") wins over a title that lists several.
  const mOpt = option ? parseMaterial(option) : null;
  const mat = mOpt && mOpt.base !== 'Other' ? mOpt : parseMaterial(option ? title + ' ' + option : title);
  const page = url.origin + url.pathname.replace(/\/+$/, '');
  const varId = /^\d{6,20}$/.test(url.searchParams.get('var') || '') ? url.searchParams.get('var') : '';
  const link = varId ? page + '?var=' + varId : page;
  const canon = option ? page + '#' + (varId || option.toLowerCase()) : page;
  return {
    item: {
      id: `${row.store}:${createHash('sha1').update(canon).digest('hex').slice(0, 12)}`,
      s: row.store,
      t: title,
      v: row.seller ? String(row.seller).slice(0, 60) : '',
      c: option,
      m: mat.base,
      f: mat.finish,
      d: parseDiameter(title + ' ' + option),
      kg,
      e: 0,
      p: Math.round(price * 100) / 100,
      cp: null,
      pk,
      a: 1,
      r: /refill|no spool|spoolless|without spool|minimal packaging|eco ?pack/i.test(title + ' ' + option) ? 1 : 0,
      u: link,
      i: typeof row.image === 'string' && row.image.startsWith('https://') ? row.image : '',
      sh: sh == null ? null : Math.round(sh * 100) / 100,
      x: 1,
    },
    canon,
  };
}

export function buildMarket(file, now = Date.now()) {
  const rows = Array.isArray(file?.listings) ? file.listings : [];
  const seen = new Set();
  const items = [];
  const rejected = {};
  const latest = {};
  for (const row of rows) {
    const r = checkMarketRow(row, now);
    if (r.why) { rejected[r.why] = (rejected[r.why] || 0) + 1; continue; }
    if (seen.has(r.canon)) continue;
    seen.add(r.canon);
    items.push(r.item);
    const t = Date.parse(row.checkedAt);
    if (!latest[row.store] || t > latest[row.store]) latest[row.store] = t;
  }
  const meta = Object.keys(latest).map((key) => {
    const st = MARKET_STORES[key];
    return {
      key, name: st.name, base: st.base, currency: 'AUD', country: 'AU', ship: { perItem: true },
      scannedAt: new Date(latest[key]).toISOString(), ok: true, unverified: true,
      count: items.filter((i) => i.s === key).length,
    };
  });
  return { items, meta, rejected };
}
