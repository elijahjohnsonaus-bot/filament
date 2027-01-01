import { execFileSync as run } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { callStore } from './assistant.mjs';
import { asFeed } from './stores/ucp.mjs';
import { normaliseProduct } from './lib.mjs';
const store = JSON.parse(readFileSync('stores.json', 'utf8')).find((s) => s.key === 'siddament');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// what does each question add that the others don't?
const seen = new Set();
for (const query of [...store.makers.map((m) => 'vendor:' + m), 'filament', 'PLA', 'PETG', '', 'ABS', 'ASA', 'TPU', 'PCTG', 'nylon']) {
  let cursor, n = 0, fresh = 0, fil = 0;
  for (let page = 1; page <= 30; page++) {
    const j = await callStore(store.base, 'search_catalog', { catalog: { ...(query ? { query } : {}), filters: { available: true }, context: { address_country: 'AU', address_region: 'NSW', currency: 'AUD' }, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } });
    for (const p of j.products || []) { n++; if (!seen.has(p.id)) { seen.add(p.id); fresh++; const r = normaliseProduct(store, asFeed(p)); if (r.length) fil++; if (r.length && /^(PETG|ABS|ASA|TPU|PCTG|nylon|)$/.test(query)) console.log('NW', query || 'bare', '|', p.title); } }
    await wait(1500); cursor = j.pagination?.cursor; if (!cursor || j.pagination?.has_next_page === false || !j.products?.length) break;
  }
  console.log('QS', query || 'bare', n, 'products,', fresh, 'new,', fil, 'of them filament');
}
try { console.log(run('node', ['scan.mjs', '--dir', 'out', '--only', 'siddament,creativemonkey', '--no-postage'], { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.log(e.stdout, e.stderr); }
const j = JSON.parse(readFileSync('out/prices.json', 'utf8'));
for (const g of j.groups) if (/by the Box/i.test(g.t)) console.log('BX', JSON.stringify(g));
console.log('SN', j.groups.filter((g) => g.s === 'siddament').length);
run('git', ['config', 'user.name', 'scratch']); run('git', ['config', 'user.email', 'scratch@users.noreply.github.com']);
const blob = run('git', ['hash-object', '-w', 'out/prices.json'], { encoding: 'utf8' }).trim();
const tree = run('git', ['mktree'], { input: `100644 blob ${blob}\tprices.json\n`, encoding: 'utf8' }).trim();
const sha = run('git', ['commit-tree', tree, '-m', 'Scratch result'], { encoding: 'utf8' }).trim();
run('git', ['push', '-qf', 'origin', `${sha}:refs/heads/data-next`]);
