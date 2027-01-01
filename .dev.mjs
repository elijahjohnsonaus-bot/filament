import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
const run = (c) => { try { console.log(execSync(c, { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.log('EXIT', e.status, e.stdout, e.stderr); } };
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
copyFileSync('out/prices.json', '/tmp/before.json');
writeFileSync('out/postage.json', JSON.stringify({ ...load('out/postage.json'), ...load('.dev-postage.json') }));
run('node scan.mjs --dir out --no-postage');
const before = load('/tmp/before.json'); const after = load('out/prices.json');
const byLink = (d) => { const m = new Map(); for (const g of d.groups) for (const c of g.c) m.set(g.s + c[1], [g.t, g.o || '', g.m, g.kg + (g.e ? '?' : ''), c[0], (g.f || []).join('+')].join(' | ')); return m; };
const a = byLink(before); const b = byLink(after); let same = 0; const diff = [];
for (const [k, v] of b) { if (!a.has(k)) continue; if (a.get(k) === v) same++; else diff.push(`DF ${k}\n   was ${a.get(k)}\n   now ${v}`); }
console.log('DD same', same, 'different', diff.length); console.log(diff.slice(0, 80).join('\n'));
for (const s of after.stores) { const was = before.groups.filter((g) => g.s === s.key).length; if (was !== s.count) console.log('CC', s.name, was, '->', s.count, s.ok ? '' : s.error); }
for (const g of after.groups.filter((x) => ['sovol', 'inslogic', 'spool3d'].includes(x.s))) console.log('GG', [g.s, g.t, g.o || '', g.m, g.kg + (g.e ? '?' : ''), g.p, g.cp || '', g.pk, 'post', JSON.stringify(g.po), JSON.stringify(g.pa || ''), g.c.length + ' colours', g.c.slice(0, 5).map((c) => c[0]).join(', ')].join(' | '));
