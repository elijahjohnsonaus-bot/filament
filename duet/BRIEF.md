# Duet job: daily marketplace filament prices for FilaOz

Run once a day. Collect the cheapest 3D printer filament listings from Amazon AU,
eBay AU and AliExpress, and save them as `market.json` in the GitHub repo
`elijahjohnsonaus-bot/filament` (branch `main`, file in the repo root).

## Where to look (open each in your browser, view prices as shown to Australia)

Amazon AU (https://www.amazon.com.au), sorted by price, low to high:
- /s?k=pla+filament+1.75mm+1kg&s=price-asc-rank
- /s?k=pla%2B+filament+1.75mm+1kg&s=price-asc-rank
- /s?k=petg+filament+1.75mm+1kg&s=price-asc-rank
- /s?k=abs+filament+1.75mm+1kg&s=price-asc-rank
- /s?k=asa+filament+1.75mm+1kg&s=price-asc-rank
- /s?k=tpu+filament+1.75mm&s=price-asc-rank

eBay AU (https://www.ebay.com.au), Buy It Now, new, sorted by price + postage, low to high:
- /sch/i.html?_nkw=pla+filament+1kg&_sacat=183065&LH_BIN=1&LH_ItemCondition=1000&_sop=15
- the same for: petg filament 1kg, abs filament 1kg, asa filament 1kg, tpu filament

AliExpress (https://www.aliexpress.com), price shown in AUD, shipping to Australia:
- /w/wholesale-pla-filament-1kg.html
- the same for: petg-filament-1kg, abs-filament-1kg, tpu-filament

## What to record

Take up to 25 listings per search, cheapest price per kg first. Keep a listing only if ALL are true:
- It is new, 1.75 mm (or 2.85 mm if the title says so) filament sold as a whole spool or a stated total weight in kg.
- The price on the page is in AUD (shown with $ on the .com.au sites; on AliExpress the currency must be set to AUD and ship-to Australia). If the page shows USD or any other currency, skip it.
- The title states the weight (for example 1kg, 2kg, 5x1kg). Skip listings with a price range, "from $", several different weights in one listing, or no weight.
- It is not a printer, nozzle, dryer, sample, sample pack, swatch, resin, or accessory.

For the 10 cheapest-per-kg listings on each site, open the product page and confirm the price, the weight and the postage to postcode 2527 (Illawarra NSW). Use the page's price, not the search result's, if they differ. Use `shipping: 0` for free postage, the dollar amount if shown, and `null` if you cannot see it.

## File format

```json
{
  "updatedAt": "2026-12-20T02:15:00Z",
  "listings": [
    {
      "store": "amazon-au",
      "title": "full title exactly as shown",
      "url": "https://www.amazon.com.au/dp/B0XXXXXXXX",
      "currency": "AUD",
      "price": 22.99,
      "kg": 1,
      "shipping": 0,
      "seller": "optional seller name",
      "option": "optional, only for one option of a multi-option listing, e.g. PETG / Black",
      "image": "optional https image url",
      "checkedAt": "2026-12-20T02:12:00Z"
    }
  ]
}
```

- `store` is one of `amazon-au`, `ebay-au-web`, `aliexpress`.
- `price` is the single price for one listing, a plain number, GST included, no currency symbol.
- `kg` is the total weight of what that price buys. `checkedAt` is the time you looked at that page (UTC).
- Use a clean product link: Amazon `/dp/ASIN`, eBay `/itm/NUMBER`, AliExpress `/item/NUMBER.html`.
- Replace the whole file each run, so old listings drop off. Rows older than 3 days are ignored automatically, and any row that fails the checks (wrong currency, weight not matching the title, implausible price per kg) is thrown away by the repo's scanner, so do not guess any number. When unsure, leave the listing out.

## Rules

- Do not log in, buy anything, add to cart, message sellers or change any settings.
- If a site shows a CAPTCHA, a robot check or an access-denied page, stop on that site, do not try to get around it, and carry on with the others. Say which site was blocked in your report.
- Saving `market.json` to the repo is the only write this job does. Do not edit, add or delete any other file in the repo (no code, no settings, no data.json). Pushing straight to `main` is intended, no pull request needed.
- If a listing is rejected by the repo's checks or looks like it should be accepted, do not change the checks. Leave the listing out and mention it in your report.
- Many eBay and AliExpress listings have several colours, materials or sizes at different prices. If every option has the same price and weight, record the listing once with no `option`.
- If the options have different prices, record one row per option you checked, each with its own `option`:
  - On the item page, pick a choice in every drop-down and read the price the page then shows. Before every drop-down is picked, the page shows only the lowest price of the whole listing (often a 0.5kg spool, TPU or an out-of-stock option), so that figure is never a row. The pick is complete when the page's address gains `?var=NUMBER`. Never use the low end of a search-result range ("AU $12.85 to AU $19.99") either.
  - Write `option` as the choices you picked, in the page's own words, material first, joined by " / " (e.g. `PETG / Black`, `Silk PLA / Gold`). Always include the material when the title lists more than one, because the app takes the material from `option`.
  - The one exception: when the search result shows a single price, not a range, every option costs that price, so you may record one row per material without picking colours (`option` is the material alone, e.g. `PETG`).
  - If the chosen option has its own weight (e.g. "1.1KG"), put it in `option`. A title that lists several weights is rejected unless `option` names one.
  - Skip options shown as out of stock, and options outside the run's scope (e.g. ABS, TPU).
  - Use the clean `/itm/NUMBER` url plus the `?var=NUMBER` the page's address shows for that option (e.g. `https://www.ebay.com.au/itm/403897961265?var=673783004530`), so the link opens that option. Keep nothing else from the address.
  - The drop-downs can be worked with the keyboard to save effort: click a drop-down once, then Space opens it, the arrow keys move, Space picks, and Tab moves to the next drop-down.
  - Do not also record the same listing without `option`.
- Finish with a short report: listings recorded per site, anything blocked, and the 5 cheapest per kg overall.
