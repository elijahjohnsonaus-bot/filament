// Opens real product pages and compares the price a shopper sees with the price FilaOz recorded.
// Usage: node verify.mjs [--dir out] [--each 2] [--only key,key]
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { BlockedError, getText, round2, wait } from './lib.mjs';
import { jsonLd } from './stores/next.mjs';

const num = (v) => (v == null || v === '' ? null : Number(String(v && typeof v === 'object' ? v.amount : v).replace(/,/g, '')));
const idIn = (u) => String(u || '').match(/(?:variant=|[?&]id=|ProductVariant\/)(\d+)/)?.[1] || null;

// Every price the page states, as [{ id, price, currency, stock }]. An id is there when the page says which option it means.
export function pagePrices(html) {
  const out = [];
  // Shopify pages list every option with its price for the visitor's country.
  for (const m of html.matchAll(/"price":\{"amount":([\d.]+),"currencyCode":"([A-Z]{3})"\},"product":\{.*?\},"id":"(\d+)"/g)) out.push({ id: m[3], price: +m[1], currency: m[2] });
  const walk = (o, parent) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, parent)); return; }
    if (/Offer$/.test(String(o['@type'])) || ('price' in o && 'priceCurrency' in o)) {
      const price = num(o.price ?? o.lowPrice ?? o.priceSpecification?.price ?? o.priceSpecification?.[0]?.price);
      const stock = typeof o.availability === 'string' ? !/OutOfStock|SoldOut|Discontinued/i.test(o.availability) : undefined;
      if (price != null && isFinite(price)) out.push({ id: idIn(o.url) || idIn(o['@id']) || idIn(parent?.url) || idIn(parent?.['@id']), price, currency: o.priceCurrency || o.priceSpecification?.priceCurrency || '', stock });
    }
    for (const [k, v] of Object.entries(o)) if (k !== 'review' && typeof v === 'object') walk(v, o);
  };
  for (const block of jsonLd(html)) walk(block, null);
  for (const m of html.matchAll(/<(?!meta)[^>]+itemprop=["']price["'][^>]*?(?:content=["']([\d.,]+)["'][^>]*>|>\s*(?:A?\$)?\s*([\d.,]+))/gi)) { const price = num(m[1] ?? m[2]); if (price) out.push({ id: null, price, currency: '' }); }
  const meta = (p) => html.match(new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${p}["'][^>]*content=["']([^"']+)`, 'i'))?.[1] || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${p}["']`, 'i'))?.[1];
  const og = num(meta('(?:og|product):price:amount') ?? meta('price'));
  if (og != null && isFinite(og)) out.push({ id: null, price: og, currency: meta('(?:og|product):price:currency') || meta('priceCurrency') || '' });
  return out;
}

export function judge(found, { id, price, currency }) {
  const wrong = found.find((f) => f.currency && f.currency !== currency);
  const mine = found.filter((f) => f.id && f.id === id);
  const pool = mine.length ? mine : found.filter((f) => !f.id);
  const near = (a, b) => Math.abs(a - b) < 0.02;
  if (!pool.length) return { verdict: found.some((f) => near(f.price, price)) ? 'match' : 'no price on page', saw: found.slice(0, 4).map((f) => f.price) };
  if (pool.some((f) => near(f.price, price))) {
    const soldOut = mine.some((f) => f.stock === false) && !mine.some((f) => f.stock === true);
    return { verdict: wrong && !mine.length ? 'currency' : soldOut ? 'sold out on the page' : 'match', saw: pool.map((f) => f.price).slice(0, 4) };
  }
  return { verdict: wrong ? 'currency' : 'different', saw: pool.slice(0, 4).map((f) => `${f.price} ${f.currency}`) };
}

const oneBuy = (g) => !/rolls$/.test(g.n || ''); // "Buy 10+ rolls" cards add up several, so their total is on no page
const sample = (list, n) => { const pool = [...list]; const out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); return out; };

const plainText = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

// Look at one product the way a shopper in Australia would.
export async function checkOne(s, g, { get = getText, fx = s.fx } = {}) {
  const c = g.c[Math.floor(Math.random() * g.c.length)];
  const url = c[1].startsWith('http') ? c[1] : s.base + c[1];
  const page = new URL(url);
  if (!s.type || s.type === 'ucp') page.searchParams.set('country', 'AU');
  const price = fx && fx !== 1 ? round2(g.p / fx) : g.p;
  const about = `${g.t} ${c[0]} ${g.kg} kg | ${url}`;
  let html;
  try { html = await get(page.href, { headers: { cookie: 'localization=AU; cart_currency=AUD' }, tries: 2 }); } catch (e) { return { verdict: e instanceof BlockedError ? 'robot check' : e.message, about, price, saw: [] }; }
  const j = judge(pagePrices(html), { id: idIn(url), price, currency: s.currency });
  const text = plainText(html);
  if (j.verdict === 'no price on page' && text.includes(price.toFixed(2))) j.verdict = 'match';
  return { ...j, about, price, text };
}

// Run by every scan: open a product page or two at the store. If none of them agree with what was just
// read, the numbers are not what an Australian shopper pays, so they must not reach the app.
export async function selfCheck(s, groups, opt = {}) {
  const seen = [];
  for (const g of sample(groups.filter(oneBuy), 3)) {
    const r = await checkOne(s, g, opt);
    seen.push(r);
    if (r.verdict === 'match' || r.verdict === 'sold out on the page') return { ok: true, seen }; // the price agrees, it just sold since
    if (r.verdict === 'robot check' || r.verdict === 'no price on page') return { ok: null, seen };
    await wait(opt.pause ?? 1500);
  }
  return { ok: seen.length ? false : null, seen };
}

// The long version, run by hand or once a week: several products at every store. `rules` is the postage some stores
// publish (`post` in stores.json), which is looked up again here: on `page` if it has one, else on its product pages.
export async function verify(data, { each = 2, only = [], log = () => {}, get = getText, rules = {} } = {}) {
  const report = [];
  await Promise.all(data.stores.filter((s) => s.ok && s.count && (!only.length || only.includes(s.key))).map(async (s) => {
    const r = { key: s.key, name: s.name, checked: 0, matched: 0, notes: [], gst: new Set() };
    const rule = rules[s.key];
    if (rule?.says) r.post = false;
    if (rule?.page) try { r.post = plainText(await get(s.base + rule.page)).includes(rule.says); } catch (e) { log(`${s.key} | delivery page: ${e.message}`); }
    for (const g of sample(data.groups.filter((x) => x.s === s.key && oneBuy(x)), each)) {
      await wait(s.key === 'bambu-au' ? 5000 : 1500);
      const one = await checkOne(s, g, { get });
      r.checked++;
      if (one.verdict === 'match') r.matched++; else r.notes.push(`${one.verdict}: FilaOz has ${one.price}, page says ${one.saw.join(' or ') || 'nothing'} | ${one.about}`);
      log(`${s.key} | ${one.verdict} | ${one.price} vs ${one.saw.join('/')} | ${one.about}`);
      for (const m of (one.text || '').matchAll(/.{0,25}\b(?:ex|exc|excl|excluding|inc|incl|including|inclusive of|exclusive of|plus|\+)\.?\s*(?:of\s+)?GST\b.{0,15}/gi)) r.gst.add(m[0].replace(/\s+/g, ' ').trim());
      if (rule?.says && !rule.page && one.text?.includes(rule.says)) r.post = true;
      if (one.verdict === 'robot check') break;
    }
    if (r.post != null) log(`${s.key} | postage rule ${r.post ? 'still there' : 'NOT FOUND'}: ${rule.says}`);
    report.push(r);
  }));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const data = JSON.parse(await readFile(`${opt('--dir', 'out')}/prices.json`, 'utf8'));
  const rules = Object.fromEntries(JSON.parse(await readFile(new URL('./stores.json', import.meta.url), 'utf8')).filter((s) => s.post).map((s) => [s.key, s.post]));
  const report = await verify(data, { each: +opt('--each', 2), only: opt('--only', '').split(',').filter(Boolean), rules, log: (m) => console.log('  ' + m) });
  const lines = report.sort((a, b) => a.matched / (a.checked || 1) - b.matched / (b.checked || 1)).map((r) => `${r.matched}/${r.checked} ${r.name}${r.gst.size ? ' | GST wording: ' + [...r.gst].slice(0, 2).join(' ; ') : ''}${r.notes.length ? '\n     ' + r.notes.join('\n     ') : ''}`);
  console.log('\n' + lines.join('\n'));
  // A page with no readable price proves nothing either way. Wrong prices on most of a store's pages do.
  const wrong = report.filter((r) => r.notes.filter((n) => /^(?:different|currency|HTTP 404|sold out)/.test(n)).length > r.matched);
  if (wrong.length) { console.log(`::error::Prices look wrong at ${wrong.map((r) => r.name).join(', ')}`); process.exitCode = 1; }
  const moved = report.filter((r) => r.post === false);
  if (moved.length) { console.log(`::error::The postage in stores.json may be out of date for ${moved.map((r) => r.name).join(', ')}: its pages don't say that any more`); process.exitCode = 1; }
}
