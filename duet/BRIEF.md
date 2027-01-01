# Checking eBay AU by hand for FilaOz

**Nobody needs to do this any more once the eBay keys are in.** The `ebay` workflow reads eBay through its own API
every 6 hours, and the `scan` workflow covers every shop and brand store. This is only a backup for when Elijah asks
for eBay prices before the keys are added, or while eBay's API is down.

The job: look up eBay AU in a browser and save the cheapest PLA and PETG listings as `market.json` in the root of
`elijahjohnsonaus-bot/filament`, branch `main`. Rows older than 3 days drop out of the app by themselves.

## Where to look

eBay AU (https://www.ebay.com.au), Buy It Now, new, price + postage low to high, delivered to 2527:
- /sch/i.html?_nkw=pla+filament+1kg&_sacat=183065&LH_BIN=1&LH_ItemCondition=1000&_sop=15&_stpos=2527
- the same for: petg filament 1kg

## What to record

Up to 25 listings per search, cheapest per kg first. Keep a listing only if ALL are true:
- It is new PLA or PETG, 1.75 mm, sold as whole spools with a stated weight in kg.
- The price is in AUD and the item ships to Australia.
- It is not a printer, nozzle, dryer, sample, swatch, resin or accessory.

For the 10 cheapest, open the listing and confirm the price, the weight and the postage to 2527. Use the page's price,
not the search result's. Use `shipping: 0` for free postage, the dollar amount if shown, and `null` if it isn't shown.
Leave seller names out: this repo is public.

## File format

```json
{
  "updatedAt": "2026-12-20T02:15:00Z",
  "listings": [
    {
      "store": "ebay-au-web",
      "title": "full title exactly as shown",
      "url": "https://www.ebay.com.au/itm/403897961265?var=673783004530",
      "currency": "AUD",
      "price": 22.99,
      "kg": 1,
      "shipping": 0,
      "option": "optional, only for one option of a multi-option listing, e.g. PETG / Black",
      "image": "optional https image url",
      "checkedAt": "2026-12-20T02:12:00Z"
    }
  ]
}
```

- `store` is always `ebay-au-web`.
- `price` is the single price for one listing, a plain number, GST included, no currency symbol.
- `kg` is the total weight of what that price buys. `checkedAt` is the time you looked at that page (UTC).
- Use a clean link: `/itm/NUMBER`, plus `?var=NUMBER` for one option of a listing.
- Replace the whole file each run, so old listings drop off. Rows older than 3 days are ignored automatically, and any row that fails the checks (wrong currency, weight not matching the title, implausible price per kg) is thrown away by the repo's scanner, so do not guess any number. When unsure, leave the listing out.

## Rules

- Do not log in, buy anything, add to cart, message sellers or change any settings.
- If eBay shows a CAPTCHA, a robot check or an access-denied page, stop. Do not try to get around it. Say so in your report.
- Saving `market.json` to the repo is the only write this job does. Do not edit, add or delete any other file in the repo (no code, no settings). Pushing straight to `main` is intended, no pull request needed.
- If a listing is rejected by the repo's checks or looks like it should be accepted, do not change the checks. Leave the listing out and mention it in your report.
- Many eBay listings have several colours, materials or sizes at different prices. If every option has the same price and weight, record the listing once with no `option`.
- If the options have different prices, record one row per option you checked, each with its own `option`:
  - On the item page, pick a choice in every drop-down and read the price the page then shows. Before every drop-down is picked, the page shows only the lowest price of the whole listing (often a 0.5kg spool, TPU or an out-of-stock option), so that figure is never a row. The pick is complete when the page's address gains `?var=NUMBER`. Never use the low end of a search-result range ("AU $12.85 to AU $19.99") either.
  - Write `option` as the choices you picked, in the page's own words, material first, joined by " / " (e.g. `PETG / Black`, `Silk PLA / Gold`). Always include the material when the title lists more than one, because the app takes the material from `option`.
  - The one exception: when the search result shows a single price, not a range, every option costs that price, so you may record one row per material without picking colours (`option` is the material alone, e.g. `PETG`).
  - If the chosen option has its own weight (e.g. "1.1KG"), put it in `option`. A title that lists several weights is rejected unless `option` names one.
  - Skip options shown as out of stock, and options outside the run's scope (e.g. ABS, TPU).
  - Use the clean `/itm/NUMBER` url plus the `?var=NUMBER` the page's address shows for that option (e.g. `https://www.ebay.com.au/itm/403897961265?var=673783004530`), so the link opens that option. Keep nothing else from the address.
  - The drop-downs can be worked with the keyboard to save effort: click a drop-down once, then Space opens it, the arrow keys move, Space picks, and Tab moves to the next drop-down.
  - Do not also record the same listing without `option`.
- Check the file with `node market.mjs market.json`, then finish with a short report: how many rows were kept, anything skipped and why, and the 5 cheapest per kg.
