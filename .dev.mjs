import { execFileSync as run } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { UA } from './lib.mjs';
const keys = '3dma,tinyfab,ozfdm,creativemonkey';
mkdirSync('new', { recursive: true });
try { console.log(run('node', ['scan.mjs', '--dir', 'new', '--only', keys, '--no-postage'], { encoding: 'utf8' })); } catch (e) { console.log(e.stdout, e.stderr); }
const j = JSON.parse(readFileSync('new/prices.json', 'utf8'));
for (const g of j.groups) console.log('GR', g.s, '|', g.t, '|', g.o || '', '|', g.m, (g.f || []).join('+'), '|', g.kg, 'kg', g.e ? 'GUESS' : '', '|', g.p, g.cp || '', '|', g.pk, '|', g.r ? 'refill' : '', g.b, g.d, '|', g.c.length, 'in', g.z || 0, 'out |', g.c.slice(0, 5).map((c) => c[0]).join(', '), '|', g.c[0][1], '|', g.n || '');
console.log('DL', JSON.stringify(j.deals, null, 1));
const text = (h) => String(h || '').replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const get = async (u) => { const r = await fetch(u, { headers: { 'user-agent': UA } }); return r.text(); };
for (const u of ['https://www.creativemonkey.com.au/products/essential-pla-black', 'https://www.creativemonkey.com.au/collections/essential-pla', 'https://www.creativemonkey.com.au/collections/glow-in-the-dark-pla']) { const t = text(await get(u)); console.log('KG', u, [...t.matchAll(/.{50}\b\d+(?:\.\d+)?\s?(?:kg|g)\b.{50}/gi)].map((m) => m[0]).slice(0, 6).join(' ## ')); }
{ const t = text(await get('https://3dma.au/product/core-pla/')); console.log('AS', t.match(/Free shipping over \$149.{0,400}/)?.[0], '##', [...t.matchAll(/\*\s*WA.{0,160}/g)].map((m) => m[0]).slice(0, 3).join(' ## ')); }
try { console.log(run('node', ['verify.mjs', '--dir', 'new', '--each', '5'], { encoding: 'utf8' })); } catch (e) { console.log(e.stdout, e.stderr); }
// keep the result where I can fetch it
run('git', ['config', 'user.name', 'scratch']); run('git', ['config', 'user.email', 'scratch@users.noreply.github.com']);
const blob = run('git', ['hash-object', '-w', 'new/prices.json'], { encoding: 'utf8' }).trim();
const tree = run('git', ['mktree'], { input: `100644 blob ${blob}\tprices.json\n`, encoding: 'utf8' }).trim();
const sha = run('git', ['commit-tree', tree, '-m', 'Scratch result'], { encoding: 'utf8' }).trim();
console.log(run('git', ['push', '-qf', 'origin', `${sha}:refs/heads/data-next`], { encoding: 'utf8' }), 'pushed', sha);
