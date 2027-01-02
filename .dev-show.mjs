import { readFile } from 'node:fs/promises';
const d = JSON.parse(await readFile('out/prices.json', 'utf8'));
for (const k of process.argv.slice(2)) {
  const g = d.groups.filter((x) => x.s === k);
  console.log('STORE', k, JSON.stringify(d.stores.find((s) => s.key === k)), g.length, 'cards,', g.filter((x) => x.q).length, 'with money off,', g.filter((x) => x.n).length, 'with a note');
  for (const x of g.slice(0, 400).filter((x, i) => x.q || i < 6).slice(0, 26)) console.log('  ', x.t, x.kg, 'kg $' + x.p, JSON.stringify(x.q), 'post', JSON.stringify(x.po), x.n || '', x.c.length, 'colours,', x.z || 0, 'sold out');
}
console.log(JSON.stringify(JSON.parse(await readFile('out/state.json', 'utf8')).jbhifi?.offers));
