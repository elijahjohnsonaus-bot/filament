// Scans every store in stores.json and writes data.json.
// Usage: node scan.mjs [--fixtures fixtures] [--out data.json]
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fetchEbay, normaliseEbay } from './ebay.mjs';
import { fetchShopify, normaliseProduct, checkShopCurrency } from './lib.mjs';
import { buildMarket } from './market.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const fixturesDir = opt('--fixtures', null);
const outPath = opt('--out', 'data.json');

const stores = JSON.parse(await readFile('stores.json', 'utf8'));
const previous = existsSync(outPath) ? JSON.parse(await readFile(outPath, 'utf8')) : { stores: [], items: [] };

async function rateToAud(currency) {
  if (currency === 'AUD') return 1;
  const res = await fetch('https://open.er-api.com/v6/latest/' + currency);
  const j = await res.json();
  if (!j.rates?.AUD) throw new Error('no FX rate for ' + currency);
  return j.rates.AUD;
}

const now = new Date().toISOString();
const meta = [];
let items = [];

for (const store of stores) {
  if (store.type === 'ebay' && !fixturesDir && !(process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET)) {
    console.log('Skipping eBay AU: no EBAY_CLIENT_ID / EBAY_CLIENT_SECRET set');
    continue;
  }
  const info = { key: store.key, name: store.name, base: store.base, currency: store.currency, country: store.country, ship: store.ship };
  try {
    console.log(`Scanning ${store.name}`);
    let products;
    if (store.type === 'ebay') {
      const raw = fixturesDir
        ? JSON.parse(await readFile(`${fixturesDir}/${store.key}.json`, 'utf8')).itemSummaries
        : await fetchEbay(store, { id: process.env.EBAY_CLIENT_ID, secret: process.env.EBAY_CLIENT_SECRET });
      const list = raw.map((it) => normaliseEbay(store, it)).filter(Boolean);
      if (list.length === 0) throw new Error('no filament listings found from eBay');
      items.push(...list);
      meta.push({ ...info, scannedAt: now, ok: true, count: list.length });
      console.log(`  ${list.length} filament listings`);
      continue;
    }
    if (fixturesDir) products = JSON.parse(await readFile(`${fixturesDir}/${store.key}.json`, 'utf8')).products;
    else {
      const cur = await checkShopCurrency(store);
      console.log(`  currency ${cur}`);
      products = await fetchShopify(store);
    }
    const fx = await rateToAud(store.currency);
    let list = products.flatMap((p) => normaliseProduct(store, p));
    if (fx !== 1) {
      list = list.map((x) => ({
        ...x,
        p: Math.round(x.p * fx * 100) / 100,
        cp: x.cp ? Math.round(x.cp * fx * 100) / 100 : null,
        pk: x.pk ? Math.round(x.pk * fx * 100) / 100 : null,
      }));
    }
    if (list.length === 0) throw new Error('no filament listings found, feed may have changed');
    items.push(...list);
    meta.push({ ...info, scannedAt: now, ok: true, count: list.length, fx: fx === 1 ? undefined : fx });
    console.log(`  ${list.length} filament listings`);
  } catch (err) {
    console.error(`  FAILED: ${err.message}`);
    const old = previous.items.filter((x) => x.s === store.key);
    const oldMeta = previous.stores.find((s) => s.key === store.key);
    items.push(...old);
    meta.push({ ...info, scannedAt: oldMeta?.scannedAt || null, ok: false, count: old.length, error: err.message });
  }
}

// Listings from the outside agent (Claude Duet), checked row by row.
if (existsSync(opt('--market', 'market.json'))) {
  try {
    const m = buildMarket(JSON.parse(await readFile(opt('--market', 'market.json'), 'utf8')));
    items.push(...m.items);
    meta.push(...m.meta);
    console.log(`market.json: kept ${m.items.length}, rejected ${JSON.stringify(m.rejected)}`);
  } catch (err) {
    console.error('market.json ignored: ' + err.message);
  }
}

if (items.length === 0) {
  console.error('Nothing scanned, leaving data.json as it was');
  process.exit(1);
}

items.sort((a, b) => (a.pk ?? 1e9) - (b.pk ?? 1e9));
const data = { schema: 1, generatedAt: now, stores: meta, items };
await writeFile(outPath, JSON.stringify(data));
console.log(`Wrote ${outPath}: ${items.length} listings from ${meta.filter((m) => m.ok).length}/${meta.length} stores`);
