// Scans every store in stores.json and writes prices.json for the app.
// Usage: node scan.mjs [--dir out] [--only key,key] [--force] [--no-postage]      --only leaves the other stores as they were
// The folder holds prices.json (for the app), history/ (what everything used to cost), postage.json (what stores charge
// to post to 2527) and state.json (what the scanner remembers between runs, and what comes off for more rolls).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { ROLLS, getJson, packsFor } from './lib.mjs';
import { groupRows } from './group.mjs';
import { SlowDown } from './assistant.mjs';
import { readDeals } from './deals.mjs';
import { keepHistory } from './history.mjs';
import { manualEbay } from './market.mjs';
import { addDeals, refreshDeals } from './bulk.mjs';
import { addPostage, canAsk, dueStores, inItsMoney, paidNotFull, refreshStore } from './postage.mjs';
import { selfCheck } from './verify.mjs';
import { scanShopify } from './stores/shopify.mjs';
import { scanBambu } from './stores/bambu.mjs';
import { scanCreality } from './stores/creality.mjs';
import { scanNeto } from './stores/neto.mjs';
import { scanJbHifi } from './stores/jbhifi.mjs';
import { scanFilamentAustralia } from './stores/filamentaustralia.mjs';
import { scanUcp } from './stores/ucp.mjs';
import { scanWoo } from './stores/woo.mjs';
import { scanSchema } from './stores/schema.mjs';

const ADAPTERS = { shopify: scanShopify, ucp: scanUcp, bambu: scanBambu, creality: scanCreality, neto: scanNeto, jbhifi: scanJbHifi, filamentaustralia: scanFilamentAustralia, woo: scanWoo, schema: scanSchema };
const OWN_PAGES = new Set(['bambu', 'creality']); // these are read from the product pages themselves
const KEEP_DAYS = 7; // how long a store's old prices stay up when it can't be read
const AT_ONCE = 7;
const OVERSEAS_MOST = 40; // dollars per kg, posted. Filament from overseas that can't be had for this isn't worth showing

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const dir = opt('--dir', 'out');
const only = opt('--only', '').split(',').filter(Boolean);
const force = args.includes('--force');

const readOr = async (name, fallback) => { try { return JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch { return fallback; } };
await mkdir(dir, { recursive: true });
const old = await readOr('prices.json', {});
const prev = old.schema === 2 ? { stores: old.stores || [], groups: old.groups || [] } : { stores: [], groups: [] };
const skipped = (s) => only.length && !only.includes(s.key);
const stores = JSON.parse(await readFile(new URL('./stores.json', import.meta.url), 'utf8')).filter((s) => !skipped(s) || prev.stores.some((p) => p.key === s.key));
const state = await readOr('state.json', {});
const postage = await readOr('postage.json', {});
const now = new Date().toISOString();

const rates = {};
const rate = (cur) => (cur === 'AUD' ? 1 : (rates[cur] ??= getJson('https://open.er-api.com/v6/latest/' + cur).then((j) => { if (!j.rates?.AUD) throw new Error('no exchange rate for ' + cur); return j.rates.AUD; })));

async function scanStore(store) {
  const log = (m) => lines.push('  ' + m);
  const lines = [];
  const info = { key: store.key, name: store.name, base: store.base, kind: store.kind, place: store.place, currency: store.currency };
  const was = prev.stores.find((s) => s.key === store.key);
  const oldGroups = prev.groups.filter((g) => g.s === store.key);
  const age = was?.scannedAt ? (Date.now() - Date.parse(was.scannedAt)) / 36e5 : Infinity;
  const started = Date.now();
  if (skipped(store)) return { meta: { ...was, ...info }, groups: oldGroups, lines: ['  left as it was'] };
  try {
    if (!force && store.everyHours && was?.ok && age < store.everyHours) {
      lines.push(`  read ${age.toFixed(1)} h ago, next read after ${store.everyHours} h`);
      return { meta: { ...was, ...info }, groups: oldGroups, lines };
    }
    const { rows, fx } = await ADAPTERS[store.type || 'shopify'](store, { rate, state, log });
    const groups = groupRows(rows, { [store.key]: store.base });
    const live = groups.length;
    if (store.least) for (const g of groups) if (new RegExp(store.least.on).test(g.c[0][1])) g.l = store.least.n; // sells no fewer of them
    if (!rows.length) throw new Error('no filament found, the store may have changed its site');
    // A price list that suddenly loses half its stock is more likely broken than sold out. Believe it after three days.
    const before = oldGroups.length;
    if (before >= 12 && live < before * 0.5 && age < 72) throw new Error(`only ${live} products in stock, down from ${before}`);
    if (!OWN_PAGES.has(store.type) && live) {
      const c = await selfCheck(store, groups, { fx });
      for (const x of c.seen) log(`page check: ${x.verdict}, read ${x.price}, page says ${x.saw.join(' or ') || 'nothing'} | ${x.about}`);
      if (c.ok === false) throw new Error(`its product pages don't agree with its price list (${c.seen.map((x) => `${x.price} against ${x.saw[0] ?? x.verdict}`).join(', ')})`);
    }
    const meta = { ...info, scannedAt: new Date().toISOString(), ok: true, count: live };
    if (fx && fx !== 1) meta.fx = Math.round(fx * 1e6) / 1e6;
    lines.push(`  OK ${rows.length} listings read, ${live} products in stock (${((Date.now() - started) / 1000).toFixed(0)} s)`);
    return { meta, groups, lines };
  } catch (err) {
    const keep = age < KEEP_DAYS * 24 ? oldGroups : [];
    lines.push(`  FAILED: ${err.message}. Keeping ${keep.length} older cards.`);
    return { meta: { ...info, scannedAt: was?.scannedAt || null, ok: false, count: keep.length, error: err.message, fx: was?.fx }, groups: keep, lines };
  }
}

const results = new Array(stores.length);
let next = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < stores.length) {
    const i = next++;
    results[i] = await scanStore(stores[i]);
    console.log([stores[i].name, ...results[i].lines].join('\n'));
  }
}));

if (!results.some((r) => r.groups.length)) { console.error('Nothing scanned, leaving the old file alone'); process.exit(1); }

// What comes off for more rolls is asked every day. Postage changes rarely, so each scan only asks a few stores a few
// questions. If either fails, prices still go out.
const of = (s) => results.find((r) => r.meta.key === s.key);
const cardsOf = (s) => inItsMoney(of(s).groups, of(s).meta.fx);
state.deals ??= {};
const asking = !args.includes('--no-postage');
if (asking) await refreshDeals(stores.filter((x) => of(x).meta.ok), cardsOf, state.deals);
for (const s of stores.filter(canAsk)) {
  for (const g of of(s).groups) addDeals(state.deals[s.key], g, of(s).meta.fx);
  if (state.deals[s.key]?.at) paidNotFull(postage[s.key], cardsOf(s));
}
if (asking) {
  for (const s of dueStores(stores.filter((x) => of(x).meta.ok), cardsOf, postage)) {
    try { await refreshStore(s, cardsOf(s), postage); } catch (e) { console.log(`${s.key} postage: stopped, ${e.message}`); if (e instanceof SlowDown) break; }
  }
}
await keepHistory(dir, results);
const posted = (g, i) => { const k = packsFor(g.kg, ROLLS[i]); return (k * g.p * (1 - (g.q?.[i] || 0)) + g.po[i]) / (k * g.kg); };
for (const s of stores) {
  const r = of(s);
  for (const g of r.groups) addPostage(s, postage[s.key]?.points, g, r.meta.fx);
  if (s.kind !== 'overseas') continue;
  const all = r.groups.length;
  r.groups = r.groups.filter((g) => ROLLS.some((_, i) => g.po?.[i] != null && posted(g, i) <= OVERSEAS_MOST));
  if (r.meta.ok) r.meta.count = r.groups.length;
  console.log(`${s.name}: ${r.groups.length} of ${all} products come to $${OVERSEAS_MOST} per kg or less, posted`);
}
const groups = results.flatMap((r) => r.groups).sort((a, b) => a.pk - b.pk);

let ebay = null;
const marketPath = new URL('./market.json', import.meta.url);
if (existsSync(marketPath)) { try { ebay = manualEbay(JSON.parse(await readFile(marketPath, 'utf8'))); console.log(`eBay rows checked by hand: ${ebay.groups.length} kept, skipped ${JSON.stringify(ebay.rejected)}`); } catch (e) { console.error('market.json ignored: ' + e.message); } }

const deals = await readDeals(old.deals);

const meta = results.map((r, i) => ({ ...r.meta, post: stores[i].post ? 'page' : postage[r.meta.key]?.at, deals: r.groups.some((g) => g.q) ? state.deals[r.meta.key]?.at : undefined })); // post is where the postage comes from: its delivery page, or its checkout on this date
await writeFile(`${dir}/prices.json`, JSON.stringify({ schema: 2, generatedAt: now, stores: meta, groups, deals, ebayManual: ebay?.groups.length ? { checkedAt: ebay.checkedAt, groups: ebay.groups } : undefined }));
await writeFile(`${dir}/state.json`, JSON.stringify(state));
await writeFile(`${dir}/postage.json`, JSON.stringify(postage));
const bad = meta.filter((m) => !m.ok);
console.log(`\nWrote ${dir}/prices.json: ${groups.length} products in stock from ${meta.length - bad.length}/${meta.length} stores${bad.length ? '. Not read: ' + bad.map((m) => `${m.name} (${m.error})`).join('; ') : ''}`);
