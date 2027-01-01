import { UA } from './lib.mjs';
import { getText, getJson, shopHeaders } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// every filament-ish feed, two pages, to see what the titles look like
for (const u of ['tag/3d-printer-filament/feed', 'tag/3d-printer-filament/feed?page=1', 'tag/3d-printer-filament/feed?page=2', 'tag/3d-printer-filament/feed?page=3', 'tag/pla-filament/feed', 'tag/petg-filament/feed', 'tag/filament/feed', 'deals/amazon.com.au/feed']) {
  await wait(2500);
  try {
    const r = await fetch('https://www.ozbargain.com.au/' + u, { headers: { 'user-agent': UA } }); const b = await r.text();
    const items = [...b.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
    console.log('FD', u, r.status, r.headers.get('content-type'), items.length, 'cache', r.headers.get('cache-control'), r.headers.get('etag') || '', r.headers.get('last-modified') || '');
    for (const i of items) { const g = (re) => i.match(re)?.[1] || ''; const title = g(/<title>([\s\S]*?)<\/title>/); if (!/amazon\.com\.au\/feed/.test(u) || /filament|\bPLA\b|PETG/i.test(title)) console.log('FI', u.split('/')[1].slice(0, 22), '|', title, '|', g(/<pubDate>(.*?)<\/pubDate>/), '| exp', g(/expiry="([^"]*)"/), '| msg', g(/<ozb:title-msg type="([^"]*)"/), '|', g(/ url="([^"]*)"/), '| votes', g(/votes-pos="(\d+)"/), g(/votes-neg="(\d+)"/)); }
  } catch (e) { console.log('FD', u, e.message); }
}
// who are the three new stores, do they post to NSW, and what do they sell?
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
for (const base of ['https://ozfdm.com.au', 'https://www.tinyfab3d.com.au', 'https://www.creativemonkey.com.au']) {
  try {
    const all = []; for (let p = 1; p <= 4; p++) { const j = await getJson(`${base}/products.json?limit=250&page=${p}&country=AU`, { headers: shopHeaders() }); all.push(...j.products); if (j.products.length < 250) break; await wait(700); }
    const fil = all.filter((p) => /filament|\bPLA\b|PETG|\bABS\b|\bASA\b|\bTPU\b/i.test(p.title + ' ' + p.product_type));
    console.log('NS', base, all.length, 'products,', fil.length, 'filament-ish'); for (const p of fil.slice(0, 45)) console.log('NP', new URL(base).host, '|', p.title, '|', p.vendor, '|', p.product_type, '|', p.variants.length, 'var |', p.variants.slice(0, 3).map((v) => `${v.title} $${v.price}${v.compare_at_price ? '/' + v.compare_at_price : ''} ${v.grams}g ${v.available ? 'in' : 'out'}`).join(' ; '));
    await wait(700); const h = await getText(base + '/', { tries: 1 }); const links = [...new Set([...h.matchAll(/href="([^"#?]*\/pages\/[^"#?]*)"/g)].map((m) => new URL(m[1], base).href))]; console.log('NL', base, links.join(' '));
    for (const u of links.filter((x) => /ship|deliver|about|contact|faq|postage/i.test(x)).slice(0, 5)) { await wait(700); try { const l = text(await getText(u, { tries: 1 })).split('\n').filter((x) => /\$\s?\d|ABN|ship|deliver|post(?:age|al)|address|australia|NSW|phone|@/i.test(x) && x.length < 500); console.log('NT', u, '\nNT   ' + [...new Set(l)].slice(0, 28).join('\nNT   ')); } catch (e) { console.log('NT', u, e.message); } }
    console.log('NF', base, text(h).split('\n').filter((x) => /ABN|free (?:shipping|delivery)|ship(?:ping|s) |\$\d+ flat|Pty/i.test(x) && x.length < 260).slice(0, 14).join(' // '));
  } catch (e) { console.log('NS', base, e.message); }
}
