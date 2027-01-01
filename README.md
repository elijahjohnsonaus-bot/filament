# FilaOz

Aussie filament prices per kg, delivered to Oak Flats. Modelled on FilaFetch.

- `scan.mjs` reads each store's public Shopify feed (`/products.json`), works out pack weight, material and price per kg, and writes `data.json`.
- `.github/workflows/scan.yml` runs the scan at about 12:17am and 12:17pm Sydney time and commits the new `data.json`.
- `public/index.html` is the whole app. It reads `data.json` straight from this repo, so price updates never need a redeploy.
- A small Cloudflare Worker (`filament`) serves `public/` from this repo's main branch, so a push to main updates the live site.
- `stores.json` lists the stores, including the brands' own stores (ELEGOO AU, Flashforge AU, Geeetech, Anycubic AU, JAYO, Kingroon's AU warehouse). Bambu Lab, Creality, SUNLU and eSUN's own stores have no feed the scan can read (Bambu Lab sends overseas servers to its US store), so those brands come through the AU resellers. To add another Shopify store, add an entry with its `base` URL, currency and (optional) shipping rule.

Run a scan locally: `node scan.mjs` (Node 22).
