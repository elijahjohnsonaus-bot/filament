import { newPhone } from './test/phone.mjs';
const app = 'https://filament.elijahjohnsonaus.workers.dev';
const alert = { id: 'e2e2', name: 'test', at: 1, f: { rolls: 1 }, made: new Date().toISOString() };
const me = newPhone();
const r = await fetch(app + '/alerts', { method: 'POST', body: JSON.stringify({ sub: me.sub, list: [alert] }) });
console.log('RESULT worker', r.status, await r.text());
// For comparison: the same address without any signature, and with a broken one
for (const [what, authorization] of [['no signature', ''], ['a broken signature', 'vapid t=eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3dlYi5wdXNoLmFwcGxlLmNvbSJ9.AAAA, k=BPig8gb0sf-uZgyzgO6c814rdPKs1ehL5ln5ar233woyLUE-JsrohM3ABUrNCtX0OVc5Qd221b0fBCAaWJmTc1c']]) {
  try { const x = await fetch(me.sub.endpoint, { method: 'POST', headers: { ttl: '60', 'content-encoding': 'aes128gcm', ...(authorization && { authorization }) }, body: new Uint8Array(120) }); console.log('RESULT', what, x.status, (await x.text()).slice(0, 200)); } catch (e) { console.log('RESULT', what, e.cause?.code || e.message); }
}
