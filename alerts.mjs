// Goes through the price alerts after every scan, and has the worker tell the phones whose price came up.
// It finds products with the app's own code, so an alert always agrees with what the app shows.
// Usage: node alerts.mjs [--dir out] [--ref <version of the data branch>] [--now]      --now sends them at night too
// This repo's logs are public, so they only say how many alerts there are, never what they're about.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { HOME, ask } from './home.mjs';
import { getJson, wait } from './lib.mjs';

const AGAIN = 48 * 36e5; // what was gone for this long is news when it's back
const CLEARLY = 0.97; // a price is only news again when it's at least 3% under the last one we told
const AT_ONCE = 3; // messages to one phone in one go. The rest have their turn next time
const SETTLE = 75e3; // by then the app shows the new prices everywhere, so a tap opens on the right ones

// The part of the app between its <match> markers.
export async function appCode(file = new URL('./public/index.html', import.meta.url)) {
  const code = (await readFile(file, 'utf8')).split('// <match>')[1]?.split('// </match>')[0];
  if (!code) throw new Error("the app's matching code isn't where it should be");
  return new Function(`${code}\nreturn { MARKET, cents, filters, find, itemKey, lookUp, money, order, packText, prepare, priceLine };`)();
}

// Whether to speak up about one alert. `hit` is the cheapest thing it finds now, `was` is what the phone was last told:
// { pk, out }, with `out` the moment since when there was nothing to tell. Gives back what to remember next time.
export function decide(alert, hit, was, now) {
  const told = was || (alert.seen ? { pk: alert.seen } : null);
  if (!hit) return { told: told && { ...told, out: told.out || now } };
  const back = told?.out && now - told.out >= AGAIN;
  const cheaper = told && alert.at != null && hit.o.pk <= told.pk * CLEARLY;
  return told && !back && !cheaper ? { told: { pk: told.pk } } : { told: { pk: Math.round(hit.o.pk * 100) / 100 }, tell: true };
}

const list = (parts) => parts.reduce((all, p) => all + (p.startsWith('+') ? ' ' : ', ') + p);
const colours = (c) => (c.length > 2 ? [] : [c.map((x) => x[0]).filter(Boolean).join(' or ')].filter(Boolean)); // says which when there are only one or two
export function words(alert, { n, best }, app, stores) {
  const { g, c, o, view } = best;
  const where = app.MARKET[view] ? `on ${app.MARKET[view]}` : `at ${stores[g.s]?.name || g.s}`;
  const more = n > 1 && alert.at != null ? ` ${n - 1} more at ${app.money(alert.at)} or less.` : '';
  return {
    id: alert.id,
    title: alert.at == null ? `In stock: ${alert.name}` : `${app.money(app.cents(o.pk))} per kg: ${alert.name}`,
    body: `${g.t} ${where}. ${list([...app.packText(g, o), ...colours(c)])}.${more}`,
    open: '?show=' + encodeURIComponent(JSON.stringify({ ...alert.f, v: view })),
  };
}

// New posts on OzBargain. One message, however many there are.
export function dealNews(alert, deals, was, now, app) {
  const since = was?.on || Date.parse(alert.made) || now;
  const fresh = deals.filter((d) => Date.parse(d.on) > since && !d.over && !(Date.parse(d.end) < now) && !(Date.parse(d.from) > now)).sort((a, b) => (a.pk || 1e6) - (b.pk || 1e6));
  const told = { on: Math.max(since, ...deals.map((d) => Date.parse(d.on) || 0)) };
  if (!fresh.length) return { told };
  const [d] = fresh;
  const short = (t) => (t.length > 90 ? t.slice(0, 89) + '…' : t);
  return { told, message: {
    id: 'deals',
    title: fresh.length > 1 ? `${fresh.length} new filament deals` : d.pk ? `New deal: ${app.money(d.pk)} per kg` : 'New filament deal',
    body: fresh.slice(0, 3).map((x) => (fresh.length > 1 ? short(x.t) : x.t)).join('\n'),
    open: '?show=' + encodeURIComponent('{"v":"deals"}'),
  } };
}

// Everything for one phone: what to send, and what it'll have been told after that.
export function review(phone, { app, data, stores, deals }, now) {
  const send = [];
  const told = {};
  for (const alert of phone.list) {
    const was = phone.told[alert.id];
    let next;
    if (alert.id === 'deals') { const news = dealNews(alert, deals, was, now, app); next = { told: news.told, message: news.message }; } else {
      const found = app.lookUp(data, app.filters(alert.f), alert.at);
      next = decide(alert, found.best, was, now);
      if (next.tell) next.message = words(alert, found, app, stores);
    }
    if (next.message && send.length >= AT_ONCE) next = { told: was }; else if (next.message) send.push(next.message);
    if (next.told) told[alert.id] = next.told;
  }
  return { send, told };
}

export const isNight = (now) => { const hour = +new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', hourCycle: 'h23' }).format(now); return hour < 7 || hour >= 22; };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opt = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : ''; };
  const now = Date.now();
  if (opt('--ref')) console.log(`newest prices: ${await ask('/prices.json', { ref: opt('--ref') })}`);
  const phones = JSON.parse(await ask('/alerts/all', {}));
  console.log(`${phones.length} phones, ${phones.reduce((n, p) => n + p.list.length, 0)} alerts`);
  if (phones.length && isNight(now) && !process.argv.includes('--now')) console.log("It's night in Sydney, so they have to wait until the morning");
  else if (phones.length) {
    const app = await appCode();
    const shops = JSON.parse(await readFile(`${opt('--dir') || 'out'}/prices.json`, 'utf8'));
    const stores = Object.fromEntries(shops.stores.map((s) => [s.key, s]));
    const market = async (name) => app.prepare((await getJson(`${HOME}/${name}.json`, { tries: 2 }).catch(() => ({}))).groups || [], () => name);
    const world = { app, stores, deals: shops.deals?.list || [], data: { shops: app.prepare(shops.groups, (g) => stores[g.s]?.name), ebay: await market('ebay'), ali: await market('aliexpress') } };
    let sent = 0;
    for (const p of phones) {
      const { send, told } = review(p, world, now);
      if (!send.length && JSON.stringify(told) === JSON.stringify(p.told)) continue;
      if (send.length) await wait(Math.max(0, now + SETTLE - Date.now()));
      const r = JSON.parse(await ask('/alerts/send', { id: p.id, send, told }));
      sent += r.sent || 0;
      if (r.gone) console.log('one phone has gone, so its alerts were removed'); else if (r.sent < send.length) console.log(`${send.length - r.sent} messages didn't get through, they'll be tried again next time`);
    }
    console.log(`${sent} messages sent`);
  }
}
