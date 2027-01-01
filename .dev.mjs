// What does each store publish about robots, agents and postage?
import { readFile } from 'node:fs/promises';
import { getText, wait } from './lib.mjs';
const stores = JSON.parse(await readFile('./stores.json', 'utf8'));
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
const AU = { cookie: 'localization=AU; cart_currency=AUD' };
await Promise.all(stores.map(async (s) => {
  const out = [`##### ${s.key} ${s.base}`];
  const origin = new URL(s.base).origin;
  try { const r = await getText(origin + '/robots.txt', { tries: 1 }); out.push('R ' + r.split('\n').filter((l) => /^#.*(?:agent|mcp|ucp|api|automat|cart|checkout)/i.test(l) || /^(?:disallow|allow): \/(?:cart|policies|pages|api|products\.json|\*?\/products)/i.test(l)).slice(0, 22).join('\nR ')); } catch (e) { out.push('R ' + e.message); }
  let links = [];
  try {
    const h = await getText(s.base + '/' + (s.type ? '' : '?country=AU'), { headers: AU, tries: 2 });
    links = [...new Set([...h.matchAll(/href=["']([^"'#?]+)["'?#]/gi)].map((m) => m[1]).filter((u) => /shipping|delivery|postage|freight/i.test(u)).map((u) => new URL(u, s.base + '/').href).filter((u) => new URL(u).host.replace(/^www\./, '') === new URL(s.base).host.replace(/^www\./, '')))].slice(0, 4);
    const bar = text(h).split('\n').filter((l) => /(?:free|flat).{0,40}(?:ship|deliver|post)|(?:ship|deliver|post)\w*.{0,40}(?:free|flat|\$)/i.test(l) && l.length < 220);
    out.push('H ' + [...new Set(bar)].slice(0, 6).join('\nH '));
  } catch (e) { out.push('H ' + e.message); }
  if (!links.length && !s.type) links = [origin + '/policies/shipping-policy'];
  for (const u of links) {
    await wait(900);
    try {
      const t = text(await getText(u, { headers: AU, tries: 1 })).split('\n').filter((l) => /\$|free|flat|\bkg\b|calculat|postcode|regional|metro|warehouse|dispatch/i.test(l) && l.trim().length > 8);
      out.push(`P ${u}\n   ` + [...new Set(t.map((l) => l.trim().slice(0, 330)))].slice(0, 16).join('\n   '));
    } catch (e) { out.push(`P ${u} ${e.message}`); }
  }
  console.log(out.join('\n'));
}));
