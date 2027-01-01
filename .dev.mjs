import { UA } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
// CamelCamelCamel Australia: what do its robots file and its terms say about reading its feeds?
for (const u of ['https://au.camelcamelcamel.com/robots.txt', 'https://au.camelcamelcamel.com/terms', 'https://au.camelcamelcamel.com/support', 'https://au.camelcamelcamel.com/features']) {
  await wait(3000);
  try { const r = await fetch(u, { headers: { 'user-agent': UA } }); const b = await r.text(); console.log('CC', u, r.status, r.headers.get('content-type'), b.length, r.headers.get('cf-mitigated') || '');
    const t = /robots/.test(u) ? b : text(b); const lines = t.split('\n').map((x) => x.trim()).filter(Boolean);
    for (const l of /robots/.test(u) ? lines.slice(0, 120) : lines.filter((x) => /rss|feed|robot|automat|scrap|crawl|spider|bot\b|api\b|personal|commercial|terms/i.test(x)).slice(0, 40)) console.log('CT', l.slice(0, 600));
  } catch (e) { console.log('CC', u, e.message); }
}
// the other shops: 3DMA and grow3d, plus who Creative Monkey, TinyFab and OzFDM are and what they charge for postage
for (const [host, paths] of [['https://3dma.au', ['/', '/robots.txt', '/all-filament/', '/shipping-returns/', '/contact-us/', '/about-us/']], ['https://www.grow3d.com.au', ['/', '/robots.txt', '/sitemap.xml', '/shop', '/contact', '/shipping']], ['https://www.creativemonkey.com.au', ['/policies/shipping-policy', '/policies/contact-information', '/policies/terms-of-service', '/policies/privacy-policy']], ['https://www.tinyfab3d.com.au', ['/policies/shipping-policy']], ['https://ozfdm.com.au', ['/policies/shipping-policy', '/policies/contact-information', '/collections.json?limit=250']]]) for (const p of paths) {
  await wait(1200);
  try { const r = await fetch(host + p, { headers: { 'user-agent': UA } }); const b = await r.text(); console.log('SH', host + p, r.status, r.headers.get('content-type'), b.length, r.headers.get('cf-mitigated') || '', /bigcommerce/i.test(b) ? 'bigcommerce' : /woocommerce/i.test(b) ? 'woo' : /shopify/i.test(b) ? 'shopify' : /__NEXT_DATA__|_next\//.test(b) ? 'next' : /wix/i.test(b) ? 'wix' : /squarespace/i.test(b) ? 'squarespace' : '');
    if (/robots/.test(p)) { for (const l of b.split('\n').slice(0, 60)) if (l.trim()) console.log('SB', l.trim().slice(0, 160)); continue; }
    if (/collections\.json/.test(p)) { const j = JSON.parse(b); for (const c of j.collections) if (/fila|pla|petg/i.test(c.handle + c.title)) console.log('SC', c.handle, '|', c.title, '|', c.products_count); continue; }
    if (/sitemap/.test(p)) { console.log('SM', b.slice(0, 1500).replace(/\s+/g, ' ')); continue; }
    const l = [...new Set(text(b).split('\n').map((x) => x.trim()).filter((x) => /\$\s?\d|ABN|ship|deliver|post(?:age|al)|address|NSW|WA\b|VIC|phone|@|Pty/i.test(x) && x.length < 420))]; for (const x of l.slice(0, 26)) console.log('SX', x);
  } catch (e) { console.log('SH', host + p, e.message, e.cause?.code || ''); }
}
