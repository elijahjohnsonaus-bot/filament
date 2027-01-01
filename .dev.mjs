import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { getJson, normaliseProduct, parseWeight, shopHeaders, statedKg } from './lib.mjs';
await writeFile('out/postage.json', await readFile('.dev-seed.json'));
// the 12 pack that reads as 1 kg
try {
  const j = await getJson('https://3dprintersuperstore.com.au/collections/3d-printer-filament/products.json?limit=250&page=1&country=AU', { headers: shopHeaders() });
  const p = j.products.find((x) => x.handle === 'up-fila-abs-rainbow-12-pack');
  console.log('U', JSON.stringify({ ...p, body_html: undefined, images: undefined }).slice(0, 1500));
  const v = p.variants[0];
  console.log('U', parseWeight([v.title, p.title, v.sku], v.grams), statedKg(p.body_html, v.grams), JSON.stringify(normaliseProduct({ key: 's', base: 'https://x' }, p)[0]));
} catch (e) { console.log('U', e.message); }
const only = 'siddament,superstore,phaser3d,3dprintergear,risingsun,imaginables,cubictech';
console.log(execFileSync('node', ['scan.mjs', '--dir', 'out2', '--force', '--no-postage', '--only', only], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').map((l) => 'N ' + l).join('\n'));
const a = JSON.parse(await readFile('out/prices.json', 'utf8')).groups.filter((g) => only.includes(g.s)); const b = JSON.parse(await readFile('out2/prices.json', 'utf8')).groups;
const k = (g) => [g.s, g.t, g.o || '', g.m, g.kg, g.p, g.r || 0].join(' | ');
const A = new Map(a.map((g) => [k(g), g])); const B = new Map(b.map((g) => [k(g), g]));
for (const [x, g] of B) if (!A.has(x)) console.log('X new', x, '|', g.pk, '|', g.c.length, g.c[0].slice(0, 2).join(' '));
for (const [x, g] of A) if (!B.has(x)) console.log('X old', x, '|', g.pk, '|', g.c.length, g.c[0].slice(0, 2).join(' '));
for (const [x, g] of B) if (A.has(x) && A.get(x).c.length !== g.c.length) console.log('X colours', x, A.get(x).c.length, '->', g.c.length);
