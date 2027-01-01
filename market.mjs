// eBay rows that were checked by hand (or by Claude in a browser) and saved in market.json.
// Every row is checked here before it can reach the app. Check a file with: node market.mjs market.json
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { swatch } from './colours.mjs';
import { baseMaterial, brandOf, cleanColour, cleanTitle, finishesOf, parseDiameter, parseWeight, round2, spellBrand, splitLine, titleLooksFilament } from './lib.mjs';

const MAX_AGE_H = 72;

export function checkMarketRow(row, now = Date.now()) {
  const reject = (why) => ({ why });
  if (row?.store !== 'ebay-au-web') return reject('not an eBay AU row');
  const title = String(row.title || '').trim();
  if (!title) return reject('no title');
  let url;
  try { url = new URL(row.url); } catch { return reject('bad url'); }
  if (url.protocol !== 'https:' || !/(?:^|\.)ebay\.com\.au$/.test(url.hostname)) return reject('url not on eBay AU');
  if (row.currency !== 'AUD') return reject('price not in AUD');
  const price = Number(row.price);
  if (!isFinite(price) || price < 3 || price > 400) return reject('price out of range');
  const age = (now - Date.parse(row.checkedAt)) / 36e5;
  if (!isFinite(age) || age > MAX_AGE_H || age < -1) return reject('stale or missing checkedAt');
  // One option (colour, material, size) of a listing that offers several, priced on its own.
  const option = row.option == null ? '' : String(row.option).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (row.option != null && !option) return reject('empty option');
  if (!titleLooksFilament(option ? title + ' ' + option : title)) return reject('not filament');
  const kgsIn = (s) => new Set([...s.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s?kg\b/gi)].map((m) => +m[1]));
  const optKgs = kgsIn(option);
  if (optKgs.size > 1) return reject('variation listing');
  if (!optKgs.size && kgsIn(title).size > 1 && !/\d\s*(?:x|×)\s*\d/i.test(title)) return reject('variation listing');
  const fromTitle = parseWeight([optKgs.size ? option : title], 0).kg;
  let kg = Number(row.kg);
  if (!isFinite(kg) || kg <= 0) kg = fromTitle;
  if (!kg) return reject('no weight');
  if (fromTitle && Math.abs(fromTitle - kg) / fromTitle > 0.05) return reject('weight disagrees with title');
  if (kg < 0.2 || kg > 20) return reject('weight out of range');
  let sh = row.shipping == null ? null : Number(row.shipping);
  if (sh != null && (!isFinite(sh) || sh < 0 || sh > 100)) sh = null;
  const pk = round2((price + (sh || 0)) / kg);
  if (pk < 5 || pk > 150) return reject('price per kg implausible');
  // An option that names its own material (e.g. "PETG Black") wins over a title that lists several.
  const mOpt = option ? baseMaterial(option) : 'Other';
  const m = mOpt !== 'Other' ? mOpt : baseMaterial(title);
  if (m !== 'PLA' && m !== 'PETG') return reject('not PLA or PETG');
  // A listing that covers several materials is named after the option, not after all of them.
  const several = new Set((title.match(/\b(?:PLA|PETG|ABS|ASA|TPU)\b/gi) || []).map((x) => x.toUpperCase())).size > 1;
  const part = option.split('/').map((x) => x.trim()).find((x) => baseMaterial(x) === m);
  const split = option ? null : splitLine(cleanTitle(title), m);
  const name = several && part ? `${brandOf(title) || 'Unbranded'} ${part.replace(/^(.*?\b(?:PLA|PETG)\+?).*$/i, '$1')}` : spellBrand(split ? split.line : cleanTitle(title)).slice(0, 90);
  const page = url.origin + url.pathname.replace(/\/+$/, '');
  const varId = /^\d{6,20}$/.test(url.searchParams.get('var') || '') ? url.searchParams.get('var') : '';
  const colour = split ? cleanColour(split.colour) : cleanColour(option.replace(/\b(?:PLA|PETG)\+?\b|\b(?:silk|matte|plus)\b/gi, ' ').replace(/^[\s/]+|[\s/]+$/g, ''));
  const g = {
    s: 'ebay', b: brandOf(title), t: name, m, f: finishesOf(option || title), d: parseDiameter(title + ' ' + option) || undefined, kg, p: round2(price), sh: sh == null ? undefined : round2(sh), pk,
    c: [[colour, varId ? page + '?var=' + varId : page, ...swatch(colour)]], i: typeof row.image === 'string' && row.image.startsWith('https://') ? row.image : undefined,
  };
  return { group: g, canon: option ? page + '#' + (varId || option.toLowerCase()) : page, at: Date.parse(row.checkedAt) };
}

export function manualEbay(file, now = Date.now()) {
  const seen = new Set();
  const groups = [];
  const rejected = {};
  let latest = 0;
  for (const row of Array.isArray(file?.listings) ? file.listings : []) {
    const r = checkMarketRow(row, now);
    if (r.why) { rejected[r.why] = (rejected[r.why] || 0) + 1; continue; }
    if (seen.has(r.canon)) continue;
    seen.add(r.canon);
    groups.push(r.group);
    latest = Math.max(latest, r.at);
  }
  return { groups: groups.sort((a, b) => a.pk - b.pk), rejected, checkedAt: latest ? new Date(latest).toISOString() : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = manualEbay(JSON.parse(await readFile(process.argv[2] || 'market.json', 'utf8')));
  console.log(`${r.groups.length} rows OK, skipped: ${JSON.stringify(r.rejected)}`);
}
