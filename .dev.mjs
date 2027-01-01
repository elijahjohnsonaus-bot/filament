import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync } from 'node:fs';
import { UA } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (c) => { try { console.log(execSync(c, { encoding: 'utf8', maxBuffer: 1e8 })); } catch (e) { console.log('EXIT', e.status, e.stdout, e.stderr); } };
const load = (f) => JSON.parse(readFileSync(f, 'utf8'));
copyFileSync('out/prices.json', '/tmp/before.json');
run('node scan.mjs --dir out --no-postage');
// Same product link, different name, material or weight than the live app has now?
const before = load('/tmp/before.json'); const after = load('out/prices.json');
const byLink = (d) => { const m = new Map(); for (const g of d.groups) for (const c of g.c) m.set(g.s + c[1], [g.t, g.m, g.kg, c[0], (g.f || []).join('+')].join(' | ')); return m; };
const a = byLink(before); const b = byLink(after); let same = 0; const diff = [];
for (const [k, v] of b) { if (!a.has(k)) continue; if (a.get(k) === v) same++; else diff.push(`DF ${k}\n   was ${a.get(k)}\n   now ${v}`); }
console.log('DD same', same, 'different', diff.length); console.log(diff.slice(0, 60).join('\n'));
for (let i = 0; i < 4; i++) { run('node postage.mjs --dir out --only sovol,inslogic'); await wait(20000); }
run('node scan.mjs --dir out --no-postage --only sovol,inslogic');
for (const g of load('out/prices.json').groups.filter((x) => ['sovol', 'inslogic'].includes(x.s))) console.log('GG', [g.s, g.t, g.o || '', g.m, g.kg, g.p, g.cp || '', g.pk, 'post', JSON.stringify(g.po), JSON.stringify(g.pa || ''), g.c.length + ' colours', g.c.slice(0, 4).map((c) => c[0]).join(', '), g.c[0][1]].join(' | '));
console.log('SEED ' + JSON.stringify(Object.fromEntries(Object.entries(load('out/postage.json')).filter(([k]) => ['sovol', 'inslogic'].includes(k)))));
const text = (h) => h.replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:br|\/p|\/li|\/h\d|\/tr|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
const page = async (u) => { const r = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'en-AU', cookie: 'localization=AU; cart_currency=AUD' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, b: await r.text() }; };
for (const [u, from, n] of [['https://inslogic3d.com/policies/shipping-policy', /shipping policy/i, 2600], ['https://sovol3d.com/policies/shipping-policy', /shipping policy/i, 2600], ['https://spool3d.com.au/returns-policy', /shipping/i, 2600]]) try { const r = await page(u); const t = text(r.b); const i = Math.max(0, t.search(from)); const body = t.slice(t.indexOf('\n', t.toLowerCase().lastIndexOf('shipping policy', i + 20000) > i ? t.toLowerCase().lastIndexOf('shipping policy') - 200 : i)); console.log('PP', u, r.s, '\n' + body.slice(0, n)); } catch (e) { console.log('PP', u, e.message); }
for (const u of ['https://spool3d.com.au/shop', 'https://spool3d.com.au/products/prod_Uou0IUoqbIncPo', 'https://spool3d.com.au/sitemap.xml']) try { const r = await page(u); console.log('SL', u, r.s, r.b.length); for (const m of r.b.matchAll(/<script[^>]+ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) console.log('SL', m[1].slice(0, 1800)); if (/sitemap/.test(u)) console.log('SL', r.b.slice(0, 1500)); } catch (e) { console.log('SL', u, e.message); }
