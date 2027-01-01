// Temporary: looks at what each brand store sends to a plain, honestly labelled request.
import { writeFile, mkdir, readFile } from 'node:fs/promises';
const UA = 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
const urls = (await readFile(new URL('./urls.txt', import.meta.url), 'utf8')).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
await mkdir('probe-out', { recursive: true });
let n = 0;
for (const url of urls) {
  n++;
  try {
    const hops = [];
    let u = url, res;
    for (let i = 0; i < 6; i++) {
      res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8' }, signal: AbortSignal.timeout(25000) });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) { u = new URL(loc, u).href; hops.push(res.status + '>' + u); continue; }
      break;
    }
    const body = await res.text();
    const h = (k) => res.headers.get(k) || '';
    const sig = [];
    const t = (re, name) => re.test(body) && sig.push(name);
    t(/cdn\.shopify\.com|Shopify\.shop/i, 'shopify'); t(/__NEXT_DATA__/, 'next_data'); t(/self\.__next_f/, 'next_flight'); t(/__NUXT__/, 'nuxt');
    t(/application\/ld\+json/, 'ld+json'); t(/myshopline|shoplineapp/i, 'shopline'); t(/shoplazza|myshoplaza/i, 'shoplazza'); t(/woocommerce/i, 'woo'); t(/magento/i, 'magento');
    t(/captcha|cf-challenge|challenge-platform|Just a moment/i, 'challenge?'); t(/"priceCurrency"/, 'priceCurrency');
    const title = (body.match(/<title[^>]*>([^<]*)/i) || [])[1]?.trim().slice(0, 90);
    console.log(`[${n}] ${res.status} ${url}\n     hops=${hops.join(' ') || '-'} type=${h('content-type')} len=${body.length} server=${h('server')} ray=${h('cf-ray')} by=${h('x-powered-by')}\n     sig=${sig.join(',')} title=${title}`);
    await writeFile(`probe-out/${String(n).padStart(2, '0')}.txt`, `${url}\n${u}\n${res.status}\n` + body);
  } catch (e) { console.log(`[${n}] ERR ${url} ${e.message} ${e.cause?.code || ''}`); }
  await new Promise((r) => setTimeout(r, 700));
}
