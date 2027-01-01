import { getJson, shopHeaders, wait } from './lib.mjs';
for (const base of ['https://store.sunlu.com', 'https://store.jayo3d.com']) for (let page = 1; page <= 4; page++) {
  const j = await getJson(`${base}/products.json?limit=250&page=${page}&country=AU`, { headers: shopHeaders() });
  for (const p of j.products) {
    const text = (p.body_html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const m = text.match(/.{0,80}(?:\bMOQ\b|minimum|at least|add \d+|\b6 ?kg\b|\b6 rolls).{0,120}/gi);
    if (/over.?6|moq|bundle sale|\b6 ?kg/i.test(p.title + p.handle) || (m && /filament/i.test(p.title))) console.log('Q', base.split('.')[1], '|', p.title, '|', p.handle, '|', p.variants.filter((v) => v.available).length, 'in stock |', (m || []).slice(0, 2).join(' // ').slice(0, 300));
  }
  if (j.products.length < 250) break; await wait(700);
}
