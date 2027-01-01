import { readFile } from 'node:fs/promises';
import { getText, wait } from './lib.mjs';
import { groupRows } from './group.mjs';
import { callStore } from './assistant.mjs';
import { scanUcp } from './stores/ucp.mjs';
import { askStore } from './postage.mjs';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
const stores = JSON.parse(await readFile('./stores.json', 'utf8'));
const S = (k) => stores.find((s) => s.key === k);
// 1. Siddament from the catalogue against what the feed gave
try {
  const t0 = Date.now(); const s = S('siddament');
  const { rows } = await scanUcp(s, { log: (m) => console.log('S', m) });
  const now = groupRows(rows, { siddament: s.base }); const was = d.groups.filter((g) => g.s === 'siddament');
  const k = (g) => [g.t, g.o || '', g.m, g.kg, g.p, g.r || 0, g.cp || ''].join(' | ');
  const a = new Map(now.map((g) => [k(g), g])); const b = new Map(was.map((g) => [k(g), g]));
  console.log('S cards now', now.length, 'before', was.length, 'seconds', (Date.now() - t0) / 1000);
  for (const [x, g] of a) if (!b.has(x)) console.log('S only now   ', x, '|', g.c.length, g.c[0][1]);
  for (const [x, g] of b) if (!a.has(x)) console.log('S only before', x, '|', g.c.length, g.c[0][1]);
  for (const [x, g] of a) if (b.has(x) && b.get(x).c.length !== g.c.length) console.log('S colours    ', x, b.get(x).c.length, '->', g.c.length);
} catch (e) { console.log('S failed', e.stack); }
// 2. JB Hi-Fi
try { const t = await getText('https://www.jbhifi.com.au/agents.md', { tries: 1 }); console.log(t.split('\n').map((l) => 'JA ' + l).join('\n')); } catch (e) { console.log('JA', e.message); }
try { const t = await getText('https://www.jbhifi.com.au/robots.txt', { tries: 1 }); console.log(t.split('\n').filter((l) => /^\s*(#|user-agent|disallow|allow)/i.test(l)).slice(0, 70).map((l) => 'JR ' + l).join('\n')); } catch (e) { console.log('JR', e.message); }
try { const j = await callStore('https://www.jbhifi.com.au', 'search_catalog', { catalog: { query: 'Bambu Lab PLA Basic filament 1kg', context: { address_country: 'AU', currency: 'AUD' }, pagination: { limit: 5 } } }); for (const p of j.products || []) console.log('J', p.title, '|', p.variants[0].id, p.variants[0].price.amount, JSON.stringify(p.variants[0].availability)); } catch (e) { console.log('J', e.message); }
try { const pts = await askStore(S('jbhifi'), d.groups.filter((g) => g.s === 'jbhifi'), { log: (m) => console.log('J', m), max: 3 }); console.log('RESULT jbhifi', JSON.stringify(pts)); } catch (e) { console.log('J', e.message); }
// 3. Stores that aren't on that endpoint
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
try { const h = await getText('https://au.store.bambulab.com/products/pla-basic-filament', { tries: 1 }); console.log('B text', [...new Set(text(h).split('\n').filter((l) => /shipping|\$77/i.test(l)).map((l) => l.trim().slice(0, 200)))].slice(0, 12).join(' // ')); console.log('B raw', [...h.matchAll(/.{0,80}\$\s?77.{0,80}/g)].slice(0, 5).map((m) => m[0]).join(' // ')); } catch (e) { console.log('B', e.message); }
for (const g of d.groups.filter((x) => x.s === '3dprintergear' && x.kg > 1.5).slice(0, 4)) { await wait(800); try { const l = text(await getText(S('3dprintergear').base + g.c[0][1], { tries: 1 })).split('\n'); console.log('G', g.kg, g.p, g.c[0][1], l.filter((x) => /ship|flat rate|postage|freight/i.test(x)).map((x) => x.trim().slice(0, 160)).slice(0, 10).join(' // ')); } catch (e) { console.log('G', e.message); } }
try { const j = JSON.parse(await getText('https://www.filamentaustralia.com.au/api/catalog', { tries: 1 })); console.log('F', Object.keys(j).join(' '), JSON.stringify(j).match(/.{0,120}(?:ship|post(?:age)|freight|deliver).{0,160}/gi)?.slice(0, 6).join(' // ')); } catch (e) { console.log('F', e.message); }
try { const h = await getText('https://www.filamentaustralia.com.au/', { tries: 1 }); const js = [...h.matchAll(/src="([^"]+\.js[^"]*)"/g)].map((m) => m[1]); console.log('F scripts', js.join(' ')); console.log('F text', text(h).split('\n').filter(Boolean).slice(0, 40).join(' / ').slice(0, 1500)); } catch (e) { console.log('F', e.message); }
// 4. Settle what's still open, building on today's answers
const seed = JSON.parse(await readFile('.dev-seed.json', 'utf8'));
for (const k of ['sunlu', 'jayo', 'elegoo-au', 'qidi-au', 'snapmaker-au', 'x3d', 'frankly3dp', 'imaginables', 'cubictech', 'superstore', 'geeetech', 'siddament', 'phaser3d', 'dremc', 'sainsmart', '3dbro', 'extruded', 'filamenthub', 'fashion3d', 'risingsun', 'flashforge-au', 'anycubic-au']) {
  try { const pts = await askStore(S(k), d.groups.filter((g) => g.s === k), { known: seed[k]?.points, log: (m) => console.log('P', m), max: 8 }); console.log('RESULT', k, JSON.stringify(pts)); } catch (e) { console.log('P', k, 'stopped:', e.message); if (/slow down/.test(e.message)) await wait(60000); }
}
