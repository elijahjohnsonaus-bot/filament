// Filament deals that people post on OzBargain, read from the feed it publishes (one small request a scan).
// Amazon and eBay turn price checkers away, so this is how their good prices reach FilaOz. Each deal links back to
// its post, which has the codes and conditions.
import { getText, parseWeight, round2 } from './lib.mjs';
import { decode } from './stores/neto.mjs';

const FEED = 'https://www.ozbargain.com.au/tag/3d-printer-filament/feed';
const DAY = 864e5;
const KEEP_DAYS = 3; // how long the last list stays up when the feed can't be read
const STALE_DAYS = 45; // nobody marked it as ended, but it's too old to believe

const STATE = '(?:ACT|NSW|NT|QLD|SA|TAS|VIC|WA)';
const STATES = new RegExp(`^\\[(${STATE}(?:\\s*[,/&]\\s*${STATE})*)\\]`, 'i');
// Not something to have delivered to NSW.
const elsewhere = (title) => { const only = title.match(STATES)?.[1]; return only ? !/NSW/i.test(only) : /\b(?:in[- ]?store|pick[- ]?up) only\b/i.test(title); };

const MARKETS = [['Amazon', /(?:^|\.)amazon\.com(?:\.au)?$/], ['eBay', /(?:^|\.)ebay\.com(?:\.au)?$/], ['AliExpress', /(?:^|\.)aliexpress\.(?:com|us)$/]];
const marketOf = (url) => { try { const { hostname } = new URL(url); return MARKETS.find(([, re]) => re.test(hostname))?.[0]; } catch { return undefined; } };

// Price per kg from a post's title, or null when the title doesn't settle it. "5x 1kg Rapid PETG $50.95 + Del" is 10.19.
export function perKg(title) {
  const ok = (n) => (n >= 5 && n <= 150 ? round2(n) : null);
  const stated = title.match(/\$\s?(\d+(?:\.\d+)?)\s*(?:\/|per\s)\s*kg\b/i);
  if (stated) return ok(+stated[1]);
  const t = title.replace(/\([^)]*\)/g, ' '); // asides: other prices, when postage is free
  const prices = [...t.matchAll(/(\+\s*|(?:was|rrp|save|usually|over|spend)\s+)?(?:A(?:U|UD)?\s?)?\$\s?(\d+(?:,\d{3})*(?:\.\d+)?)(\s*(?:off|cashback|credit|spend|order|minimum|min)\b)?/gi)].filter((m) => !m[1] && !m[3]).map((m) => +m[2].replace(/,/g, ''));
  const { kg } = parseWeight([t.replace(/\$\s?[\d.,]+/g, ' ')]);
  return prices.length === 1 && kg ? ok(prices[0] / kg) : null;
}

export function readFeed(xml) {
  const out = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const pick = (re) => decode(item.match(re)?.[1] || '').trim();
    const full = pick(/<title>([\s\S]*?)<\/title>/);
    const id = +pick(/<link>https:\/\/www\.ozbargain\.com\.au\/node\/(\d+)<\/link>/);
    const on = Date.parse(pick(/<pubDate>([^<]+)<\/pubDate>/));
    if (!id || !full || !on || elsewhere(full)) continue;
    const at = full.lastIndexOf(' @ ');
    const iso = (name) => { const t = Date.parse(pick(new RegExp(`\\s${name}="([^"]+)"`))); return t ? new Date(t).toISOString() : undefined; };
    const state = pick(/<ozb:title-msg type="([^"]+)"/);
    if (state === 'targeted') continue; // only for some accounts
    const d = { id, t: at > 0 ? full.slice(0, at) : full, s: at > 0 ? full.slice(at + 3) : '', w: marketOf(pick(/\surl="([^"]+)"/)), pk: perKg(full) ?? undefined, on: new Date(on).toISOString(), from: iso('starting'), end: iso('expiry'), over: /expired|stock/.test(state) || undefined };
    out.push(d);
  }
  return out;
}

// What the app shows: { at, list }, newest first. Keeps the last list for a few days if the feed can't be read.
export async function readDeals(old, { get = getText, now = Date.now() } = {}) {
  try {
    const xml = await get(FEED, { tries: 2 });
    if (!/<rss\b/.test(xml)) throw new Error('not a feed');
    const list = readFeed(xml).map((d) => (!d.over && !d.end && now - Date.parse(d.on) > STALE_DAYS * DAY ? { ...d, over: true } : d));
    console.log(`Deals: ${list.length} posts, ${list.filter((d) => !d.over && !(Date.parse(d.end) < now)).length} still on`);
    return { at: new Date(now).toISOString(), list };
  } catch (e) {
    console.log(`Deals: not read, ${e.message}`);
    return old?.at && now - Date.parse(old.at) < KEEP_DAYS * DAY ? old : undefined;
  }
}
