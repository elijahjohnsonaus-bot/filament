// Shopify's endpoint for shopping assistants: https://shopify.dev/docs/agents
// Open to anyone who says who they are, which filaoz-agent.json does. Only ever used here to read the
// catalogue and ask what postage would cost. It can't buy anything.
import { randomUUID } from 'node:crypto';
import { UA } from './lib.mjs';

const PROFILE = process.env.AGENT_PROFILE || 'https://cdn.jsdelivr.net/gh/elijahjohnsonaus-bot/filament@main/filaoz-agent.json';
export class SlowDown extends Error {}

let n = 0;
export async function callStore(base, name, args, fetchImpl = fetch) {
  const meta = { 'ucp-agent': { profile: PROFILE }, ...(name.startsWith('cancel') ? { 'idempotency-key': randomUUID() } : {}) };
  const r = await fetchImpl(`${base}/api/ucp/mcp`, {
    method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA }, signal: AbortSignal.timeout(45000),
    body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: { meta, ...args } } }),
  });
  (globalThis.CALLS ??= []).push([new Date().toISOString().slice(11,19), new URL(base).host, name, r.status]);
  if (r.status !== 200 || n <= 2) console.log('HEADERS', r.status, new URL(base).host, JSON.stringify(Object.fromEntries([...r.headers].filter(([k]) => /limit|retry|remaining|reset|request-id|cost/i.test(k)))));
  if (r.status === 429) throw new SlowDown(`asked to slow down (${r.headers.get('retry-after') || '?'} s)`);
  let x;
  try { x = JSON.parse(await r.text()); } catch { throw new Error(`HTTP ${r.status}`); }
  if (x.error) throw new Error(x.error.data?.content || (typeof x.error.data === 'string' ? x.error.data : '') || x.error.message);
  const j = x.result?.structuredContent || JSON.parse(x.result?.content?.[0]?.text || 'null');
  return j?.checkout || j?.cart || j;
}
