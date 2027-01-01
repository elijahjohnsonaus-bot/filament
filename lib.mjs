// Turns Shopify product feeds into one flat list of filament listings.

const ALWAYS_REJECT =
  /\b(printers?|nozzles?|hotends?|extruders?|dryers?|dry ?box|resins?|gift ?cards?|build ?plates?|enclosures?|lasers?|engravers?|scanners?|surcharge|swatch|swatches|modules?|antenna|sample set|glands?|adhesives?|winders?|spoolers?|speed loader|buffer|hardware kit|assembly kit|spool for|samples?|dust shoe|chargers?|batter(?:y|ies)|heaters?|filadryer|cleaner|spindle)\b/i;
const SOFT_REJECT =
  /\b(spare|replacement|belts?|fans?|sensors?|cameras?|scrapers?|tweezers?|glue|spool holders?|ptfe|tubes?|cutters?|deburr|storage|bags?|labels?|lithophane|combo|pen)\b/i;
const MATERIAL_STRONG = /\b(PLA|PETG|PCTG|ABS|ASA|TPU|PVA|HIPS|nylon)\b/i;
const MATERIAL_WORDS =
  /\b(PLA|PETG|PCTG|ABS|ASA|TPU|PA6?|PA12|PAHT|nylon|PC|PVA|HIPS|PET|PP|PPS|PEEK|PEI)\b/i;

// Part-filled spools, discontinued lines and region-locked variants give wrong or unbuyable numbers.
const NOT_BUYABLE = /discontinued|\b(?:EU|US|UK|USA|CA|NZ)\s*(?:only|warehouse)\b|short spools?|\d+\s?%\s*min|flash sale product bundle|clearance lot|\bB[- ]?grade\b/i;

// For marketplace listings that only have a title to go on.
// Marketplace titles often say "3D Printer Filament" or "for 3D Printer"; those words describe
// the filament, so drop them before the reject checks. A real printer title still says "printer".
const PRINTER_PHRASE = /\b(?:for\s+)?(?:fdm\s+)?(?:3d\s+)?printers?\s+(?=filament\b)|\bfor\s+(?:fdm\s+)?(?:3d\s+)?printers?\b/gi;

const REGION_SEG =
  /^(?:ship(?:s|ping)?\s+(?:to|from)\s+)?(us|usa|united states|eu|europe|uk|united kingdom|ca|canada|mx|mexico|jp|japan|de|germany|au|australia)(?:\s+(?:warehouse|stock|only))?(?:\s*\([^)]*\))?$/i;

export function titleLooksFilament(rawTitle) {
  const title = String(rawTitle || '').replace(PRINTER_PHRASE, ' ');
  if (ALWAYS_REJECT.test(title) || SOFT_REJECT.test(title) || NOT_BUYABLE.test(title)) return false;
  if (!(/filament/i.test(title) || MATERIAL_STRONG.test(title))) return false;
  if (/\bspools?\b/i.test(title) && !MATERIAL_STRONG.test(title) && !/\d\s?kg/i.test(title)) return false;
  return true;
}

export function parseWeight(texts, grams) {
  const t = texts.filter(Boolean).join(' | ').replace(/,/g, '');
  let unit = null;
  let count = 1;
  let m;

  if ((m = t.match(/(\d+)\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*(kg|g)\b/i))) {
    count = +m[1];
    unit = +m[2] * (m[3].toLowerCase() === 'kg' ? 1 : 0.001);
  } else if ((m = t.match(/(\d+(?:\.\d+)?)\s*(kg|g)\s*(?:x|×)\s*(\d+)\b/i))) {
    unit = +m[1] * (m[2].toLowerCase() === 'kg' ? 1 : 0.001);
    count = +m[3];
  } else if ((m = t.match(/(\d+(?:\.\d+)?)\s*kg\b/i))) {
    unit = +m[1];
  } else if ((m = t.match(/\b(\d{2,4})\s*g\b/i))) {
    unit = +m[1] / 1000;
  }

  if (unit === null || count === 1) {
    // Promo wording ("Buy 5, Get 1 Free, Add 6 rolls") is not the pack size.
    const tc = t.replace(/\b(?:buy|get|add|pay)\s+\d+[^|\]】)]*/gi, ' ');
    const c =
      tc.match(/\b(\d+)\s*[- ]?(?:rolls?|spools?|reels?)\b/i) ||
      tc.match(/\b(\d+)\s*[- ]?(?:pack|pcs|pieces)\b/i) ||
      tc.match(/\b(?:pack|bundle|box|case) of (\d+)\b/i) ||
      tc.match(/\b(\d+)\s*(?:x|×)\s*(?:rolls?|spools?)/i);
    if (c && +c[1] > 1 && +c[1] <= 100) count = +c[1];
  }

  let est = false;
  const g = grams || 0;
  if (unit === null) {
    const perUnit = g / 1000 / count;
    if (perUnit >= 0.9 && perUnit <= 1.7) {
      unit = 1;
      est = true;
    } else if (perUnit >= 0.45 && perUnit <= 0.7 && count === 1) {
      unit = 0.5;
      est = true;
    }
  }
  if (unit === null) return { kg: null, est: false };
  const kg = Math.round(unit * count * 1000) / 1000;
  if (kg <= 0 || kg > 120) return { kg: null, est: false };
  return { kg, est };
}

export function parseMaterial(text) {
  let base = 'Other';
  if (/\bPCTG\b/i.test(text)) base = 'PCTG';
  else if (/\bPETG\b/i.test(text)) base = 'PETG';
  else if (/\bASA\b/i.test(text)) base = 'ASA';
  else if (/\bABS\b/i.test(text)) base = 'ABS';
  else if (/\bTPU\b|\bTPE\b/i.test(text) || (/flexible/i.test(text) && !/\bPLA\b/i.test(text))) base = 'TPU';
  else if (/\bPA[0-9]*\b|nylon|PAHT/i.test(text)) base = 'Nylon';
  else if (/\bPC\b|polycarbonate/i.test(text)) base = 'PC';
  else if (/\bPVA\b/i.test(text)) base = 'PVA';
  else if (/\bHIPS\b/i.test(text)) base = 'HIPS';
  else if (/\bPET\b/i.test(text)) base = 'PET';
  else if (/\bPLA\b|\bwood\b|\bsilk\b|\bmatte\b/i.test(text)) base = 'PLA';

  const f = [];
  const add = (re, name) => re.test(text) && f.push(name);
  add(/\bsilk\b/i, 'Silk');
  add(/\bmatte\b/i, 'Matte');
  add(/\bwood\b/i, 'Wood');
  add(/\bCF\b|carbon/i, 'Carbon fibre');
  add(/\bGF\b|glass fib/i, 'Glass fibre');
  add(/glow/i, 'Glow');
  add(/marble|granite|stone/i, 'Marble');
  add(/rainbow|multi-?colou?r|gradient|dual[- ]colou?r|tri[- ]colou?r/i, 'Multicolour');
  add(/metal|copper|bronze|brass|steel|aluminium/i, 'Metal');
  add(/high[- ]speed|\bHS\b|\bHF\b|\brapid\b/i, 'High speed');
  add(/PLA\s?\+|PLA\s?plus|\bPLA\+/i, 'PLA+');
  add(/clear|transparent|translucent/i, 'Clear');
  add(/sparkle|galaxy|glitter/i, 'Sparkle');
  add(/recycled|rPLA|eco/i, 'Recycled');
  return { base, finish: f };
}

export function parseDiameter(text) {
  if (/\b2\.85\b|\b3\s?mm\b/i.test(text)) return 2.85;
  if (/\b1\.75\b/.test(text)) return 1.75;
  return null;
}

export function normaliseProduct(store, p) {
  const type = p.product_type || '';
  const tags = (p.tags || []).join(' ');
  const title = (p.title || '').trim();
  const head = `${type} ${tags} ${title}`;

  const typedFilament = /filament/i.test(type);
  if (ALWAYS_REJECT.test(title) || ALWAYS_REJECT.test(type)) return [];
  if (!typedFilament && SOFT_REJECT.test(title)) return [];
  const looksFilament =
    typedFilament ||
    /filament/i.test(tags) ||
    /filament/i.test(title) ||
    MATERIAL_STRONG.test(title) ||
    (MATERIAL_WORDS.test(title) && /(1\.75|2\.85|\d\s?kg|\bspool|\broll|-(CF|GF)\b)/i.test(title)) ||
    /^(PC|PA\d*|PET|PPS|PAHT|PC-\w+)(-\w+)*\b/i.test(title);
  if (!looksFilament) return [];
  // A bare spool (no material, no weight) is hardware, not filament.
  if (/\bspools?\b/i.test(title) && !MATERIAL_STRONG.test(title) && !/\d\s?kg/i.test(title)) return [];
  if (/printer/i.test(type) && !/filament/i.test(type)) return [];

  const colourOpt = (p.options || []).find((o) => /colou?r/i.test(o.name));
  const out = [];
  for (const v of p.variants || []) {
    const price = parseFloat(v.price);
    if (!isFinite(price) || price <= 0) continue;
    let vt = v.title && v.title !== 'Default Title' ? v.title.replace(/^#/, '') : '';
    if (NOT_BUYABLE.test(`${title} ${vt}`)) continue;
    if (ALWAYS_REJECT.test(vt)) continue;
    // Ship-to variants for other regions duplicate the same spool.
    if (/\/\s*(?:Europe|EU|UK|Canada)\s*$/i.test(vt)) continue;
    // Some brand stores split each spool by warehouse ("US / 1KG / Red", "Ship to Australia / ...").
    // Keep only the Australian one, and drop the region from the variant name.
    const segs = vt.split('/').map((x) => x.trim());
    const regions = segs.map((x) => x.match(REGION_SEG)).filter(Boolean);
    if (regions.length && !regions.some((m) => /^(?:au|australia)$/i.test(m[1]))) continue;
    if (regions.length) vt = segs.filter((x) => !REGION_SEG.test(x)).join(' / ');
    const text = `${title} ${vt} ${tags}`;
    const w = parseWeight([vt, title, v.sku], v.grams);
    // Base material comes from the title; tags are unreliable (SainSmart tags PLA as PETG).
    const mTitle = parseMaterial(`${title} ${vt}`);
    const mAll = parseMaterial(`${head} ${vt}`);
    const mat = { base: mTitle.base !== 'Other' ? mTitle.base : mAll.base, finish: mAll.finish };
    let colour = '';
    if (colourOpt) {
      const idx = colourOpt.position;
      colour = v['option' + idx] || '';
    }
    if (!colour && vt && !/\d\s?(kg|g)\b/i.test(vt)) colour = vt.split('/')[0].trim();
    colour = colour.replace(/^#/, '').trim();
    const cmp = v.compare_at_price ? parseFloat(v.compare_at_price) : null;
    const img = v.featured_image?.src || p.images?.[0]?.src || '';
    // Sanity check: a PLA or PETG price per kg outside this range is a misread pack size or price.
    const pkChk = w.kg ? price / w.kg : null;
    if (pkChk != null && (mat.base === 'PLA' || mat.base === 'PETG') && (pkChk < 8 || pkChk > 150)) continue;
    out.push({
      id: `${store.key}:${v.id}`,
      s: store.key,
      t: title,
      v: vt,
      c: colour,
      m: mat.base,
      f: mat.finish,
      d: parseDiameter(text),
      kg: w.kg,
      e: w.est ? 1 : 0,
      p: Math.round(price * 100) / 100,
      cp: cmp && cmp > price ? Math.round(cmp * 100) / 100 : null,
      pk: w.kg ? Math.round((price / w.kg) * 100) / 100 : null,
      a: v.available ? 1 : 0,
      r: /refill|no spool|spoolless|without spool|naked|minimal packaging|eco ?pack/i.test(text) ? 1 : 0,
      u: `${store.base}/products/${p.handle}?variant=${v.id}`,
      i: img ? img + (img.includes('?') ? '&' : '?') + 'width=160' : '',
    });
  }
  return out;
}

// Shopify Markets prices by visitor location, and GitHub's runners are in the US,
// so ask for the Australian market explicitly.
export function shopHeaders(store) {
  return {
    'user-agent': 'FilaOz/1.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)',
    accept: 'application/json',
    'accept-language': 'en-AU,en;q=0.8',
    cookie: 'localization=AU; cart_currency=AUD',
  };
}

// Refuse a feed that is not priced in the store's expected currency.
export async function checkShopCurrency(store, fetchImpl = fetch) {
  const res = await fetchImpl(`${store.base}/cart.js?country=${store.country || 'AU'}`, { headers: shopHeaders(store) });
  if (!res.ok) throw new Error(`currency check HTTP ${res.status}`);
  const j = await res.json();
  if (j.currency && j.currency !== store.currency) throw new Error(`store is pricing in ${j.currency}, expected ${store.currency}`);
  return j.currency;
}

export async function fetchShopify(store, { fetchImpl = fetch, maxPages = 30, log = console.log } = {}) {
  const products = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${store.base}/products.json?limit=250&page=${page}&country=${store.country || 'AU'}`;
    let res;
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await fetchImpl(url, {
        headers: shopHeaders(),
      });
      if (res.status !== 429 && res.status < 500) break;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
    if (!res.ok) throw new Error(`${store.key} page ${page}: HTTP ${res.status}`);
    const json = await res.json();
    const batch = json.products || [];
    products.push(...batch);
    log(`  ${store.key} page ${page}: ${batch.length} products`);
    if (batch.length < 250) break;
    await new Promise((r) => setTimeout(r, 600));
  }
  return products;
}
