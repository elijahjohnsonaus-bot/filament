# Setting Elijah up with AliExpress's free API

For Claude Duet, when Elijah asks for it. He wants to be walked through it, and he's usually on his phone: one step at a
time, open the right page, say what to tap, wait for him. eBay comes first (`EBAY-SETUP.md`). This one can wait.

**The goal is two secrets in this repo: `ALIEXPRESS_APP_KEY` and `ALIEXPRESS_APP_SECRET`.** Once they're in, the
`aliexpress` workflow fills an AliExpress tab in FilaOz twice a day, with GST and postage to Australia. The tab appears
by itself when there are prices. Everything else is already built.

## Tell him this first

- It's free, but AliExpress has to approve it, and it could say no. Its programme is for websites and lists price
  comparison sites, but it also says it wants sites with some visitors. FilaOz only has him.
- The developer profile asks for documents, which may mean ID. That's his call. If he'd rather not, stop there.
- He doesn't have to promote anything. FilaOz uses plain product links, so nobody earns commission.

## What only Elijah can do

Hand the browser to him for these. Don't type them for him, and never ask for them in chat:

- passwords, and any code AliExpress or GitHub sends him
- any "slide to verify" or robot check
- agreeing to the affiliate terms and the Developer Agreement
- ID, or any other document
- copying the two keys into GitHub. The App Secret works like a password, so it goes from AliExpress's page straight
  into GitHub's box. Not into a chat, a note or this repo (it's public).

## Part 1: the affiliate account

1. Open https://portals.aliexpress.com and choose **Join now**. He signs in with his normal AliExpress account, or
   makes one.
2. Fill in the form truthfully. The website is `https://filament.elijahjohnsonaus.workers.dev` and the type is price
   comparison. If it asks about visitors, it's a personal site with next to none. If it asks for a description:

   > A personal price comparison of 3D printer filament for someone buying in Australia. It lists the price per kg with
   > postage, and links to the product page.
3. Wait for the approval. Watch his Gmail for it. If they say no, tell him and stop. Don't try again under another
   name or email, and don't read AliExpress with a browser instead: its robots file doesn't allow that.

## Part 2: the keys

1. Open https://openservice.aliexpress.com and create an account there too (email, a code, a password, the Developer
   Agreement).
2. Complete the **Profile** and wait for it to be approved. An old page of theirs says one to two days.
3. Under **App Console**, create an app of the **Affiliates** type, named `FilaOz`, and apply for it to go online.
4. The **App Key** and **App Secret** are on the app's **Manage** page. He opens
   https://github.com/elijahjohnsonaus-bot/filament/settings/secrets/actions/new and adds, one at a time:
   - `ALIEXPRESS_APP_KEY`: the App Key
   - `ALIEXPRESS_APP_SECRET`: the App Secret

The pages may look different from this: it's from their help pages, and nobody has been through it for FilaOz yet.

## Part 3: check that it works

This was built from AliExpress's documentation and has never run with real keys, so don't call it done until you've
seen it work.

1. In the repo: **Actions > aliexpress > Run workflow**, on `main`. It can take ten minutes.
2. It worked if the log ends with `worker says: saved N cards`.
3. Open https://filament.elijahjohnsonaus.workers.dev. There should be an **AliExpress** tab.
4. Ask Elijah to open three or four of the listings and compare the option, the price and the postage.

| The log says | What to do |
| --- | --- |
| AliExpress is not switched on yet | A secret is missing or its name has a typo |
| AliExpress refused the keys | They're swapped, or from two different apps |
| AliExpress hasn't opened ... to these keys | The app isn't online yet, or that part of the API needs another approval. The name of the part is in the message |
| AliExpress returned no usable PLA or PETG listings | The reader needs a fix: `aliexpress.mjs`, tests in `test/aliexpress.test.mjs` |

Then tell him how many AliExpress products came in, and the cheapest PLA and PETG per kg with postage.
