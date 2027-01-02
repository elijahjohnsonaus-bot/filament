# FilaOz

Filament prices per kg for someone buying in Australia. Live at https://filament.elijahjohnsonaus.workers.dev

Everything runs by itself, for free. Nothing here needs a computer left on, and no Claude session is involved.

## How the prices get there

1. **Shops and brand stores** (`scan.mjs`, twice a day on GitHub). Reads the price list of every store in `stores.json`, works out material, weight, colour and price per kg, and puts the result on the `data` branch. The app reads it from there.
2. **Postage to 2527** (`postage.mjs`, part of every scan). Most of these stores run on Shopify, which has an endpoint for shopping assistants. Through it the scan starts a checkout with a few rolls and a postcode, reads the delivery options, and cancels it. Nothing is bought, and no name, email, phone number or street is sent. The endpoint is meant for light use, so each scan asks three stores five questions at most, stops as soon as a store says to slow down, and carries on next time. A finished store is left alone for a month. Answers are kept in `postage.json` on the `data` branch.
3. **Money off for more rolls** (`bulk.mjs`, part of every scan). Lots of stores take 10 to 40% off when you buy 4 or 10 rolls, and most only say so in the cart. Through the same endpoint the scan fills a checkout with ten rolls of everything a store sells and reads what comes off each line. More below.
4. **Deals** (`deals.mjs`, part of every scan). Reads OzBargain's filament feed, one small request a scan. Amazon doesn't let price checkers in, and eBay only does through its own API, so this is how good prices there get noticed. The price per kg is worked out from the post's title, or left out when the title doesn't settle it. Each deal links back to its post.
5. **eBay AU** (`ebay.mjs`, every 6 hours on GitHub). Uses eBay's own API, priced for a buyer in 2527 with postage included. Results go straight to the app, not into this public repo. It does nothing until the two eBay keys are added (below).
6. **AliExpress** (`aliexpress.mjs`, twice a day on GitHub). Uses AliExpress's own API, with GST and postage to Australia. It opens every filament listing that sells and rates well, prices each option on its own, and drops anything over $40 per kg. Results go straight to the app, which grows an AliExpress tab once there are any. It does nothing until its two keys are added (below).
7. **Price alerts** (`alerts.mjs`, after every one of the above). Goes through the alerts people set in the app and sends them a notification. More below.
8. **The app** is `public/`. A small Cloudflare Worker (`worker.js`, called `filament`) serves it from `main`, so a push to `main` is live in a couple of minutes.

## How postage works

- In the app you pick how many rolls you want: 1, 2, 4, or 10 and more. It shows the packs that fit, with the postage for that many. Four rolls means four 1 kg packs, two of 2 kg, or one 5 kg pack.
- Only some order sizes are asked about. The rest are worked out from those: postage doesn't drop when an order gets heavier, or rise when it gets dearer. When that leaves room for doubt the app says "about", and uses the dearer end.
- Bambu Lab AU, Creality AU and 3D Printer Gear can't be asked this way. Neither can 3D Makers Australia or Spool3D. Their own delivery rules are copied into `stores.json` (`post`), and the weekly check looks whether their pages still say the same. `about` marks a rule whose page leaves some doubt for 2527.
- A store that charges in US dollars is asked, and remembered, in US dollars. Only the app's prices are converted, at the day's rate.
- Filament that ships from overseas is only shown if some order size comes to $40 per kg or less, posted (`OVERSEAS_MOST` in `scan.mjs`).
- JB Hi-Fi, Filament Australia and 3D Printer Gear's multi-roll packs only show postage at the checkout, so the app lists them last and says it isn't known.
- A new store starts out as "postage isn't known" and fills in over the next few scans.

## How money off for more rolls works

- A cart with everything in it can earn more than ten rolls would. So the scan then asks about one product per deal on its own: ten rolls, four, two and one. Everything that had the same part off in the full cart is taken to be in the same deal, with one extra question each for PLA, PETG and the rest.
- Some stores only give a cart the best of their deals. So whatever had nothing off is asked about again without the rest, and boxes of several rolls are asked about apart from single rolls.
- Stores with deals are asked every day, the others twice a week, and a scan stops after about 45 questions, because the endpoint allows some 100 calls an hour for all stores together. An answer only counts for the price it was asked at, and nothing older than five days is used.
- The checkout decides, not the product page. SUNLU's page for Australian stock promises 5 to 15% off, for one, but its cart doesn't take it off.
- Bambu Lab AU, Creality AU and JB Hi-Fi put it on their product pages, so it's read there instead.
- SUNLU only sells its 1 kg rolls three or more at a time, so the app doesn't offer one or two of them. That's `least` in `stores.json`, written down by hand.

## How price alerts work

- The bell in the app sets one for whatever is on the screen: PETG in black, one brand, one product. So does "Tell me if it gets cheaper" in a product's details. Without a price it waits for something to come in stock. There's one for new OzBargain deals too.
- Nothing else is needed: the Worker sends the notifications itself (`push.js`), through the push service built into the phone. On an iPhone that only works for an app on the Home Screen.
- After every scan `alerts.mjs` finds the matching products with the app's own code, the part of `public/index.html` between the `<match>` markers, so an alert always agrees with what the app shows.
- It tells you once. It only speaks up again when the price drops another 3%, or when it had been gone for two days. Nothing is sent between 10pm and 7am.
- Alerts are kept in the Worker's KV storage, never in this repo, and the logs only say how many there are. Deleting the last one on a phone removes everything about that phone.
- The key that signs the messages is a secret in the Worker (`VAPID`). If it's ever replaced, put its public half in `PUSH_KEY` in `public/index.html`. Phones pick up the new one the next time they open the app.

## What things used to cost

Every scan writes down the prices that changed, in `history/` on the `data` branch (`history.mjs`). The app shows them in a product's details once there are a few days of them. The first scans were on 19 December 2026. eBay and AliExpress listings aren't remembered, their rules don't allow it.

## How the prices stay right

- Every scan opens real product pages at each store. If they don't show what the price list said, that store's new prices are thrown away, the old ones stay up, and the app says so.
- A store that suddenly loses half its stock is treated as a broken read, not believed until three days pass. The old prices stay up meanwhile.
- A weight the store doesn't state is marked as a guess in the app.
- Once a week `verify.mjs` opens four products at every store and compares them again. If something is wrong the run shows as failed on the Actions page. To run it now: Actions > check > Run workflow.
- A store that answers with a robot check is left alone. Nothing here tries to get around one: that goes for Amazon and the price trackers that watch it, Temu (which wants a login to search) and SHEIN. The app has search buttons for those instead. Siddament asks robots not to read its plain product feed, so it's read through its catalogue for assistants instead (`stores/ucp.mjs`).

## Switching eBay on

Claude Duet can walk you through this: `duet/EBAY-SETUP.md`. In short:

1. Join https://developer.ebay.com (free, eBay takes about a business day to approve it) and create a **Production** keyset. The Browse API this uses doesn't need any further approval.
2. eBay asks for an account deletion endpoint first. Use:
   - Endpoint: `https://filament.elijahjohnsonaus.workers.dev/ebay/account-deletion`
   - Verification token: `filaoz_ebay_account_deletion_check_0001` (not a secret)
3. In this repo: Settings > Secrets and variables > Actions > New repository secret. Add `EBAY_CLIENT_ID` (App ID) and `EBAY_CLIENT_SECRET` (Cert ID).
4. Actions > ebay > Run workflow. After that it runs by itself.

## Switching AliExpress on

`duet/ALIEXPRESS-SETUP.md` has the steps. In short: an affiliate account at https://portals.aliexpress.com, a developer account at https://openservice.aliexpress.com with an app of the Affiliates type, then its two keys as the secrets `ALIEXPRESS_APP_KEY` and `ALIEXPRESS_APP_SECRET`. Both accounts need AliExpress's approval, so this may not work out.

## Changing things

- **Add a store on Shopify:** add one line to `stores.json` with its `key`, `name`, `kind` (`brand`, `shop` or `overseas`), `base` address and `currency`. Add `collections` to read only its filament. Push, and the scan runs.
- **Add a store on WooCommerce:** the same, with `"type": "woo"`. Its postage can't be asked, so copy its delivery rule into `post` if it publishes one.
- **Add a small shop with its own website:** the same, with `"type": "schema"`, if its sitemap lists its product pages and those carry schema.org data.
- **Options for odd stores:** `rollKg` says every roll weighs that much when the price list doesn't say, `dashColour` is for shops that name products "line - colour", `packs` gives the weight in kg of a box whose size only its description mentions, `least` is for pages that won't sell fewer than so many (`n`, and `on`, what those pages' addresses have in common).
- **Scan one store again:** Actions > scan > Run workflow, with its key under "Only these stores".
- **Try a scan at home:** `node scan.mjs --only siddament,sunlu` (Node 22 or newer, nothing to install). Results land in `out/`.
- **Who's asking:** requests say `FilaOz` and link here. `filaoz-agent.json` is the profile Shopify's endpoint asks every assistant for.
- **Tests:** `node --test`
- **Changing `worker.js` or `push.js`** needs the Worker uploaded to Cloudflare again. Everything else only needs a push.

`market.json` is a by-hand backup for eBay rows, described in `duet/BRIEF.md`. Rows drop off after three days.

The typeface is Sofia Sans, used under the SIL Open Font Licence (`public/sofia-sans-licence.txt`).
