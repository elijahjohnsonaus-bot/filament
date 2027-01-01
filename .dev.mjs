import { readFile } from 'node:fs/promises';
import { getText, wait } from './lib.mjs';
import { askStore, callStore } from './postage.mjs';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
// Siddament through the catalogue tool
let cursor; let total = 0; let first = true; const seen = new Set(); const t0 = Date.now();
for (let page = 1; page <= 40; page++) {
  let j; try { j = await callStore('https://siddament.com.au', 'search_catalog', { catalog: { filters: { available: true }, context: { address_country: 'AU', address_region: 'NSW', postal_code: '2527', currency: 'AUD' }, pagination: { limit: 250, ...(cursor ? { cursor } : {}) } } }); } catch (e) { console.log('S page', page, e.message); break; }
  const ps = j?.products || []; total += ps.length; ps.forEach((p) => seen.add(p.id));
  if (first) { first = false; console.log('S keys', Object.keys(j), 'paging', JSON.stringify(j.pagination)); const p = ps[0]; console.log('S one', JSON.stringify({ ...p, description: String(p?.description?.html || '').slice(0, 300) }).slice(0, 3500)); }
  console.log('S page', page, ps.length, 'variants', ps.reduce((n, p) => n + p.variants.length, 0), JSON.stringify(j.pagination || {}).slice(0, 160));
  cursor = j.pagination?.cursor; if (!cursor || j.pagination?.has_next_page === false || !ps.length) break;
  await wait(1200);
}
console.log('S total', total, 'unique', seen.size, 'seconds', (Date.now() - t0) / 1000);
// JB Hi-Fi postage
const jb = d.stores.find((s) => s.key === 'jbhifi');
const cards = d.groups.filter((g) => g.s === 'jbhifi');
console.log('J link', cards[0].c[0][1]);
try { const j = await callStore(jb.base, 'search_catalog', { catalog: { query: 'Bambu Lab PLA Basic filament 1kg', context: { address_country: 'AU', currency: 'AUD' }, pagination: { limit: 3 } } }); for (const p of j.products || []) console.log('J', p.title, '|', p.variants[0].id, p.variants[0].price.amount, JSON.stringify(p.variants[0].availability));
  const pick = (j.products || []).filter((p) => /filament/i.test(p.title))[0];
  if (pick) { const points = await askStore(jb, [{ kg: 1, p: pick.variants[0].price.amount / 100, t: pick.title, c: [['', '?variant=' + pick.variants[0].id.match(/(\d+)(?:\?|$)/)[1]]] }], (m) => console.log('J', m)); console.log('J points', JSON.stringify(points)); } } catch (e) { console.log('J', e.message); }
// The two that are not on Shopify
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
for (const u of ['https://www.3dprintergear.com.au/bambu-lab-pla-basic-bronze-spool', 'https://www.filamentaustralia.com.au/', 'https://www.filamentaustralia.com.au/abs-cf/black/']) { try { const h = await getText(u, { tries: 1 }); console.log('G', u, '\nG   ' + [...new Set(text(h).split('\n').filter((l) => /ship|freight|deliver|post(?:age|al)|\$\d/i.test(l)).map((l) => l.trim().slice(0, 240)))].slice(0, 25).join('\nG   ')); const l = [...new Set([...h.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((x) => /ship|deliver|faq|help|post/i.test(x)))].slice(0, 8); console.log('G links', l.join(' ')); } catch (e) { console.log('G', u, e.message); } }
