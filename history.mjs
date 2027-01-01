// Remembers what everything cost, so the app can show whether today's price is a good one. One file per store:
//   { from: 20441, v: { "50962228150585": [20441, 34.99, 20452, 31.99], ... } }
// For each item that's a day and the price from that day on, again and again. Only changes are written down. A price of
// 0 means it couldn't be bought. Days are counted from 1 January 1970, and prices are in the store's own currency:
// otherwise a store that charges in US dollars would change all its prices every day.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { round2 } from './lib.mjs';

const KEEP = 400; // days of prices
const GONE = 180; // days after which something that isn't sold any more is forgotten

export const dayOf = (at) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)) / 864e5;
// What an item goes by: Shopify's number for it, or else its page. "Buy 10+ rolls" is an item of its own.
// The app looks it up in the same way (itemKey in public/index.html).
export const itemKey = (g, c) => (c[1].match(/[?&]variant=(\d+)/)?.[1] || c[1]) + (g.n ? '|' + g.n : '');

export function remember(old, cards, day, fx = 1) {
  const now = new Map();
  for (const g of cards) for (const c of g.c) { const k = itemKey(g, c); const p = round2(g.p / fx); if (!(now.get(k) <= p)) now.set(k, p); }
  const v = {};
  for (const k of new Set([...Object.keys(old?.v || {}), ...now.keys()])) {
    const line = [...(old?.v[k] || [])];
    const p = now.get(k) || 0;
    if (line.at(-2) === day && line.at(-1) !== p) line.splice(-2); // the last read of a day is the one that counts
    if (line.length ? line.at(-1) !== p : p) line.push(day, p);
    while (line.length > 2 && line[2] <= day - KEEP) line.splice(0, 2);
    if (line.length && (line.at(-1) || line.at(-2) > day - GONE)) v[k] = line;
  }
  return { from: old?.from ?? day, v };
}

// Brings the files up to date with this scan. Stores that couldn't be read stay as they were.
export async function keepHistory(dir, results, at = Date.now()) {
  const folder = `${dir}/history`;
  await mkdir(folder, { recursive: true });
  const day = dayOf(at);
  for (const { meta, groups } of results) {
    if (!meta.ok) continue;
    const file = `${folder}/${meta.key}.json`;
    const old = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    await writeFile(file, JSON.stringify(remember(old, groups, day, meta.fx)));
  }
  const known = new Set(results.map((r) => r.meta.key + '.json'));
  for (const f of await readdir(folder)) if (!known.has(f)) await rm(`${folder}/${f}`);
}
