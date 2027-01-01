import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { getText, getJson, wait } from './lib.mjs';
import { callStore } from './assistant.mjs';
// 1. can the catalogue be searched by maker?
for (const q of ['vendor:Toksen', 'vendor:ZIRO', 'vendor:Siddament', 'vendor:Kexcelled', 'vendor:Protopasta', 'vendor:"Proto-pasta"', 'Toksen', 'brand:Toksen']) {
  try { const j = await callStore('https://siddament.com.au', 'search_catalog', { catalog: { query: q, filters: { available: true }, context: { address_country: 'AU', currency: 'AUD' }, pagination: { limit: 250 } } }); console.log('V', q, j.products.length, j.pagination?.has_next_page, j.products.slice(0, 4).map((p) => p.title).join(' ; ')); } catch (e) { console.log('V', q, e.message); }
  await wait(1200);
}
// 2. a listing whose weight is odd
try { const p = await getJson('https://3dprintersuperstore.com.au/products/up-fila-abs-rainbow-12-pack.js', { tries: 1 }); console.log('U', p.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')); } catch (e) { console.log('U', e.message); }
// 3. does JB Hi-Fi publish what delivery costs?
try { const sm = await getText('https://www.jbhifi.com.au/sitemap.xml', { tries: 1 }); const pages = [...sm.matchAll(/<loc>([^<]*pages[^<]*)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&')); console.log('JP', pages.join(' ')); for (const u of pages.slice(0, 3)) { const t = await getText(u, { tries: 1 }); console.log('JP', [...t.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((x) => /deliver|ship|freight|post/i.test(x)).join(' ')); } } catch (e) { console.log('JP', e.message); }
for (const u of ['https://www.jbhifi.com.au/pages/delivery', 'https://www.jbhifi.com.au/pages/shipping-delivery', 'https://www.jbhifi.com.au/pages/delivery-information']) { await wait(700); try { const h = await getText(u, { tries: 1 }); const l = h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => /\$\s?\d/.test(x) || /free (?:delivery|shipping)/i.test(x)); console.log('JD', u, l.slice(0, 25).join(' // ').slice(0, 2500)); } catch (e) { console.log('JD', u, e.message); } }
// 4. everything read again with the new rules, against what is live now
console.log(execFileSync('node', ['scan.mjs', '--dir', 'out2', '--force', '--no-postage'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter((l) => !/page check: match/.test(l)).map((l) => 'N ' + l).join('\n'));
const a = JSON.parse(await readFile('out/prices.json', 'utf8')).groups; const b = JSON.parse(await readFile('out2/prices.json', 'utf8')).groups;
const k = (g) => [g.s, g.t, g.o || '', g.m, g.kg, g.p, g.r || 0].join(' | ');
const A = new Map(a.map((g) => [k(g), g])); const B = new Map(b.map((g) => [k(g), g]));
for (const [x, g] of B) if (!A.has(x)) console.log('X new', x, '|', g.pk, '|', g.c.length, g.c[0].slice(0, 2).join(' '));
for (const [x, g] of A) if (!B.has(x)) console.log('X old', x, '|', g.pk, '|', g.c.length, g.c[0].slice(0, 2).join(' '));
console.log('ALL ' + JSON.stringify(b.map((g) => [g.s, g.b || '', g.t, g.o || '', g.m, (g.f || []).join('+'), g.kg, g.e || 0, g.p, g.pk, g.c.length, g.c[0][0], g.c[0][1]])));
