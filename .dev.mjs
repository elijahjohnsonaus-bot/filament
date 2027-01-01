import { getText, wait } from './lib.mjs';
for (const [u, from, to] of [['https://shopify.dev/docs/agents/profiles/auth-and-rate-limiting.md', 0, 9000], ['https://shopify.dev/docs/agents/carts-and-checkout/checkout-mcp.md', 0, 50000], ['https://shopify.dev/docs/agents/carts-and-checkout/cart-mcp.md', 2500, 27000], ['https://shopify.dev/docs/agents/get-started/profile.md', 0, 9000]]) {
  await wait(500);
  try { const t = await getText(u, { tries: 1 }); console.log(`#### ${u} ${t.length}\n` + t.slice(from, to)); } catch (e) { console.log('####', u, e.message); }
}
