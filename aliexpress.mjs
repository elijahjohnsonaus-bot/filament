// AliExpress through its own API for affiliates (free keys), priced for a buyer in Australia.
// Opens each filament listing so every PLA/PETG option is priced on its own, GST and postage included, then hands
// the result to the FilaOz worker. Listings are never written to this public repo.
// Its docs: https://openservice.aliexpress.com/doc/api.htm (AE-Affiliate)
// Usage: node aliexpress.mjs            (needs ALIEXPRESS_APP_KEY and ALIEXPRESS_APP_SECRET)
import { createHmac } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ebayTitle, toCards } from './ebay.mjs';
import { ask } from './home.mjs';
import { normaliseProduct, round2, titleLooksFilament, wait } from './lib.mjs';

const API = 'https://api-sg.aliexpress.com/sync';
const QUERIES = ['pla filament 1kg', 'petg filament 1kg', 'pla filament 5kg', 'petg filament 5kg', 'pla filament 10kg', 'petg filament 10kg', 'silk pla filament 1kg', 'matte pla filament 1kg', 'high speed pla filament',
  'jayo filament', 'sunlu filament', 'esun filament', 'kingroon filament', 'geeetech filament', 'elegoo filament', 'creality filament', 'anycubic filament', 'eryone filament', 'bambu lab filament'];
const PAGES = 2; // of 50, best sellers first
const MAX_LISTINGS = 300; // opened per run
const KEEP = 500;
const MIN_RATING = 90; // per cent
const MIN_SOLD = 10; // lately. Leaves out listings nobody has tried
const MOST = 40; // dollars per kg, posted

// Every request is signed with the secret, so the secret itself is never sent.
export const signature = (params, secret) => createHmac('sha256', secret).update(Object.keys(params).sort().map((k) => k + params[k]).join('')).digest('hex').toUpperCase();

export function client({ key, secret, fetchImpl = fetch, now = Date.now, pause = 1500 }) {
  let calls = 0;
  return {
    get calls() { return calls; },
    // The answer, or null when there's nothing that matches.
    async ask(method, args) {
      for (let attempt = 0; ; attempt++) {
        calls++;
        const params = { app_key: key, method, sign_method: 'sha256', timestamp: String(now()), ship_to_country: 'AU', target_currency: 'AUD', target_language: 'EN', ...args };
        const res = await fetchImpl(API, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams({ ...params, sign: signature(params, secret) }).toString() });
        const body = await res.json().catch(() => null);
        const bad = body?.error_response || (body && body.code != null && String(body.code) !== '0' ? body : null);
        if (res.ok && body && !bad) {
          const r = (Object.entries(body).find(([k]) => k.endsWith('_response'))?.[1]) || body;
          const x = r.resp_result || r.result;
          const code = String(x?.resp_code ?? x?.code ?? '200');
          if (code === '200') return x?.result ?? null;
          if (code === '405') return null;
          throw new Error(`AliExpress said ${code}: ${x.resp_msg || x.msg || x.message || 'no reason given'}`);
        }
        const why = bad ? `${bad.code} ${bad.msg || bad.message || ''}`.trim() : `HTTP ${res.status}`;
        if (/app ?key|signature|appsecret/i.test(why)) throw new Error(`AliExpress refused the keys (${why}). Check both secrets came from the same app.`);
        if (/permission|illegalaccess|authori[sz]/i.test(why)) throw new Error(`AliExpress hasn't opened ${method} to these keys (${why}).`);
        if (attempt >= 3 || !(res.status === 429 || res.status >= 500 || /limit|timeout|unavailable|busy/i.test(why))) throw new Error(`AliExpress: ${why}`);
        await wait(pause * (attempt + 1));
      }
    },
  };
}

const list = (x) => (Array.isArray(x) ? x : Object.values(x || {}).find(Array.isArray) || []);
const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) ? n : null; };
// Sellers pad their titles with everything the filament fits.
export const aliTitle = (t) => ebayTitle(String(t || '').replace(/(?:\b(?:and|or|for)\b|[&\/+,])?\s*\b3D\s*(?:print(?:ing|er)?\s*)?pens?\b/gi, ' ').replace(/\s+/g, ' ').trim());
export const wellRated = (p) => (num(p.evaluate_rate) ?? 0) >= MIN_RATING && (num(p.lastest_volume) ?? 0) >= MIN_SOLD;
const sizesIn = (t) => new Set([...String(t).replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s?kg\b/gi)].map((m) => +m[1]));

// '[{"Color":"WHITE"},{"Ships From":"CN"}]' as { Color: 'WHITE', 'Ships From': 'CN' }
function options(sku) {
  let given = {};
  try { given = Object.assign({}, ...list(JSON.parse(sku.sku_properties || '[]'))); } catch { /* not JSON after all */ }
  return Object.keys(given).length ? given : Object.fromEntries([['Color', sku.color], ['Size', sku.size]].filter(([, v]) => v));
}

// Titles there are a pile of search words, so a known brand gets a plain name: "JAYO Silk PLA".
const plainName = (r) => (r.b ? [r.b, ...r.f.filter((f) => f !== 'PLA+'), r.f.includes('PLA+') ? 'PLA+' : r.m].join(' ') : r.t);

// Every option of a listing in the same shape as a shop product, then as rows: p is what you pay with postage.
export function listingRows(item, skus) {
  const title = aliTitle(item.en_title || item.title);
  const sizes = sizesIn(title);
  const all = skus.filter((s) => s.currency === 'AUD' && num(s.sale_price_with_tax) > 0).map((s) => ({ s, o: options(s) }));
  const names = [...new Set(all.flatMap((x) => Object.keys(x.o)))].filter((n) => !/ships?\s*from/i.test(n) && (/colou?r/i.test(n) || new Set(all.map((x) => x.o[n])).size > 1));
  const about = new Map();
  const variants = all.flatMap(({ s, o }) => {
    const picked = names.map((n) => String(o[n] ?? '').replace(/\b(PLA|PETG|[Ss]ilk|[Mm]atte)-(?=[A-Z][a-z])/g, '$1 '));
    if (sizes.size > 1 && !sizesIn(picked.join(' ')).size) return []; // several sizes in the name and no telling which one this is
    const url = `https://www.aliexpress.com/item/${item.product_id}.html?sku_id=${s.sku_id}`;
    about.set(url, { sh: /free/i.test(s.shipping_fees) ? 0 : num(s.shipping_fees), w: s.ship_from_country === 'AU' ? 'AU' : 'CN' });
    return [{ id: s.sku_id, title: picked.join(' / '), ...Object.fromEntries(picked.map((v, i) => ['option' + (i + 1), v])), price: num(s.sale_price_with_tax), available: true, grams: 0, url }];
  });
  return normaliseProduct({ key: 'ali', base: 'https://www.aliexpress.com', allFilament: true }, {
    title, vendor: item.brand || '', product_type: 'Filament', tags: [], options: names.map((name) => ({ name })), image: item.image_link || '', variants,
  }).filter((r) => r.kg && !r.e && r.kg <= 20 && (r.m === 'PLA' || r.m === 'PETG') && about.get(r.u).sh != null)
    .map((r) => { const { sh, w } = about.get(r.u); return { ...r, t: plainName(r), sh, w, ip: r.p, p: round2(r.p + sh), pk: round2((r.p + sh) / r.kg), cp: null }; })
    .filter((r) => r.pk <= MOST);
}

export async function collect(api, log = console.log, pause = 250) {
  const found = new Map();
  let skipped = 0;
  for (const keywords of QUERIES) {
    for (let page = 1; page <= PAGES; page++) {
      const r = await api.ask('aliexpress.affiliate.product.query', { keywords, page_no: String(page), page_size: '50', sort: 'LAST_VOLUME_DESC' });
      const batch = list(r?.products);
      for (const p of batch) {
        if (!titleLooksFilament(aliTitle(p.product_title))) continue;
        if (wellRated(p)) found.set(String(p.product_id), p); else skipped++;
      }
      await wait(pause);
      if (batch.length < 50) break;
    }
  }
  log(`${found.size} filament listings, ${skipped} skipped for their rating or for hardly selling`);
  const rows = [];
  let opened = 0;
  for (const id of [...found.keys()].slice(0, MAX_LISTINGS)) {
    const r = await api.ask('aliexpress.affiliate.product.sku.detail.get', { product_id: id, need_deliver_info: 'Yes' });
    await wait(pause);
    if (!r?.ae_item_info) continue;
    opened++;
    rows.push(...listingRows({ ...r.ae_item_info, product_id: id }, list(r.ae_item_sku_info)));
  }
  const cards = ['AU', 'CN'].flatMap((w) => toCards(rows.filter((r) => r.w === w)).map((g) => ({ ...g, w }))).sort((a, b) => a.pk - b.pk).slice(0, KEEP);
  log(`${opened} listings opened, ${rows.length} PLA/PETG options for $${MOST} per kg or less, ${cards.length} cards kept, ${api.calls} AliExpress calls used`);
  return cards;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ALIEXPRESS_APP_KEY: key, ALIEXPRESS_APP_SECRET: secret } = process.env;
  if (process.argv.includes('--test-upload')) {
    console.log('worker says: ' + (await ask('/aliexpress.json', { test: true })));
  } else if (!key || !secret) {
    console.log('::notice::AliExpress is not switched on yet: add ALIEXPRESS_APP_KEY and ALIEXPRESS_APP_SECRET under Settings > Secrets and variables > Actions.');
  } else {
    const cards = await collect(client({ key, secret }));
    if (!cards.length) throw new Error('AliExpress returned no usable PLA or PETG listings');
    const body = { schema: 2, checkedAt: new Date().toISOString(), groups: cards };
    if (process.argv.includes('--out')) await writeFile(process.argv[process.argv.indexOf('--out') + 1], JSON.stringify(body));
    else console.log('worker says: ' + (await ask('/aliexpress.json', body)));
  }
}
