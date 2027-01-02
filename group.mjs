// Folds thousands of one-colour rows into one card per product: same shop, same line, same size, same price.
// Only what can be bought today is kept; a card just counts the colours that are sold out.
import { swatch } from './colours.mjs';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim().split(' ').sort().join(' ');
const bare = (img) => (/^https:\/\/cdn\.shopify\.com\//.test(img) ? img.split('?')[0] : img);

export function groupRows(rows, bases) {
  const map = new Map();
  for (const x of rows) {
    if (!x.kg || !x.pk) continue; // no weight, no price per kg, nothing to compare
    const opt = x.rest.join(', ');
    const key = [x.s, norm(x.t), opt.toLowerCase(), x.m, x.d ?? '', x.kg, x.r, x.p, x.n, x.q?.some(Boolean) ? x.q : ''].join('|');
    const base = bases[x.s] || '';
    const link = base && x.u.startsWith(base) ? x.u.slice(base.length) : x.u;
    let g = map.get(key);
    if (!g) {
      g = { s: x.s, b: x.b, t: x.t, o: opt, m: x.m, f: x.f, d: x.d, kg: x.kg, e: x.e, p: x.p, cp: x.cp, pk: x.pk, r: x.r, n: x.n, q: x.q?.some(Boolean) ? x.q : 0, i: bare(x.i), c: [], z: 0 };
      map.set(key, g);
    }
    if (!g.i && x.i) g.i = bare(x.i);
    if (!g.cp && x.cp) g.cp = x.cp;
    const name = x.c || '';
    const same = g.c.find((c) => c[0].toLowerCase() === name.toLowerCase());
    if (!x.a) { if (!same) g.z++; continue; }
    if (!same) g.c.push([name, link, ...swatch(name, x.kg > 1.5)]);
  }
  const out = [...map.values()].filter((g) => g.c.length);
  for (const g of out) {
    g.c.sort((a, b) => a[0].localeCompare(b[0]));
    for (const k of ['o', 'n', 'q', 'i', 'b', 'cp', 'd', 'e', 'r', 'z']) if (!g[k]) delete g[k];
    if (!g.f.length) delete g.f;
  }
  return out.sort((a, b) => a.pk - b.pk);
}
