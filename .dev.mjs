import { callStore } from './assistant.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const base = 'https://siddament.com.au';
async function walk(label, catalog, max = 30) {
  let cursor; const ids = new Set(); let n = 0;
  for (let page = 1; page <= max; page++) {
    let j; try { j = await callStore(base, 'search_catalog', { catalog: { ...catalog, context: { address_country: 'AU', address_region: 'NSW', currency: 'AUD' }, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } }); } catch (e) { console.log('PG', label, page, 'ERR', e.message); break; }
    n += j.products?.length || 0; for (const p of j.products || []) ids.add(p.id);
    console.log('PG', label, page, j.products?.length, JSON.stringify(j.pagination), JSON.stringify(j.messages || j.warnings || '').slice(0, 200));
    await wait(1500);
    cursor = j.pagination?.cursor; if (!cursor || j.pagination?.has_next_page === false || !j.products?.length) break;
  }
  console.log('PT', label, n, 'products', ids.size, 'different'); return ids;
}
const a = await walk('available', { filters: { available: true } });
const b = await walk('available again', { filters: { available: true } });
const c = await walk('everything', { filters: {} });
const d = await walk('everything, no filters key', {});
const e = await walk('vendor Siddament', { query: 'vendor:Siddament', filters: { available: true } });
const f = await walk('filament', { query: 'filament', filters: { available: true } });
console.log('PO', [...a].filter((x) => b.has(x)).length, 'in both of the first two;', [...c].filter((x) => !a.has(x)).length, 'only when everything is asked;', [...e].filter((x) => !a.has(x)).length, 'only by vendor;', [...f].filter((x) => !a.has(x)).length, 'only by the word filament');
