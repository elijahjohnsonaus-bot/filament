import { lookup } from 'node:dns/promises';
import { UA } from './lib.mjs';
console.log('IP', JSON.stringify(await lookup('3dma.au', { all: true })));
for (const u of ['https://3dma.au/robots.txt']) { const t = Date.now(); try { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40000) }); console.log('RE', u, r.status, r.headers.get('server'), Date.now() - t, 'ms'); } catch (e) { console.log('RE', u, e.cause?.code || e.name, Date.now() - t, 'ms'); } }
