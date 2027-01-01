import { readFile } from 'node:fs/promises';
import { getText, wait } from './lib.mjs';
import { callStore } from './postage.mjs';
const stores = JSON.parse(await readFile('./stores.json', 'utf8'));
// 1. which robots files say no to the addresses the scanner reads?
const rules = (txt) => { const groups = []; let cur = null; let last = ''; for (const raw of txt.split('\n')) { const l = raw.replace(/#.*/, '').trim(); const m = l.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue; const k = m[1].toLowerCase(); if (k === 'user-agent') { if (last !== 'user-agent') { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(m[2].toLowerCase()); } else if (cur && (k === 'allow' || k === 'disallow') && m[2]) cur.rules.push([k, m[2]]); last = k; } return groups.filter((g) => g.agents.includes('*')).flatMap((g) => g.rules); };
const toRe = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\$$/, '$').replace(/\*/g, '.*'));
const allowed = (rs, path) => { let best = ['allow', '']; for (const r of rs) if (toRe(r[1]).test(path) && (r[1].length > best[1].length || (r[1].length === best[1].length && r[0] === 'allow'))) best = r; return best; };
const reads = { bambu: ['/sitemap.xml', '/products/pla-basic-filament'], creality: ['/au/sitemap_products.xml', '/au/products/hyper-pla'], neto: ['/filament/shop-by-category/pla/'], jbhifi: ['/sitemap.xml', '/products/x.js'], filamentaustralia: ['/api/catalog'] };
for (const s of stores) {
  try {
    const rs = rules(await getText(new URL(s.base).origin + '/robots.txt', { tries: 1 }));
    const paths = s.type ? reads[s.type] : [...(s.collections?.length ? s.collections.map((c) => `/collections/${c}/products.json?limit=250&page=1&country=AU`) : ['/products.json?limit=250&page=1&country=AU']), '/products/some-filament?variant=1&country=AU', '/api/ucp/mcp'];
    console.log('ROB', s.key, paths.map((p) => { const a = allowed(rs, p); return `${a[0] === 'allow' ? 'ok' : 'NO'} ${p.split('?')[0]}${a[1] ? ` (${a[0]}: ${a[1]})` : ''}`; }).join(' | '));
  } catch (e) { console.log('ROB', s.key, e.message); }
}
// 2. do these offer the assistant endpoint?
for (const b of ['https://www.jbhifi.com.au', 'https://store.creality.com', 'https://au.store.bambulab.com']) for (const p of ['/agents.md', '/.well-known/ucp']) { await wait(400); try { console.log('AG', b + p, (await getText(b + p, { tries: 1 })).slice(0, 160).replace(/\s+/g, ' ')); } catch (e) { console.log('AG', b + p, e.message); } }
// 3. what does the catalogue tool look like at Siddament?
const r = await fetch('https://siddament.com.au/api/ucp/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }) });
const t = (await r.json()).result.tools.find((x) => x.name === 'search_catalog');
console.log('CAT', JSON.stringify(t).slice(0, 7000));
