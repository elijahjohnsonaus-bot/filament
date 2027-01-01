// Scans every store in stores.json and writes prices.json for the app.
// Usage: node scan.mjs [--dir out] [--only key,key] [--force]
// The folder holds prices.json (for the app) and state.json (what the scanner remembers between runs).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { getJson } from './lib.mjs';
import { groupRows } from './group.mjs';
import { manualEbay } from './market.mjs';
import { selfCheck } from './verify.mjs';
import { scanShopify } from './stores/shopify.mjs';
import { scanBambu } from './stores/bambu.mjs';
import { scanCreality } from './stores/creality.mjs';
import { scanNeto } from './stores/neto.mjs';
import { scanJbHifi } from './stores/jbhifi.mjs';
import { scanFilamentAustralia } from './stores/filamentaustralia.mjs';

const ADAPTERS = { shopify: scanShopify, bambu: scanBambu, creality: scanCreality, neto: scanNeto, jbhifi: scanJbHifi, filamentaustralia: scanFilamentAustralia };
const OWN_PAGES = new Set(['bambu', 'creality']); // these are read from the product pages themselves
const KEEP_DAYS = 7; // how long a store's old prices stay up when it can't be read
const AT_ONCE = 7;

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const dir = opt('--dir', 'out');
const only = opt('--only', '').split(',').filter(Boolean);
const force = args.includes('--force');

const stores = JSON.parse(await readFile(new URL('./stores.json', import.meta.url), 'utf8')).filter((s) => !only.length || only.includes(s.key));
const readOr = async (name, fallback) => { try { return JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch { return fallback; } };
await mkdir(dir, { recursive: true });
const old = await readOr('prices.json', {});
const prev = old.schema === 2 ? { stores: old.stores || [], groups: old.groups || [] } : { stores: [], groups: [] };
const state = await readOr('state.json', {});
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
  try {
    if (!force && store.everyHours && was?.ok && age < store.everyHours) {
      lines.push(`  read ${age.toFixed(1)} h ago, next read after ${store.everyHours} h`);
      return { meta: { ...was, ...info }, groups: oldGroups, lines };
    }
    const { rows, fx } = await ADAPTERS[store.type || 'shopify'](store, { rate, state, log });
    const groups = groupRows(rows, { [store.key]: store.base });
    const live = groups.length;
    if (!rows.length) throw new Error('no filament found, the store may have changed its site');
    // A feed that suddenly loses most of its stock is more likely broken than sold out. Believe it after three days.
    const before = oldGroups.length;
    if (before >= 12 && live < before * 0.25 && age < 72) throw new Error(`only ${live} products in stock, down from ${before}`);
    if (!OWN_PAGES.has(store.type) && live) {
      const c = await selfCheck(store, groups, { fx });
      for (const x of c.seen) log(`page check: ${x.verdict}, read ${x.price}, page says ${x.saw.join(' or ') || 'nothing'} | ${x.about}`);
      if (c.ok === false) throw new Error(`its product pages don't agree with its price list (${c.seen.map((x) => `${x.price} against ${x.saw[0] ?? x.verdict}`).join(', ')})`);
    }
    const meta = { ...info, scannedAt: new Date().toISOString(), ok: true, count: live };
    if (fx && fx !== 1) meta.fx = Math.round(fx * 1e4) / 1e4;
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

const groups = results.flatMap((r) => r.groups).sort((a, b) => a.pk - b.pk);
if (!groups.length) { console.error('Nothing scanned, leaving the old file alone'); process.exit(1); }

let ebay = null;
const marketPath = new URL('./market.json', import.meta.url);
if (existsSync(marketPath)) { try { ebay = manualEbay(JSON.parse(await readFile(marketPath, 'utf8'))); console.log(`eBay rows checked by hand: ${ebay.groups.length} kept, skipped ${JSON.stringify(ebay.rejected)}`); } catch (e) { console.error('market.json ignored: ' + e.message); } }

const meta = results.map((r) => r.meta);
await writeFile(`${dir}/prices.json`, JSON.stringify({ schema: 2, generatedAt: now, stores: meta, groups, ebayManual: ebay?.groups.length ? { checkedAt: ebay.checkedAt, groups: ebay.groups } : undefined }));
await writeFile(`${dir}/state.json`, JSON.stringify(state));
const bad = meta.filter((m) => !m.ok);
console.log(`\nWrote ${dir}/prices.json: ${groups.length} products in stock from ${meta.length - bad.length}/${meta.length} stores${bad.length ? '. Not read: ' + bad.map((m) => `${m.name} (${m.error})`).join('; ') : ''}`);
