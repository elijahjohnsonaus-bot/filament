# Setting Elijah up with eBay's free API

For Claude Duet, when Elijah asks for it. He wants to be walked through it, and he's usually on his phone: one step at a
time, open the right page, say what to tap, wait for him.

**The goal is two secrets in this repo: `EBAY_CLIENT_ID` and `EBAY_CLIENT_SECRET`.** Once they're in, the `ebay`
workflow fills the eBay tab in FilaOz every 6 hours, with postage to 2527. Everything else is already built.

## First, ask him this

The scheduled task "FilaOz daily eBay + brand store check v2" (7:39am daily) looks through eBay with a browser. eBay's
user agreement doesn't allow that without its permission, the API replaces it, and the shops and brand stores are
already read twice a day without it. Ask if he wants it turned off. It's his call. Leave his other tasks alone.

## What only Elijah can do

Hand the browser to him for these. Don't type them for him, and never ask for them in chat:

- passwords, and any code eBay or GitHub sends him
- the "not a robot" check
- agreeing to eBay's API License Agreement
- copying the two keys into GitHub. The Cert ID works like a password, so it goes from eBay's page straight into
  GitHub's box. Not into a chat, a note or this repo (it's public).

## Part 1: sign up (5 minutes)

1. Open https://developer.ebay.com and choose **Join**. This account is separate from a normal eBay login.
2. Ask which email address and username he wants. Fill those in, then hand over for the password, the agreement, the
   robot check and the **Join** button.
3. eBay takes about a business day to answer. Watch his Gmail for it and tell him when it comes. If nothing has come
   after three business days, tell him that.

If eBay says no, its email should say how to appeal. Show him the text before anything is sent. This describes it truthfully:

> A personal, read-only price comparison used by one person. It only uses the Browse API, to look up 3D printer filament
> on eBay Australia, with fewer than 5,000 calls a day. It doesn't buy, bid or keep any eBay user's data.

If it's still a no, stop there and tell him. Don't try again under another name or email, and don't go back to reading
eBay with a browser.

## Part 2: the keys (5 minutes, once eBay has said yes)

1. He signs in at https://developer.ebay.com. On the **Application Keys** page, enter `FilaOz` as the application name
   and choose **Create a keyset** under **Production** (not Sandbox).
2. The keyset stays switched off until this is done. Click **Notifications** next to the App ID, choose **Marketplace
   Account Deletion**, and fill in:
   - Email: his own, then **Save**
   - Notification endpoint: `https://filament.elijahjohnsonaus.workers.dev/ebay/account-deletion`
   - Verification token: `filaoz_ebay_account_deletion_check_0001` (not a secret), then **Save**
   - **Send Test Notification**. The address was tested on 1 January 2027 and answers the way eBay wants.
3. He opens https://github.com/elijahjohnsonaus-bot/filament/settings/secrets/actions/new and adds, one at a time:
   - `EBAY_CLIENT_ID`: the Production **App ID**
   - `EBAY_CLIENT_SECRET`: the Production **Cert ID**

## Part 3: check that it works

This has never run with real keys, so don't call it done until you've seen it work.

1. In the repo: **Actions > ebay > Run workflow**, on `main`. It takes a few minutes.
2. It worked if the log ends with `worker says: saved N cards`.
3. Open https://filament.elijahjohnsonaus.workers.dev and tap **eBay**. It should say "Checked ... ago", without "by hand".
4. Ask Elijah to open two or three of the listings and compare the price and postage. Don't open them for him.

| The log says | What to do |
| --- | --- |
| eBay is not switched on yet | A secret is missing or its name has a typo |
| eBay refused the keys | They're Sandbox keys, they're swapped, or step 2 of part 2 isn't finished |
| eBay has not opened the Browse API to these keys yet | Finish step 2 of part 2. If that's done, ask eBay's developer support. Its partner site says this API needs no further approval |
| eBay returned no usable PLA or PETG listings | The reader needs a fix: `ebay.mjs`, tests in `test/ebay.test.mjs` |

Then tell him how many eBay products came in, and the cheapest PLA and PETG per kg with postage.
