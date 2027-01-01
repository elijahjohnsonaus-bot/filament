import { getText } from './lib.mjs';
for (const u of ['https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json', 'https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/cart-and-checkout.json']) { try { console.log('EX ' + u + '\n' + JSON.stringify(JSON.parse(await getText(u, { tries: 1 })))); } catch (e) { console.log('EX', u, e.message); } }
