import { getText, wait } from './lib.mjs';
const text = (h) => h.replace(/<(script|style|svg|noscript|nav|header)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
const AU = { cookie: 'localization=AU; cart_currency=AUD' };
const show = async (tag, url, re, before = 2, after = 12, max = 60, headers = AU) => {
  await wait(700);
  let t; try { t = text(await getText(url, { headers, tries: 2 })); } catch (e) { console.log(`#### ${tag} ${url} ${e.message}`); return; }
  const l = t.split('\n').map((x) => x.trim()).filter(Boolean); const keep = new Set();
  l.forEach((x, i) => { if (re.test(x)) for (let k = Math.max(0, i - before); k <= Math.min(l.length - 1, i + after); k++) keep.add(k); });
  console.log(`#### ${tag} ${url} (${l.length} lines)\n` + [...keep].sort((a, b) => a - b).slice(0, max).map((k) => '  ' + l[k].slice(0, 420)).join('\n'));
};
await show('jayo', 'https://store.jayo3d.com/policies/shipping-policy', /Sydney warehouse/i, 0, 10);
await show('sunlu', 'https://store.sunlu.com/pages/shipping-info', /Sydney warehouse/i, 0, 10);
await show('elegoo', 'https://au.elegoo.com/pages/shipping-policy', /free shipping|shipping (?:fee|cost|rate)|order (?:value|amount)|A\$|AUD/i, 1, 3, 50);
await show('flashforge', 'https://au.flashforge.com/pages/shipping-policy', /Free Shipping on Eligible|shipping (?:fee|cost|rate)|A\$|AUD/i, 0, 6, 50);
await show('snapmaker', 'https://au.snapmaker.com/policies/shipping-policy', /A\$8|Orders over/i, 5, 3, 30);
await show('cubictech', 'https://cubictech.com.au/pages/shipping-info', /domestic orders|\$\d/i, 1, 12, 60);
await show('kingroon', 'https://kingroon.com/pages/shipping-policy', /free shipping|australia|\$\d/i, 1, 5, 50);
await show('geeetech', 'https://www.geeetech.com/policies/shipping-policy', /free|cost|fee|australia/i, 0, 2, 40);
await show('anycubic', 'https://www.anycubic.au/policies/shipping-policy', /free shipping|shipping (?:fee|cost)|deliver to most/i, 1, 8, 50);
await show('extruded', 'https://extruded.com.au/policies/shipping-policy', /weight category|\$\d\d\.00/i, 3, 6, 70);
await show('x3d', 'https://x3d.com.au/pages/free-shipping', /standard shipping|express|metro/i, 1, 4, 50);
await show('superstore', 'https://3dprintersuperstore.com.au/pages/shipping', /freight|free shipping|flat rate|australia post|courier|shipping (?:fee|cost|rate)/i, 1, 4, 50);
await show('dremc', 'https://store.dremc.com.au/policies/shipping-policy', /free shipping|flat|rate|cost|\$\d/i, 1, 3, 50);
await show('siddament', 'https://siddament.com.au/policies/shipping-policy', /free shipping|flat|rate|cost|\$\d/i, 1, 3, 40);
await show('siddament-saver', 'https://siddament.com.au/pages/shipping-saver', /free|ship|\$\d/i, 0, 3, 50);
await show('filamenthub', 'https://www.filamenthub.com.au/policies/shipping-policy', /off shipping|charges|\$\d/i, 1, 3, 40);
await show('creality', 'https://store.creality.com/au/pages/shipping-and-delivery', /≥ \$79/i, 6, 14, 40);
await show('filaus', 'https://www.filamentaustralia.com.au/', /ship|deliver|post/i, 0, 1, 30);
await show('filaus2', 'https://www.filamentaustralia.com.au/shipping/', /ship|deliver|post|\$/i, 0, 2, 40);
await show('gear', 'https://www.3dprintergear.com.au/shipping-policy', /Shipping costs are calculated|flat|free/i, 1, 10, 40);
await show('fashion3d', 'https://www.fashion3d.com.au/policies/shipping-policy', /ship|deliver/i, 0, 1, 40);
await show('sainsmart', 'https://www.sainsmart.com/policies/shipping-policy', /Australia|Oceania|rest of/i, 1, 12, 40);
await show('jb', 'https://www.jbhifi.com.au/pages/delivery', /\$|free|standard/i, 0, 2, 40);
await show('imaginables', 'https://imaginables.com.au/pages/shipping', /ship|\$/i, 0, 2, 30);
await show('imaginables2', 'https://imaginables.com.au/', /shipping|delivery/i, 0, 1, 20);
for (const u of ['https://3dbro.com.au/agents.md', 'https://3dbro.com.au/.well-known/ucp']) { try { console.log('#### AGENTS ' + u + '\n' + (await getText(u, { tries: 1 })).slice(0, 9000)); } catch (e) { console.log('#### AGENTS', u, e.message); } }
