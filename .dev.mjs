import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (c) => { try { console.log(execSync(c, { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.log('EXIT', e.status, e.stdout, e.stderr); } };
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
// Only Inslogic still has questions to answer here. Everyone else counts as asked.
for (let i = 0; i < 3; i++) {
  const p = load('out/postage.json'); const day = new Date(Date.now() - 864e5).toISOString();
  for (const s of load('stores.json')) if (s.key !== 'inslogic') p[s.key] = { ...(p[s.key] || {}), at: p[s.key]?.at || day, tried: day, done: true, points: p[s.key]?.points || [] }; else if (p.inslogic) p.inslogic.tried = day;
  writeFileSync('out/postage.json', JSON.stringify(p));
  run('node scan.mjs --dir out --only sovol,inslogic,spool3d');
  await wait(15000);
}
for (const g of load('out/prices.json').groups.filter((x) => ['sovol', 'inslogic', 'spool3d'].includes(x.s))) console.log('GG', [g.s, g.t, g.o || '', g.m, g.kg + (g.e ? '?' : ''), g.p, g.cp || '', g.pk, 'post', JSON.stringify(g.po), JSON.stringify(g.pa || ''), g.c.length + ' colours', g.c.slice(0, 5).map((c) => c[0]).join(', '), g.c[0][1]].join(' | '));
console.log('SEED ' + JSON.stringify(Object.fromEntries(Object.entries(load('out/postage.json')).filter(([k]) => ['inslogic'].includes(k)))));
run('node verify.mjs --dir out --only sovol,inslogic,spool3d --each 6');
