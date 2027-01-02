// Shared helpers: fetching politely, and turning messy product titles into
// material, weight, colour, finish and price per kg.

export const UA = 'FilaOz/2.0 (personal price comparison; +https://github.com/elijahjohnsonaus-bot/filament)';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const round2 = (n) => Math.round(n * 100) / 100;

// A store that answers with a robot check is left alone: no retry, no way around it.
export class BlockedError extends Error {}
const CHALLENGE = /<title>\s*(?:Just a moment|Attention Required|Access Denied)|challenges\.cloudflare\.com|captcha-delivery|px-captcha/i;

export async function getText(url, { headers = {}, tries = 4, timeout = 40000, fetchImpl = fetch } = {}) {
  let last;
  for (let attempt = 0; attempt < tries; attempt++) {
    let res;
    try {
      res = await fetchImpl(url, {
        headers: { 'user-agent': UA, accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'accept-language': 'en-AU,en;q=0.8', ...headers },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      last = new Error(`${e.cause?.code || e.name || 'network error'} on ${new URL(url).host}`);
      await wait(1500 * (attempt + 1));
      continue;
    }
    const body = await res.text();
    if (res.ok) return body;
    if (CHALLENGE.test(body)) throw new BlockedError('the site asked for a robot check');
    last = new Error(`HTTP ${res.status}`);
    last.status = res.status;
    if (res.status !== 429 && res.status < 500) throw last;
    const ra = Number(res.headers.get('retry-after'));
    await wait(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : (res.status === 429 ? 30000 : 2500) * (attempt + 1), 90000));
  }
  throw last;
}
export const getJson = async (url, opt) => JSON.parse(await getText(url, opt));

// ---------------------------------------------------------------- what counts as filament

const ALWAYS_REJECT =
  /\b(printers?|nozzles?|hotends?|extruders?|dryers?|drying|dry ?box|polydryer|resins?|gift ?cards?|build ?plates?|enclosures?|lasers?|engravers?|scanners?|surcharge|swatch|swatches|modules?|antenna|sample set|glands?|adhesives?|winders?|spoolers?|speed loader|buffer|hardware kit|assembly kit|spool for|samples?|sampler|dust shoe|chargers?|batter(?:y|ies)|heaters?|filadryer|cleaner|cleaning|spindle|pellets?|granules?|masterbatch|regrind|silica|desiccant|connector|splicer|t-?shirt|sticker|print sheets?|powder-coated|G10)\b/i;
const SOFT_REJECT =
  /\b(spare|replacement|belts?|fans?|sensors?|cameras?|scrapers?|tweezers?|glue|spool holders?|ptfe|tubes?|cutters?|deburr|storage|bags?|labels?|lithophane|combo|pen|adapter|thermometer|hygrometer)\b/i;
const MATERIAL_STRONG = /\b((?:r|LW-?|HS-?|HT-?)?PLA|r?PETG|PCTG|ABS|ASA|TPU|PVA|HIPS|nylon)\b/i;
const MATERIAL_WORDS = /\b((?:r|LW-?|HS-?|HT-?)?PLA|r?PETG|PCTG|ABS|ASA|TPU|PA6?|PA12|PAHT|nylon|PC|PVA|HIPS|PET|PP|PPS|PEEK|PEI)\b/i;

// Part-filled spools, lucky dips, trade minimums and region-locked variants give wrong or unbuyable numbers.
export const NOT_BUYABLE =
  /discontinued|\b(?:EU|US|UK|USA|CA|NZ|canada|europe|america|japan)\s*(?:stock\s*)?(?:only|warehouse)\b|\bship(?:s|ping)?\s+to\s+(?:usa?|europe|canada|uk|japan)\b|\bfor\s+(?:usa|europe|canada|japan)\b|short spools?|(?:broken|cracked) spools?|\bdamaged\b|\d+\s?%\s*min|flash sale product bundle|clearance lot|\bB[- ]?grade\b|minimum order|\bMOQ\b|mystery|lucky ?box|blind ?box|random (?:materials?|filaments?)|pre-?order/i;

// Marketplace titles often say "3D Printer Filament" or "for 3D Printer"; those words describe
// the filament, so drop them before the reject checks. A real printer title still says "printer".
const PRINTER_PHRASE = /\b(?:for\s+)?(?:fdm\s+)?(?:3d\s+)?print(?:ers?|ing)?\s+(?=(?:\w+\s+)?filaments?\b)|\bfor\s+(?:most\s+|fdm\s+)*(?:3d\s+)?printers?\b/gi;

const REGION =
  'other countries|us|usa|u\\.s\\.|united states|america|eu|europe|uk|united kingdom|ca|canada|mx|mexico|jp|japan|de|germany|cn|china|hk|nz|new zealand|au|australia';
const REGION_SEG = new RegExp(`^(?:ships?(?:ping)?\\s+(?:to|from)\\s+)?(${REGION})(?:\\s+(?:warehouse|stock|only))?(?:\\s*\\([^)]*\\))?(?:\\s+to\\s+(?:${REGION}))?$`, 'i');
const IS_AU = /^(?:au|australia|other countries)$/i;

export function titleLooksFilament(rawTitle) {
  const title = String(rawTitle || '').replace(PRINTER_PHRASE, ' ');
  if (ALWAYS_REJECT.test(title) || SOFT_REJECT.test(title) || NOT_BUYABLE.test(title)) return false;
  if (!(/filament/i.test(title) || MATERIAL_STRONG.test(title))) return false;
  if (/\bspools?\b/i.test(title) && !MATERIAL_STRONG.test(title) && !/\d\s?kg/i.test(title)) return false;
  return true;
}

// ---------------------------------------------------------------- weight

const UNIT = '(kgs?|kilo(?:gram)?s?|g|gms?|grams?)';
const X = '(?:x|×|\\*)';
const toKg = (n, u) => Number(n) * (/^k/i.test(u) ? 1 : 0.001);
const WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12, twin: 2, triple: 3 };
const WEIGHT_RES = {
  countFirst: new RegExp(`(\\d+)\\s*${X}\\s*(\\d+(?:\\.\\d+)?)\\s*${UNIT}\\b`, 'i'),
  unitFirst: new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT}\\s*${X}\\s*(\\d+)\\b`, 'i'),
  plus: /\b(\d+(?:\.\d+)?)\s*kgs?\b[^|/+]{0,30}\+\s*(\d+(?:\.\d+)?)\s*kgs?\b/i, // "1KG with spool + 1KG refill"
  kg: /(\d+(?:\.\d+)?)\s*(?:kgs?|kilo(?:gram)?s?)\b/i,
  g: /\b(\d{2,4})\s*(?:g|gms?|grams?)\b/i,
};

export function parseWeight(texts, grams, defaultKg) {
  const t = texts.filter(Boolean).join(' | ').replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/,/g, ' ')
    .replace(/\b(two|three|four|five|six|eight|ten|twelve|twin|triple)(?=[\s-]+(?:pack|rolls?|spools?)\b)/gi, (w) => WORDS[w.toLowerCase()]);
  let unit = null;
  let count = 1;
  let m;

  if ((m = t.match(WEIGHT_RES.plus))) {
    unit = +m[1] + +m[2];
  } else if ((m = t.match(WEIGHT_RES.countFirst))) {
    count = +m[1];
    unit = toKg(m[2], m[3]);
  } else if ((m = t.match(WEIGHT_RES.unitFirst))) {
    unit = toKg(m[1], m[2]);
    count = +m[3];
  } else if ((m = t.match(WEIGHT_RES.kg))) {
    unit = +m[1];
  } else if ((m = t.match(WEIGHT_RES.g))) {
    unit = +m[1] / 1000;
  }

  if (unit === null || count === 1) {
    // Promo wording ("Buy 5, Get 1 Free, Add 6 rolls") is not the pack size.
    const tc = t.replace(/\b(?:buy|get|add|pay)\s+\d+[^|\]】)]*/gi, ' ');
    const c =
      tc.match(/\b(\d+)\s*[- ]?(?:rolls?|spools?|reels?)\b/i) ||
      tc.match(/\b(\d+)\s*[- ]?(?:pack|pcs|pieces)\b/i) ||
      tc.match(/\b(?:pack|bundle|box|case) of (\d+)\b/i) ||
      tc.match(/\b(\d+)\s*(?:x|×)\s*(?:rolls?|spools?)/i) ||
      tc.match(/\bx\s?(\d{1,2})\s*(?:$|\|)/i);
    if (c && +c[1] > 1 && +c[1] <= 100) count = +c[1];
    else if (/\bCMYK\b.*\b(?:bundle|pack|set)\b/i.test(t)) count = 4; // cyan, magenta, yellow and white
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
    } else if (defaultKg && !g) {
      unit = defaultKg;
      est = true;
    }
  }
  if (unit === null) return { kg: null, est: false };
  const kg = Math.round(unit * count * 1000) / 1000;
  if (kg <= 0 || kg > 120) return { kg: null, est: false };
  return { kg, est };
}

// The weight of one roll as the product's own description gives it ("Net weight: 0.75 kg"). Gross,
// shipping and empty-spool weights are not it, and neither is a "net" weight copied from the shipping one.
const STATED = '(\\d+(?:\\.\\d+)?)\\s*(kgs?|kilo(?:gram)?s?|g|gms?|grams?)\\b';
const NET_RES = [new RegExp(`\\bnet\\s+(?:filament\\s+)?(?:weight|wt)\\b[^0-9]{0,24}${STATED}`, 'gi'), new RegExp(`${STATED}\\s+(?:of\\s+)?net\\b`, 'gi'), new RegExp(`\\b(?:filament|material|spool|roll)\\s+weight\\b[^0-9]{0,24}${STATED}`, 'gi')];
const USUAL = [0.2, 0.25, 0.45, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 1, 1.1, 2, 2.5, 3, 4, 4.5, 5, 8, 10];
export function statedKg(html, grams = 0) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').replace(/\b(?:empty|gross|shipping|packaged?|total)\s+(?:\w+\s+){0,2}(?:weight|wt)\b(?:(?!\bnet\b)[^0-9]){0,24}\d+(?:\.\d+)?\s*(?:kgs?|g|grams?)\b/gi, ' ');
  const ok = (kg) => kg >= 0.2 && kg <= 10 && (USUAL.includes(kg) || (grams ? Math.abs(kg * 1000 - grams) >= 30 : kg < 1.2));
  for (const re of NET_RES) {
    const found = [...new Set([...t.matchAll(re)].map((m) => round2(toKg(m[1], m[2]) * 1000) / 1000).filter(ok))];
    if (found.length === 1) return found[0];
    if (found.length > 1) return null; // several sizes on one page, no telling which
  }
  const any = [...new Set([...t.matchAll(new RegExp(`(?<![\\d.])${STATED}`, 'gi'))].map((m) => toKg(m[1], m[2])).filter((kg) => ok(kg) && USUAL.includes(kg)))];
  return any.length === 1 && any[0] <= (grams ? 5 : 1.1) ? any[0] : null;
}

// The big brands only sell their everyday materials by the kilo. Used when a shop gives no weight at all.
const KILO_BRANDS = new Set(['Bambu Lab', 'ELEGOO', 'Creality', 'SUNLU', 'eSUN', 'Anycubic', 'Flashforge', 'QIDI', 'Snapmaker', 'JAYO', 'Geeetech', 'Kingroon']);
export const sellsByTheKilo = (brand, base, finish) => KILO_BRANDS.has(brand) && /^(?:PLA|PETG|ABS|ASA)$/.test(base) && !finish.some((f) => /fibre|Lightweight/.test(f));

// ---------------------------------------------------------------- material, finish, diameter, brand

export function baseMaterial(text) {
  if (/\b(?:poly)?support\s+(?:for|material|filament)\b|\bbreakaway\b/i.test(text)) return 'Support';
  if (/\bPCTG\b/i.test(text)) return 'PCTG';
  if (/\br?PETG\b/i.test(text)) return 'PETG';
  if (/\bASA\b/i.test(text)) return 'ASA';
  if (/\bABS\b/i.test(text)) return 'ABS';
  if (/\bTPU\d*[A-Z]?\b|\bTPE\b|\bPEBA\b/i.test(text) || (/\bflex(?:ible)?\b/i.test(text) && !/\bPLA\b/i.test(text))) return 'TPU';
  if (/\b(?:PA|PPA)\d*(?:CF|GF)?\b|nylon|PAHT/i.test(text)) return 'Nylon';
  if (/\bPC(?:CF|GF)?\b|polycarbonate/i.test(text)) return 'PC';
  if (/\bPVA\b/i.test(text)) return 'PVA';
  if (/\bHIPS\b/i.test(text)) return 'HIPS';
  if (/\bPET\b/i.test(text)) return 'PET';
  if (/\b(?:r|LW-?|HS-?|HT-?)?PLA\b/i.test(text)) return 'PLA';
  return 'Other';
}

const FINISH = [
  ['Silk', /\bsilk\b/i],
  ['Matte', /\bmatte?\b/i],
  ['PLA+', /\bPLA\s?(?:\+|plus\b|pro\b)/i],
  ['High speed', /high[- ]speed|\bHS\b|\bHF\b|\brapid(?:o)?\b|snapspeed|hyper\b|polysonic/i],
  ['Carbon fibre', /\b(?:[a-z]?|P[AC]\d*)CF\d*\b|\bcarbon\b/i],
  ['Glass fibre', /\bGF\d*\b|glass fib/i],
  ['Multicolour', /rainbow|multi-?colou?r|gradient|dual[- ](?:colou?r|silk|matte)|tri(?:ple)?[- ](?:colou?r|silk|matte)|two-tone|\bmagic\b|\bchroma\b|nebula/i],
  ['Glow', /\bglow|luminous|noctilucent/i],
  ['Wood', /\bwood\b/i],
  ['Marble', /\bmarble\b|granite|\bstone\b|\brock\b/i],
  ['Metallic', /\bmetal(?:lic)?\b/i],
  ['Sparkle', /sparkle|galaxy|glitter|twinkl|starlight|stardust|celestial/i],
  ['Translucent', /\bclear\b|transparent|translucent|crystal/i],
  ['Lightweight', /\bLW\b|\baero\b|light ?weight|foaming/i],
  ['High temp', /\bHT(?:-?PLA)?\b|high[- ]temp/i],
  ['Tough', /\btough\b/i],
  ['Recycled', /recycled|\brPLA\b|\brPETG\b/i],
];
export const finishesOf = (text) => FINISH.filter(([, re]) => re.test(text)).map(([n]) => n);

// Kept for market.mjs, which works from one line of text.
export const parseMaterial = (text) => ({ base: baseMaterial(text), finish: finishesOf(text) });

export function parseDiameter(text) {
  const t = String(text || '').replace(/\bnot\s+(?:1\.75|2\.85)\s*mm/gi, ' ');
  const big = /(?<![\d.])(?:2\.85(?!\d)|3(?:\.00?)?\s?mm\b)/i.test(t);
  const small = /(?<![\d.])1\.75(?!\d)/.test(t);
  if (big && small) return null;
  return big ? 2.85 : small ? 1.75 : null;
}

const BRANDS = [
  ['Bambu Lab', /\bbambu(?:\s?lab)?\b/i], ['Creality', /\bcreality\b|\bhyper (?:series )?pla\b|\bender[- ]pla\b|\bsoleyin\b/i], ['SUNLU', /\bsunlu\b/i], ['eSUN', /\besun\b/i],
  ['Polymaker', /\bpolymaker\b|\bpolyterra\b|\bpolylite\b|\bpanchroma\b|\bpolysonic\b|\bpolymax\b|\bpolyflex\b|\bfiberon\b/i], ['ELEGOO', /\belegoo\b/i], ['JAYO', /\bjayo\b/i],
  ['Anycubic', /\banycubic\b/i], ['Flashforge', /\bflashforge\b/i], ['Kingroon', /\bkingroon\b/i], ['Geeetech', /\bgeeetech\b/i], ['QIDI', /\bqidi\b/i],
  ['Snapmaker', /\bsnapmaker\b|\bsnapspeed\b/i], ['Prusament', /\bprusa(?:ment)?\b/i], ['Protopasta', /\bproto-?pasta\b/i], ['UltiMaker', /\bulti ?maker\b|\bmakerbot\b/i], ['3DXTech', /\b3dxtech\b/i],
  ['BIQU', /\bbiqu\b/i], ['Filaform', /\bfilaform\b/i], ['X3D', /\bx3d\b/i], ['Siddament', /\bsiddament\b/i], ['DREMC', /\bdremc\b/i], ['Overture', /\boverture\b/i], ['CC3D', /\bcc3d\b/i],
  ['UP Fila', /\bup fila\b|\btiertime\b/i], ['Spidermaker', /\bspidermaker\b/i], ['Phaser3D', /\bphaser ?3d\b/i], ['Inslogic', /\binslogic\b/i], ['Slic3D', /\bslic3d\b/i], ['Toksen', /\btoksen\b/i],
  ['Fashion3D', /\bfashion3d\b/i], ['FilamentHub', /\bfilamenthub\b/i], ['Rising Sun', /\brising sun\b/i], ['LDO', /\bLDO\b/], ['Ambrosia', /\bambrosia\b/i], ['Cookiecad', /\bcookiecad\b/i], ['BASF', /\bbasf\b|\bultrafuse\b/i], ['Taulman', /\btaulman\b/i], ['igus', /\bigus\b/i],
  ['CNTRL P', /\bcntrl ?p\b/i], ['Kexcelled', /\bkexcelled\b/i], ['AMOLEN', /\bamolen\b/i], ['ERYONE', /\beryone\b/i], ['TINMORRY', /\btinmorry\b/i], ['ZIRO', /\bziro\b/i], ['Voxelab', /\bvoxelab\b/i], ['iSANMATE', /\bisanmate\b/i], ['TECBEARS', /\btecbears\b/i], ['HATCHBOX', /\bhatchbox\b/i],
  ['Sovol', /\bsovol\b/i], ['R3D', /\br3d\b/i], ['GIANTARM', /\bgiantarm\b/i], ['Filament Works', /\bfilament works\b/i], ['Aurarum', /\baurarum\b/i], ['FormFutura', /\bformfutura\b/i], ['Fillamentum', /\bfillamentum\b/i], ['colorFabb', /\bcolorfabb\b/i], ['Tronxy', /\btronxy\b/i],
];
export function brandOf(title, vendor = '', fallback = '') {
  for (const s of [title, vendor]) for (const [name, re] of BRANDS) if (re.test(s || '')) return name;
  return fallback || '';
}

// ---------------------------------------------------------------- names

// Same spelling everywhere: "Bambu PLA Basic", "GEEETECH PLA" and "PLA Fashion3d" become "Bambu Lab PLA Basic", "Geeetech PLA" and "Fashion3D PLA".
const SPELL = [
  ['Bambu Lab', 'bambu(?:\\s?lab)?'], ['Prusament', '(?:prusa\\s+)?prusament'], ['3DXTech', '3dxtech'], ...['Creality', 'SUNLU', 'eSUN', 'Polymaker', 'ELEGOO', 'JAYO', 'Anycubic', 'Flashforge', 'Kingroon', 'Geeetech', 'QIDI', 'Snapmaker', 'Protopasta', 'BIQU', 'Filaform',
    'Siddament', 'DREMC', 'Spidermaker', 'Inslogic', 'Fashion3D', 'FilamentHub', 'Rising Sun FPV', 'UltiMaker', 'MakerBot'].map((n) => [n, n.toLowerCase().replace(/\s/g, '\\s')]),
].map(([name, re]) => [name, new RegExp(`^${re}(?=[\\s-]|$)[\\s,-]*`, 'i'), new RegExp(`^(.+?)\\s+${re}$`, 'i')]);
export function spellBrand(title) {
  for (const [name, first, last] of SPELL) {
    if (first.test(title)) { const rest = title.replace(first, ''); return rest ? `${name} ${rest}` : title; }
    const m = title.match(last);
    if (m) return `${name} ${m[1]}`;
  }
  return title;
}
// Ranges known well enough by their own name.
const OWN_NAME = /\b(?:polyterra|polylite|panchroma|polysonic|polymax|polyflex|polycast|polysupport|fiberon|makerbot|prusa|tiertime|up fila|snapspeed|bambu|ultrafuse)\b/i;
// "PLA Basic" from ELEGOO's own store reads better as "ELEGOO PLA Basic".
export function withBrand(title, brand) {
  if (!brand || title.toLowerCase().includes(brand.toLowerCase()) || OWN_NAME.test(title)) return spellBrand(title);
  return `${brand} ${title}`;
}

const cleanOption = (x) => String(x).replace(/^(plastic|cardboard)$/i, '$1 spool').replace(/\b(?:filament\s+)?with(?:\s+a)? spool\b|^refill$|^(?:no|without) spool$|^regular spool$/gi, ' ').replace(/\s*\|\s*(?=\||$)/g, ' ').replace(/\s+/g, ' ').trim();

export function cleanColour(raw) {
  return String(raw || '')
    .replace(/^#/, '')
    .replace(/\s*\((?:HEX|Pantone)\b[^)]*\)?/gi, '')
    .replace(/\bHEX(?:\s*code)?\b.*$/i, '')
    .replace(/\(\s*#?[0-9a-f]{6}(?:\s*\+\s*#?[0-9a-f]{6})*\s*\)/gi, '')
    .replace(/\(\s*\d{4,6}(?:[\s,/&+]+\d{4,6})*\s*\)/g, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:kgs?|g|gms?|grams?|mm)\b(?:\/roll)?/gi, '')
    .replace(/\(?\bRFID\b(?:\s+starry)?\)?|\$\s?\d+(?:\.\d+)?\s*\/\s*roll/gi, '')
    .replace(/\b(?:filament\s+)?with(?:out)? spool\b|\brefill\b|\bbamu?lab\b/gi, '')
    .replace(/\b(\w+) \1\b/gi, '$1')
    .replace(/(?<=[a-z])\s*\*\s*(\d{1,2})\b(?:\s*\+\s*(?=[a-z]))?/gi, (m, n) => ` ×${n}${/\+/.test(m) ? ', ' : ''}`) // "White*5+Black*5"
    .replace(/\bgray\b/gi, 'Grey')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:PLA|PETG|ABS|ASA|TPU|PCTG)\+?\s+)+(?=\S)/i, '')
    .replace(/(?<=\S)(?:\s+(?:PLA|PETG|ABS|ASA|TPU|PCTG)\+?)+(?:\s+V\d)?$/i, '')
    .replace(/^[\s|,/-]+|[\s|,/-]+$/g, '')
    .trim()
    .replace(/^(?=.*[a-z]{2})[^A-Z]+$|^[A-Z ]{4,}$/, (t) => t.toLowerCase().replace(/(^|[\s/+&(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()))
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

// The card already shows weight, diameter and store, so drop them (and sales noise) from the name.
export function cleanTitle(raw) {
  const t = String(raw || '').replace(/（/g, ' (').replace(/）/g, ') ')
    .replace(/\bbamulab\b/gi, 'Bambu Lab')
    .replace(/\bfilament works\b/gi, 'FilamentWorks')
    .replace(/["“”]?\s*\b(?:NOT?\s+)?AMS\s+Compatible\b\s*["“”]?|["“”]/gi, ' ')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
    .replace(/[\[【][^\]】]*[\]】]/g, ' ')
    .replace(/\(\s*(?:formerly|aka|eol|rfid|new formula|20\d\d)[^)]*\)/gi, ' ')
    .replace(/\(\s*(?:refill|(?:with )?spool)[^)]*\)|\bwith(?: bambu reusable)? spool\b/gi, ' ')
    .replace(/\bEOL\b|\bRFID\b|\bx\s?\d{1,2}$|\bdeals?\b|\bre-filament\b|\bpackage\b/gi, ' ')
    .replace(/\(\s*\$[\d.]+\s*\/?\s*(?:roll|kg|spool)?\s*\)|\$\s?[\d.]+\s*\/\s*(?:roll|kg|spool)\b/gi, ' ')
    .replace(/\b(?:smooth printing|free (?:post(?:age)?|shipping)|fast (?:post(?:age)?|shipping|dispatch)|(?:au|aus|aussie|australian|local) (?:stock|seller)|consumables?|for artistic projects(?: au)?|(?:no[- ])?tangle(?:[- ]free)?|neat(?:ly)?(?: w(?:ou|i)nd(?:ing)?)?|spool-free|vacuum(?:[- ](?:sealed|packed))?|(?:high|premium|top|best) quality|best (?:seller|price)|bundle spools?|bulk pack)\b/gi, ' ')
    .replace(/[（(][^()（）]*(?:,[^()（）]*){2,}[)）]/g, ' ')
    .replace(/\b\d+\s*[-–]\s*\d+\s*kgs?\b/gi, ' ')
    .replace(/\b3D\s+(?=filament)/gi, ' ')
    .replace(/\b3D\s*-?\s*P(?:rint(?:er|ing)?|irnt)\b/gi, ' ')
    .replace(/\bfilaments?\b/gi, ' ')
    .replace(/[™®©]/g, '')
    .replace(/[(,]?\s*(?:accuracy\s*)?(?:±|\+\s*\/?\s*-)\s*[\d.]+\s*mm\b(?:\s*(?:accuracy|tolerance))?\s*\)?/gi, ' ')
    .replace(/,\s*spool\b/gi, ' ')
    .replace(/[(,-]?\s*\b(?:\d{1,2}|two|three|four|five|six|eight|ten|twelve)[\s-]*(?:rolls?|spools?|packs?)\b(?:\s*(?:bundle|pack|box|deal)\b)?(?:\s*\d{1,2}\b(?!\s*[x×*]))?\s*\)?/gi, ' ')
    .replace(/\b(?:1\.75|2\.85)\s*(?:mm\b)?(?:\s*±\s*[\d.]+\s*mm)?/gi, ' ')
    .replace(/(?:\b\d+\s*[x×*]\s*)?\b\d+(?:\.\d+)?\s*(?:kgs?|lbs?|gms?|grams?|(?<=\d{2,4}\s?)g)\b(?:\/(?:roll|spool))?(?:\s*[x×*]\s*\d+\b)?/gi, ' ')
    .replace(/\b(\w{3,}) \1\b/gi, '$1')
    .replace(/\(\s*[,/&-]\s*/g, '(')
    .replace(/\(\s*(?:[x×*]\s*\d*)?\s*\)/g, ' ')
    .replace(/\s+([,)])/g, '$1')
    .replace(/\s*[-–|,/&]\s*(?=[-–|,/&]|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—|,/&]+|[\s\-–—×|,/&(]+$/g, '')
    .replace(/^([^(]*)\)$/, '$1')
    .replace(/(?<=\S)(?:[\s,]+(?:spool|roll|two|three|four|five|six|eight|ten|twelve|3d|for(?:\s+(?:3d\s+)?printing)?))+$/i, '')
    .replace('FilamentWorks', 'Filament Works')
    .trim();
  return t.length >= 3 ? t : String(raw || '').trim();
}

// Plenty of shops list every colour as its own product ("Matte Deep Violet PLA V2"). Split those names
// into the product line ("Matte PLA V2") and the colour ("Deep Violet") so colours share one card.
const LINE_WORD = new RegExp(
  '^(?:' + [
    '(?:r|hs-?|ht-?|lw-?)?pla', 'r?petg', 'pctg', 'abs', 'asa', 'tpu\\d*[a-z]?', 'tpe', 'pa\\d*', 'ppa', 'paht', 'e?pa', 'nylon', 'pc', 'pva', 'hips', 'pet', 'pp', 'peba', 'pvb', 'polycarbonate', 'polypropylene',
    'silk', 'matte?', 'plus', 'pro', 'basic', 'standard', 'classic', 'high', 'speed', 'hs', 'hf', 'hyper', 'rapido?', 'cf\\d*', 'gf\\d*', 'rcf\\d*', 'carbon', 'fib(?:er|re)', 'glass', 'glow', 'luminous', 'wood', 'marble',
    'metal(?:lic)?', 'sparkle', 'glitter', 'twinkl\\w*', 'translucent', 'transparent', 'clear', 'crystal', 'lw', 'lightweight', 'weight', 'aero', 'foaming', 'super(?:-\\w+)?', 'tough', 'snapspeed', 'package', 'strong', 'ht', 'temp', 'temperature', 'heat', 'resistant', 'reusable', 'starter', 'new', 'special',
    'recycled', 'eco', 'economy', 'premium', 'original', 'rainbow', 'gradient', 'multi\\w*', 'dual\\w*', 'tri', 'triple', 'tri-?colou?r', 'quad', 'colou?rs?', 'mixed', 'opaque', 'composite', 'filled', '\\w+-filled', 'conductive', 'flex\\w*',
    'v\\d+(?:\\.\\d+)?', '\\d+(?:\\.\\d+)?', 'series', 'edition', 'refills?', 'spools?', 'spool-?less', 'with', 'without', 'no', 'not', 'rolls?', 'box', 'packs?', 'bundles?', 'kit', 'set', 'deals?', 'ams', 'compatible', 'raw', 'naked',
    'x\\d+', '\\d+x', '\\d{2}[ad]', 'two', 'three', 'four', 'five', 'six', 'eight', 'ten', 'twelve', 'twin', 'for', 'and', 'the', 'of', 'in', 'by', 'from', 'to', 'most', 'fdm', 'australian', 'made', 'cntrl', 'p', 'meltmiser', 'reprap', 'low', 'warp', 'static',
    'dissipative', 'esd', 'impact', 'modified', 'flame', 'retardant', 'printing', 'printer', 'ordinary', 'neat', 'winding', 'fast', 'bulk', 'large', 'x{1,2}l', 'roll', 'value', 'economy', 'ender', 'cr', 'ld', 'up', 'fila', 'lab', 'strength', 'soleyin', 'ultra', 'works', 'filaments?',
  ].join('|') + ')$', 'i');
const BRAND_WORD = /^(?:bambu(?:lab)?|creality|sunlu|esun|polymaker|poly(?:terra|lite|sonic|max|flex|wood|smooth|cast|support|mide|dissolve)|panchroma|fiberon|elegoo|jayo|anycubic|flashforge|kingroon|geeetech|qidi|snapmaker|prusa(?:ment)?|ultimaker|makerbot|3dxtech|biqu|filaform|x3d|siddament|dremc|overture|cc3d|tiertime|spidermaker|phaser3d|inslogic|slic3d|toksen|jamg|he|buddy3d|filamenthub|fashion3d|extruded)$/i;
const isLineToken = (tok) => {
  const w = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+]+$/gu, '').replace(/\+$/, '');
  if (!w) return true;
  if (LINE_WORD.test(w) || BRAND_WORD.test(w)) return true;
  // "PETG-rCF08", "PLA/PLA+", "ASA-CF"
  if (/[-/]/.test(w) && w.split(/[-/]/).every((x) => !x || LINE_WORD.test(x) || BRAND_WORD.test(x))) return true;
  return /[-/]/.test(w) && w.split(/[-/]/).some((x) => /^(?:r?pla|r?petg|pctg|abs|asa|tpu|pa\d*|pc|cf\d*|gf\d*|rcf\d*)\+?$/i.test(x));
};

export function splitLine(cleaned, base) {
  const held = [];
  const hold = (re, text, asColour) => text.replace(re, (m) => { held.push([m, asColour]); return ` \u0001${held.length - 1} `; });
  let t = cleaned.replace(/\bgun[\s-]?metal\b/gi, 'Gunmetal').replace(/\blight\s+weight\b/gi, 'Lightweight').replace(/\(?\b(?=[0-9a-f]*\d)[0-9a-f]{6}\b\)?/gi, ' ');
  // Words that usually describe the line but here are part of a colour, and the other way round.
  t = hold(/\b(?:bambu green|carbon black|wood colou?r|metallic (?:dark |light )?(?:blue|green|red|grey|gray|gold|silver|purple|black|bronze|copper)|glass blue)\b/gi, t, true);
  t = hold(/(?<=\bPLA )pure\b|\bstardust(?= (?:gr[ae]y|green|pink|purple|blue|black|white|red|gold)\b)/gi, t, false);
  const keep = [];
  const col = [];
  for (const raw of t.split(/\s+/)) {
    const h = raw.match(/^[^\u0001]*\u0001(\d+)/);
    if (h) { (held[h[1]][1] ? col : keep).push(held[h[1]][0]); continue; }
    (isLineToken(raw) ? keep : col).push(raw);
  }
  let colour = col.join(' ').replace(/[()\[\]|]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–,/&]+|[\s\-–,/&]+$/g, '').trim();
  let line = keep.filter((x) => !/^[-–|,/&()]+$/.test(x)).join(' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if ((line.match(/\(/g) || []).length !== (line.match(/\)/g) || []).length) line = line.replace(/[()]/g, ''); // half of a pair went with the colour
  if (!colour) {
    const m = cleaned.match(/\b(clear|transparent|translucent|natural|rainbow|galaxy)\b/i);
    colour = m ? m[1] : '';
  }
  if (!MATERIAL_WORDS.test(line)) line = base && base !== 'Other' ? [line, base].filter(Boolean).join(' ') : cleaned;
  const had = new Set();
  line = line.split(' ').filter((w) => { const k = w.toLowerCase(); if (k.length > 2 && had.has(k)) return false; had.add(k); return true; }).join(' ');
  return { line: line || cleaned, colour: colour.length > 60 ? colour.slice(0, 57) + '…' : colour };
}

// ---------------------------------------------------------------- Shopify products -> flat rows

const isColourOpt = (o) => /colou?r|颜色|shade/i.test(o?.name || '');
const isWeightish = (s) => /^\s*(?:\d+\s*[x×*]\s*)?\d+(?:\.\d+)?\s*(?:kgs?|g|grams?)\b|\b(?:rolls?|spools?|pack)\b/i.test(s);
const isSizeOnly = (s) => /^default title$/i.test(s) || !String(s).replace(/(?<![\d.])(?:1\.75|2\.85|3\.0)\s*(?:mm\b)?|(?:\b\d+\s*[x×*]\s*)?\b\d+(?:\.\d+)?\s*(?:kgs?|g|gms?|grams?|lbs?)\b(?:\/(?:roll|spool))?(?:\s*[x×*]\s*\d+\s*(?:rolls?|spools?|packs?)?)?|\b\d+\s*(?:rolls?|spools?|packs?)\b|[\s,/|()-]+/gi, '');

// "2 × PLA Black + 1 × PLA White" as [[2, 'PLA Black'], [1, 'PLA White']], or null.
const kitOf = (t) => { const bits = t.split(/\s+\+\s+/).map((x) => x.match(/^\s*(\d{1,2})\s*[×x]\s+(\S.*)$/i)); return bits.every(Boolean) ? bits.map((m) => [+m[1], m[2]]) : null; };

export function normaliseProduct(store, p) {
  const type = p.product_type || '';
  const tags = Array.isArray(p.tags) ? p.tags.join(' ') : String(p.tags || '');
  const rawTitle = String(p.title || '').replace(/\s+/g, ' ').trim();
  const title = rawTitle.replace(PRINTER_PHRASE, ' ').replace(/\s+/g, ' ').trim();

  const typedFilament = /filament/i.test(type) || store.allFilament;
  if (ALWAYS_REJECT.test(title) || (ALWAYS_REJECT.test(type) && !/filament/i.test(type))) return [];
  if (!typedFilament && SOFT_REJECT.test(title)) return [];
  if (NOT_BUYABLE.test(title)) return [];
  const looksFilament =
    typedFilament || /filament/i.test(tags) || /filament/i.test(rawTitle) || MATERIAL_STRONG.test(title) ||
    (MATERIAL_WORDS.test(title) && /(1\.75|2\.85|\d\s?kg|\bspool|\broll|-(CF|GF)\b)/i.test(title)) ||
    /^(PC|PA\d*|PET|PPS|PAHT|PC-\w+)(?:CF|GF)?(-\w+)*\b/i.test(title);
  if (!looksFilament) return [];
  // A bare spool (no material, no weight) is hardware, not filament.
  if (/\bspools?\b/i.test(title) && !MATERIAL_STRONG.test(title) && !/\d\s?kg/i.test(title)) return [];
  if (/printer/i.test(type) && !/filament/i.test(type + ' ' + rawTitle + ' ' + tags) && !MATERIAL_STRONG.test(title)) return [];

  const opts = p.options || [];
  const colourIdx = opts.findIndex(isColourOpt);
  const titleBase = baseMaterial(title);
  const fx = store.fx || 1;
  let stated = null;
  const least = Math.min(20, +(String(p.body_html || '').replace(/<[^>]+>/g, ' ').match(/\bminimum order(?: quantity)?\s*(?:is|of|:)?\s*(\d+)\s*(?:rolls?|spools?)\b/i)?.[1] || 1)); // a store that won't sell one
  const several = new Set((rawTitle.match(/\b(?:PLA|PETG|ABS|ASA|TPU|PCTG)\b/gi) || []).map((x) => x.toUpperCase())).size > 1;
  const kits = (p.variants || []).length > 8 && p.variants.some((v) => / \+ /.test(v.title) && kitOf(v.title)); // a pack that lists every mix of rolls
  const dash = store.dashColour && rawTitle.match(/^(.+?) - (?:(matte|transparent|translucent) )?(.+)$/i); // "Essential PETG - Transparent Yellow"
  const out = [];
  for (const v of p.variants || []) {
    const price = parseFloat(v.price) * fx;
    if (!isFinite(price) || price <= 0) continue;
    const vt = v.title && !/^default title$/i.test(v.title) ? v.title.replace(/^#/, '') : '';
    if (NOT_BUYABLE.test(vt) || ALWAYS_REJECT.test(vt.replace(PRINTER_PHRASE, ' '))) continue;
    if (kits) {
      // One card per material, for the packs that are all the same one.
      const kit = kitOf(vt) || [];
      const of = [...new Set(kit.map((x) => baseMaterial(x[1])))];
      if (of.length !== 1 || of[0] === 'Other') continue;
      const brand = brandOf(rawTitle, p.vendor, store.brand || '');
      const row = makeRow({ store, title: withBrand(`${of[0]} ${cleanTitle(rawTitle)}`, brand), colour: 'Mix your own colours', base: of[0], d: parseDiameter(rawTitle) ?? store.diameter ?? null, kg: kit.reduce((n, x) => n + x[0], 0) * (store.rollKg || 1), est: !store.rollKg, price,
        was: parseFloat(v.compare_at_price) * fx > price ? parseFloat(v.compare_at_price) * fx : null, avail: Boolean(v.available), url: v.url || `${store.base}/products/${p.handle}?variant=${v.id}`, img: p.images?.[0]?.src || p.image || '', brand });
      if (row) out.push(row);
      continue;
    }

    // Work option by option where the feed names them; fall back to splitting the variant title.
    let parts = opts.length ? opts.map((o, i) => ({ name: o.name || '', value: v['option' + (i + 1)] ?? '', colour: i === colourIdx })) : [];
    if (!parts.some((x) => x.value)) parts = vt ? vt.split(/\s+\/\s+/).map((value) => ({ name: '', value, colour: false })) : [];
    parts = parts.filter((x) => x.value && !/^default title$/i.test(x.value));

    // Some brand stores split each spool by warehouse ("US / 1KG / Red", "Ship to Australia / ...").
    // Keep only the Australian one, and drop the region from the name.
    const regions = parts.map((x) => String(x.value).trim().match(REGION_SEG)).filter(Boolean);
    if (regions.length && !regions.some((m) => IS_AU.test(m[1]))) continue;
    parts = parts.filter((x) => !REGION_SEG.test(String(x.value).trim()));

    const picked = String(parts.find((x) => x.colour && !isWeightish(x.value))?.value ?? '');
    const inColour = several && MATERIAL_STRONG.test(picked); // "PETG Black" as a colour, in a listing that covers several materials
    let colour = cleanColour(picked);
    let rest = parts.filter((x) => !(x.colour && !isWeightish(x.value)) && !isSizeOnly(x.value)).map((x) => String(x.value).trim());
    // "PLA+ 1KG | Lemon Yellow": the last part of a piped option is the colour.
    if (!colour) {
      const piped = rest.findIndex((x) => /\|/.test(x));
      if (piped >= 0) {
        const bits = rest[piped].split('|').map((x) => x.trim());
        const tail = bits[bits.length - 1];
        if (tail && tail.length < 50 && !isWeightish(tail)) { colour = cleanColour(tail); rest[piped] = bits.slice(0, -1).join(' | '); }
      } else if (rest.length === 1 && !isWeightish(rest[0]) && !MATERIAL_STRONG.test(rest[0]) && !/spool|refill|cardboard|plastic/i.test(rest[0])) {
        colour = cleanColour(rest[0]);
        rest = [];
      }
    }

    let w = parseWeight([vt, rawTitle], v.grams, store.defaultKg);
    if (w.est || !w.kg) w = parseWeight([vt, rawTitle, / \+ /.test(v.sku) ? '' : v.sku], v.grams, store.defaultKg); // its stock code may say. One with plusses lists what's in a kit
    if (w.est || !w.kg) {
      const unit = (stated ??= [statedKg(p.body_html, v.grams)])[0];
      const n = parseWeight([vt, rawTitle].map((x) => `${x} 1kg each`), 0).kg || 1; // how many rolls the name mentions
      if (unit && (!v.grams || unit * n * 1000 <= v.grams * 1.05)) w = { kg: Math.round(unit * n * 1000) / 1000, est: false };
      else if (w.est && store.rollKg && Math.abs(w.kg - store.rollKg * n) < 0.01) w = { ...w, est: false }; // its pages say so, its feed doesn't
      else if (w.est && w.kg === n && /\bultimaker\b/i.test(rawTitle)) w = { kg: 0.75 * n, est: true }; // UltiMaker rolls are 750 g
    }
    if (store.packs?.[p.handle]) w = { kg: store.packs[p.handle], est: false }; // only its description says how many are in the box
    // "Pick any 10 rolls" bundles list every mix of colours as its own variant. One card is enough.
    const mix = w.kg >= 2 && parts.length >= 2 && (p.variants || []).length > 8 && !parts.some((x) => isWeightish(x.value) || MATERIAL_STRONG.test(x.value));
    if (mix) { rest = []; colour = 'Mix your own colours'; }
    let base = baseMaterial(rest.join(' '));
    if (inColour && base === 'Other') base = baseMaterial(picked);
    if (base === 'Other' || base === 'Support') base = titleBase !== 'Other' ? titleBase : baseMaterial(vt);
    if (base === 'Other') base = baseMaterial(`${type} ${tags}`);
    const d = parseDiameter(vt) ?? parseDiameter(rawTitle) ?? store.diameter ?? null;
    const cmp = v.compare_at_price ? parseFloat(v.compare_at_price) * fx : null;
    const brand = brandOf(rawTitle, p.vendor, store.brand || (store.vendorAlias?.[p.vendor] ?? ''));
    let name = cleanTitle(rawTitle);
    const restMat = rest.find((x) => MATERIAL_STRONG.test(x));
    if (restMat && (several || titleBase === 'Other')) {
      // One listing covering every material: name the card after the option that was picked.
      const [line, ...more] = restMat.split(/\s+[—–]\s+|\s*\|\s*/).filter((x) => x && !/^regular spool$/i.test(x));
      const made = cleanTitle(line);
      name = [brandOf(made) === brand ? '' : brand || store.brand || '', made].filter(Boolean).join(' ');
      if (!colour && more.length) colour = cleanColour(more.join(' '));
      rest = rest.filter((x) => x !== restMat && !/^FDM deals?$/i.test(x));
      if (!colour && / - /.test(name)) ({ line: name, colour } = splitLine(name, base));
    } else if (inColour) {
      const own = splitLine(cleanTitle(picked), base);
      name = [brandOf(own.line) === brand ? '' : brand || store.brand || '', own.line].filter(Boolean).join(' ');
      colour = cleanColour(own.colour) || colour;
    } else if (!colour && dash) {
      name = cleanTitle([dash[1], dash[2]].filter(Boolean).join(' '));
      colour = cleanColour(dash[3]);
    } else if (!colour && base !== 'Support' && !/\bbundle\b/i.test(name)) {
      ({ line: name, colour } = splitLine(name, base));
    }
    const img = v.featured_image?.src || p.images?.[0]?.src || p.image || '';
    const finish = finishesOf([(restMat && (several || titleBase === 'Other')) || inColour ? name : title, ...rest].join(' '));
    if ((!w.kg || (w.est && w.kg === 0.5)) && !/\b(?:bundle|pack|set|combo|box)\b/i.test(`${rawTitle} ${vt}`) && sellsByTheKilo(brand, base, finish)) w = { kg: 1, est: true };
    const refill = /\brefill|no[- ]spool|spool-?less|without spool|re-filament|naked|minimal packaging|eco ?pack|cardboard core/i.test(`${rawTitle} ${vt}`);
    // The card says these itself, so they don't need repeating in every name.
    if (refill) name = name.replace(/(?<=\S)\s+refills?(?:\s+pack)?$/i, '');
    for (const [f, re] of [['Matte', /^matte?\s+(?=\S)/i], ['Silk', /^silk\s+(?=\S)/i], ['Translucent', /^(?:translucent|transparent)\s+(?=\S)/i], ['Sparkle', /^sparkle\s+(?=\S)/i]]) if (finish.includes(f)) colour = colour.replace(re, '');
    const row = makeRow({
      store, title: withBrand(name, brand), rest: rest.map((x) => cleanOption(x)).filter(Boolean), colour, base,
      finish, d, kg: least > 1 && w.kg ? round2(w.kg * least) : w.kg, est: w.est, price: price * least,
      was: cmp && cmp > price ? cmp * least : null,
      note: least > 1 ? `Buy ${least}+ rolls` : '',
      avail: Boolean(v.available),
      refill,
      url: v.url || `${store.base}/products/${p.handle}?variant=${v.id}`,
      img, brand, steps: p.steps,
    });
    if (row) out.push(row);
  }
  return out;
}

export const MAX_PACK_KG = 30;
// How many rolls somebody can ask the app about. Four rolls of a 1 kg product is four packs, of a 5 kg pack it's one.
export const ROLLS = [1, 2, 4, 10];
export const packsFor = (kg, rolls) => (kg > 1.5 ? Math.max(1, Math.round(rolls / kg)) : rolls);
// "Buy 2, save 10%. Buy 8, save 25%" as the part that comes off for each of those: [[2, 0.1], [8, 0.25]] -> [0, 0.1, 0.1, 0.25]
export const cutsFrom = (steps, kg) => ROLLS.map((n) => Math.max(0, ...(steps || []).filter(([from]) => packsFor(kg, n) >= from).map(([, off]) => off)));

export function makeRow({ store, title, rest = [], colour = '', base, finish = [], d = null, kg, est = false, price, was = null, avail, refill = false, url, img = '', brand = '', note = '', steps }) {
  if (kg && kg > MAX_PACK_KG) return null; // trade pallets, not something you'd buy for home
  if (base === 'Other' && (est || !kg)) return null; // shirts, memory cards and other shop oddments
  const pk = kg ? price / kg : null;
  // A PLA or PETG price per kg outside this range is a misread pack size or price.
  if (pk != null && (base === 'PLA' || base === 'PETG') && (pk < 8 || pk > 150)) return null;
  return {
    s: store.key, t: title, rest: rest.filter(Boolean), c: colour, m: base, f: finish, d, kg: kg || null, e: est ? 1 : 0,
    p: round2(price), cp: was ? round2(was) : null, pk: pk == null ? null : round2(pk), a: avail ? 1 : 0, r: refill ? 1 : 0, u: url, i: img, b: brand, n: note,
    ...(kg && steps?.length && { q: cutsFrom(steps, kg) }),
  };
}

// Shopify Markets prices by visitor location, and GitHub's runners are in the US,
// so ask for the Australian market explicitly.
export const shopHeaders = () => ({ accept: 'application/json', cookie: 'localization=AU; cart_currency=AUD' });
