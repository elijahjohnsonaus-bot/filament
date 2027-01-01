import { callStore } from './assistant.mjs';
const u = 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@main/filaoz-agent.json';
const see = async (x) => { const r = await fetch(x); console.log('Z', x, r.status, r.headers.get('content-type'), (await r.text()).replace(/\s+/g, ' ').slice(0, 260)); };
await see(u);
await see(u.replace('cdn.', 'purge.'));
await new Promise((r) => setTimeout(r, 4000));
await see(u);
const j = await callStore('https://siddament.com.au', 'search_catalog', { catalog: { query: 'vendor:ZIRO', context: { address_country: 'AU', currency: 'AUD' }, pagination: { limit: 2 } } });
console.log('Z catalogue', j.products.map((p) => p.title));
