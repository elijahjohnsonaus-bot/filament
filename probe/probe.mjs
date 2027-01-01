import { readFile } from 'node:fs/promises';
const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
async function get(u, extra = {}) {
  let res; const hops = [];
  for (let i = 0; i < 6; i++) {
    res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', cookie: 'localization=AU; cart_currency=AUD', ...extra }, signal: AbortSignal.timeout(20000) });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { u = new URL(loc, u).href; hops.push(u); continue; }
    break;
  }
  return { status: res.status, url: u, hops, body: await res.text(), h: res.headers };
}
const ds = (await readFile(new URL('./domains.txt', import.meta.url), 'utf8')).split('\n').map((s) => s.trim()).filter(Boolean);
async function one(d) {
  const out = [];
  try {
    const r = await get('https://' + d + '/');
    const b = r.body;
    const plat = [[/cdn\.shopify\.com|Shopify\.shop/i, 'shopify'], [/wp-content\/plugins\/woocommerce|woocommerce/i, 'woo'], [/bigcommerce/i, 'bigcommerce'], [/neto(?:cdn|\.com\.au)|maropost/i, 'neto'], [/Magento|mage\/|static\/version/i, 'magento'], [/squarespace/i, 'squarespace'], [/wixstatic/i, 'wix'], [/prestashop/i, 'prestashop'], [/opencart|catalog\/view/i, 'opencart'], [/ecwid/i, 'ecwid']].filter(([re]) => re.test(b)).map((x) => x[1]).join(',');
    const txt = b.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const abn = (txt.match(/A\.?B\.?N\.?[:\s]*([\d ]{11,16})/i) || [])[1]?.trim();
    const pty = (txt.match(/[A-Z][\w&.' ]{2,40} Pty\.? Ltd/i) || [])[0];
    const title = (b.match(/<title[^>]*>([^<]*)/i) || [])[1]?.replace(/\s+/g, ' ').trim().slice(0, 80);
    out.push(`${d} | ${r.status} | ${new URL(r.url).host} | ${plat || '?'} | ${/Just a moment|captcha-delivery|Access Denied/i.test(b) && r.status >= 400 ? 'CHALLENGE ' : ''}${title} | ABN=${abn || '-'} | ${pty || '-'}`);
    const base = new URL(r.url).origin;
    if (/shopify/.test(plat)) {
      const c = await get(base + '/cart.js?country=AU'); let cur = ''; try { cur = JSON.parse(c.body).currency; } catch {}
      let cols = '';
      try { const all = []; for (let p = 1; p < 6; p++) { const j = JSON.parse((await get(base + '/collections.json?limit=250&page=' + p)).body).collections; all.push(...j); if (j.length < 250) break; } cols = all.filter((x) => /filament|(^|-)pla(-|$)|petg/i.test(x.handle)).sort((a, z) => z.products_count - a.products_count).slice(0, 9).map((x) => x.handle + ':' + x.products_count).join(' '); } catch (e) { cols = 'collections err'; }
      let n = ''; try { const j = JSON.parse((await get(base + '/products.json?limit=250&country=AU')).body).products; n = j.length + ' on p1, filament ' + j.filter((p) => /filament/i.test(p.product_type + ' ' + p.title + ' ' + (p.tags || []))).length; } catch (e) { n = 'products err'; }
      out.push(`      SHOPIFY cur=${cur} products=${n} | ${cols}`);
    }
    if (/woo/.test(plat)) {
      const w = await get(base + '/wp-json/wc/store/v1/products?search=pla&per_page=5'); let s = '';
      try { const j = JSON.parse(w.body); s = j.length + ' ' + j.slice(0, 3).map((p) => p.name + ' $' + p.prices?.price + ' ' + p.prices?.currency_code + ' ' + p.type + ' stock=' + p.is_in_stock).join(' ; ') + ' total=' + w.h.get('x-wp-total'); } catch { s = 'not json ' + w.body.slice(0, 80).replace(/\s+/g, ' '); }
      out.push(`      WOO ${w.status} ${s}`);
    }
  } catch (e) { out.push(`${d} | ERR ${e.cause?.code || e.message}`); }
  console.log(out.join('\n'));
}
console.log('######## DOMAINS');
for (let i = 0; i < ds.length; i += 6) await Promise.all(ds.slice(i, i + 6).map(one));
console.log('######## END');
