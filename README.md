# FilaOz

Filament prices per kg for someone buying in Australia. Live at https://filament.elijahjohnsonaus.workers.dev

Everything runs by itself, for free. Nothing here needs a computer left on, and no Claude session is involved.

## How the prices get there

1. **Shops and brand stores** (`scan.mjs`, twice a day on GitHub). Reads the price list of every store in `stores.json`, works out material, weight, colour and price per kg, and puts the result on the `data` branch. The app reads it from there.
2. **eBay AU** (`ebay.mjs`, every 6 hours on GitHub). Uses eBay's own API, priced for a buyer in 2527 with postage included. Results go straight to the app, not into this public repo. It does nothing until the two eBay keys are added (below).
3. **The app** is `public/`. A small Cloudflare Worker (`worker.js`, called `filament`) serves it from `main`, so a push to `main` is live in a couple of minutes.

## How the prices stay right

- Every scan opens real product pages at each store. If they don't show what the price list said, that store's new prices are thrown away, the old ones stay up, and the app says so.
- A store that suddenly loses most of its stock is treated as a broken read, not believed until three days pass.
- A weight the store doesn't state is marked as a guess in the app.
- Once a week `verify.mjs` opens four products at every store and fails loudly if they don't match. To run it now: Actions > check > Run workflow.
- A store that answers with a robot check is left alone. Nothing here tries to get around one.

## Switching eBay on

1. Join https://developer.ebay.com (free) and create a **Production** keyset.
2. eBay asks for an account deletion endpoint first. Use:
   - Endpoint: `https://filament.elijahjohnsonaus.workers.dev/ebay/account-deletion`
   - Verification token: `filaoz_ebay_account_deletion_check_0001` (not a secret)
3. In this repo: Settings > Secrets and variables > Actions > New repository secret. Add `EBAY_CLIENT_ID` (App ID) and `EBAY_CLIENT_SECRET` (Cert ID).
4. Actions > ebay > Run workflow. After that it runs by itself.

## Changing things

- **Add a store on Shopify:** add one line to `stores.json` with its `key`, `name`, `kind` (`brand`, `shop` or `overseas`), `base` address and `currency`. Add `collections` to read only its filament. Push, and the scan runs.
- **Try a scan at home:** `node scan.mjs --only siddament,sunlu` (Node 22 or newer, nothing to install). Results land in `out/`.
- **Tests:** `node --test`
- **Changing `worker.js`** needs the Worker uploaded to Cloudflare again. Everything else only needs a push.

`market.json` is a by-hand backup for eBay rows, described in `duet/BRIEF.md`. Rows drop off after three days.

The typeface is Sofia Sans, used under the SIL Open Font Licence (`public/sofia-sans-licence.txt`).
