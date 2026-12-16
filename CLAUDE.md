# Samya By Samishtha — project guide for Claude

Live custom e-commerce site for premium artificial/fashion jewellery.
Domain: samyabysamishtha.com (GoDaddy DNS → Vercel). The owner is non-technical, writes in
Hinglish, and gives short feature/bug requests. Reply in simple Hinglish, keep answers brief.

## Workflow
- Production branch is `claude/samya-ecommerce-site-6l4cri`; pushing it auto-deploys to production on Vercel.
  Vercel Hobby builds one at a time; `vercel.json` disables deploys of the session branch `claude/gracious-newton-v3d9a4`,
  and `scripts/db-push.mjs` skips schema pushes on preview builds.
- Before pushing run `npx tsc --noEmit -p .` and `npx next lint` (a lint error breaks the deploy).
- Build command is `prisma generate && node scripts/db-push.mjs && next build`,
  so Prisma schema changes apply to the live DB on deploy. Be careful with destructive schema changes.
- Do not create PRs unless asked. Never put secrets in the repo; env var names only.
- The sandbox cannot reach the production database or live site. For bulk data changes, generate a
  console script the owner pastes into their logged-in admin browser tab (see "Bulk import").

## Stack
Next.js 14 App Router, TypeScript, Tailwind, Prisma + PostgreSQL, Supabase Storage (admin-uploaded
images), Resend (email), Razorpay (payments), `pdf-lib` (invoices), `sharp` (image conversion),
Meta Pixel + Meta product feed, Tawk.to chat widget.

## Environment variables (set in Vercel; see `.env.example`)
DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD (only seeds the first admin), RAZORPAY_WEBHOOK_SECRET, META_CAPI_TOKEN, CRON_SECRET (optional), GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET,
SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY / SUPABASE_SECRET_KEY / SUPABASE_BUCKET, RESEND_API_KEY,
RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET, NEXT_PUBLIC_TAWKTO_PROPERTY_ID / WIDGET_ID,
NEXT_PUBLIC_META_PIXEL_ID (defaults to the hardcoded ID in `MetaPixel.tsx`), NEXT_PUBLIC_SITE_URL,
INVOICE_GSTIN (optional override; default is `BUSINESS_GSTIN` in `src/lib/constants.ts`).

## Business rules (all prices stored in paise; `formatINR` in `src/lib/format.ts`)
Pricing lives in `src/lib/orders.ts` `quoteOrder` (server is the source of truth); cart/checkout use the same
pure function `computeAutoPricing` in `src/lib/offers.ts`. Automatic offers are admin-editable DB rows
(`Offer` model; Admin → Coupons → "Automatic Offers"), loaded via `getActiveOffers()` (`src/lib/offersServer.ts`,
which seeds the original offers once) and passed to the client by `OffersProvider` in `(site)/layout.tsx`.
Offer kinds: BUNDLE (any N matching items at a flat price; match by SKU list or category keyword; final price,
excluded from other discounts), BUY_GET (groups of N matching items, priciest first, cheapest in each group free;
matchType ALL/CATEGORY/SKUS; paid items still get % offers — e.g. Christmas "Buy 2 Get 3"), INFO (promo-bar text only), PERCENT (best single % wins; optional min cart and "subscribers only"),
PREPAID_PERCENT (extra % for Razorpay). Offers can be switched off or date-scheduled. Seeded defaults:
3 Earrings @₹599, 3 Bangles (KR-172..KR-187) @₹699, 20% on ₹1000+, 10% for subscribers (email via welcome
popup/footer → `Subscriber` table + `sbs_welcome_email` cookie, `src/lib/welcome.ts`), extra 5% prepaid.
Coupon codes (`Coupon` model) compete with the % offer (don't stack). COD adds ₹49.
Other rules: Gifting category / Build-Your-Own bouquet & hamper items are prepaid only and non-returnable;
return window shown is 3 days (`ProductTrustBadges.tsx`, policy page); GST 3% inclusive, HSN 7117,
CGST+SGST if customer state contains "delhi", else IGST.

## Where things are
- Storefront: `src/app/(site)/*`; header/footer menus are built from DB categories in `(site)/layout.tsx`.
- Admin: `src/app/admin/(protected)/*` — products (Display Order `sortOrder`), categories (Menu order), orders
  (COD/Prepaid badge, status updates), hero banners (auto-resized via `/api/admin/banner-upload`; homepage shows only the FIRST active banner, no slideshow), reviews
  (need approval), coupons, customers, subscribers (+CSV export), traffic, blog.
- Auth: customer + admin JWT cookies (`src/lib/auth.ts`); both have forgot/reset password flows.
- Passwordless customer sign-in (`src/lib/customerSession.ts`): "Email me a login link" (`/api/customer/magic-link` →
  `LoginToken`, 20 min, single use, max 3 per 15 min; email link opens `/account/magic`, which POSTs the token so
  email scanners can't use it) and "Continue with Google" (`/api/auth/google` → `/api/auth/google/callback`, env
  `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`; button hidden until set). Both create the account on first use (random
  password, empty phone). Owner wants ONLY Google in the UI — the email-link form is hidden (API kept). `SignUpPopup`
  ("New here?" + Continue with Google + Login link; hidden until GOOGLE_CLIENT_ID is set) shows right after landing (~0.3 s) for logged-out visitors,
  not on account/checkout/cart pages, not while the subscriber-discount popup runs, and not for 7 days after closing.
  `QuickSignIn` is also on /account/login.
- My Account (`/account?tab=orders|addresses|profile`): orders (items, status, tracking), multiple saved addresses
  (`CustomerAddress`, `src/lib/addresses.ts`, `/api/customer/addresses[/id]`; Home/Work/Other, edit, delete, make default;
  the default is mirrored into Customer.address/city/state/pincode for checkout prefill; old single profile address is
  moved into the list on first load), profile (name, phone; email read-only). Checkout shows saved-address chips when
  there are 2+; orders by logged-in customers auto-save a new address and fill an empty phone.
- Emails: `src/lib/email.ts` (Resend; from orders@samyabysamishtha.com, reply-to care@samyabysamishtha.com,
  admin notifications to npsretailsolutions@gmail.com). Sends are awaited inside `createOrderRecord`
  (Vercel kills fire-and-forget work). Customer confirmation attaches the invoice PDF (`src/lib/invoice.ts`).
- Meta: feed at `/feed/meta.xml` (`src/app/feed/meta.xml/route.ts`); Pixel in `src/components/MetaPixel.tsx`,
  events via `src/lib/metaPixel.ts` / `PixelEvent.tsx` (ViewContent, AddToCart, InitiateCheckout, Purchase).
  Pixel dataset "Samya Website" ID 2108551593087871.
- Meta Conversions API (`src/lib/metaCapi.ts`, needs env `META_CAPI_TOKEN`; optional `META_CAPI_TEST_CODE`,
  `META_GRAPH_VERSION` default v23.0): Purchase sent from `createOrderRecord` (event_id `purchase-<orderNumber>`, same
  as the Pixel on the order-confirmation page); AddToCart + InitiateCheckout via `trackWithServer` → `/api/meta-event`
  with a shared event_id. User data is SHA-256 hashed (email, phone with 91, name, city, state, pincode) + IP/UA/_fbp/_fbc.
- Product images: committed under `public/images/products/<category>/` (webp) or uploaded to Supabase.
- Delhivery and WhatsApp integrations were built and then removed at the owner's request; the DB columns
  `trackingNumber/shippingProvider/shippingStatus/shippingError` remain.

## Bulk import workflow (adding many products)
Convert images to webp with sharp into `public/images/products/<category>/`, commit them, produce product JSON,
and give the owner a one-line console script that POSTs to `/api/admin/bulk-import` (and
`/api/products/[id]/variants` for sizes/colours) from their logged-in admin tab. `bulk-import` sets
`isGiftable` false.

## Returns & shipping (admin)
- `RETURNED_COURIER` amounts count as 0, `RETURNED_CUSTOMER` as negative — display/report only via `signedAmount`/
  `amountFactor` in `src/lib/orderStatus.ts`; stored DB amounts are never changed. Dashboard + Orders page show
  Gross − Courier Returns − Customer Returns = Net Sales (`salesSummary`).
- Order detail has Courier Partner + Tracking ID (`trackingNumber`). Changing status to SHIPPED sends the customer
  `sendOrderShippedEmail` (courier + tracking ID). Changing status to DELIVERED sends `sendOrderDeliveredEmail`
  (thank-you + "Rate us on Google" button from `GOOGLE_REVIEW_URL` in `src/lib/constants.ts`).

## Database (Nov 2026)
- Production DB is **Supabase Postgres** (project in Tokyo, ap-northeast-1; Vercel function region Tokyo hnd1).
  Moved from Prisma Postgres (db.prisma.io, Vercel Marketplace Free plan), which was SUSPENDED on 21 Nov 2026 after
  ~200k operations/month. All data was copied on 22 Nov 2026 with a one-time admin tool (since removed). The old
  Prisma database still exists in Vercel → Storage; it is no longer used.
- Env: `DATABASE_URL` = Supabase transaction pooler (port 6543); `SUPABASE_DIRECT_URL` = Supabase session pooler
  (port 5432). Build runs `scripts/db-push.mjs`, which pushes the schema to `SUPABASE_DIRECT_URL` if set, else
  `DATABASE_URL` (the transaction pooler can't run schema changes).
- `src/lib/dbUrl.ts` normalises Supabase URLs: tables live in schema `samya` (not `public`, which Supabase's Data
  API exposes to the browser key); port 6543 gets `pgbouncer=true&connection_limit=3`.
- Supabase free plan: 500 MB DB, 5 GB egress/month (shared with Storage images), no backups, pauses after 7 idle days.
- Backup: Admin → Reports → "Download Full Backup" (`/api/admin/backup`) = all tables as one JSON, parents first.
  No restore tool yet — build one from that file if ever needed.

## Abandoned carts
- `AbandonedCart` table (one row per email). Cart is saved only when the email is known: typed at checkout
  (debounced effect in checkout page, with name/phone/city), logged-in customer, or subscriber cookie
  (`CartProvider` syncs via `src/lib/cartSnapshot.ts` → `POST /api/cart-snapshot`). Orders mark it recovered.
- Reminder email (`sendAbandonedCartEmail`) ~1h after last activity, within 3 days, max once per 7 days per email,
  5 per run. Runs from `/api/track` (throttled 10 min per instance) + daily Vercel cron `/api/cron/abandoned-carts`
  (uses `CRON_SECRET` if set). Email link `/cart?restore=<id>` refills the cart on any device.
- Admin → Traffic → "Abandoned Carts" lists latest 50 with contact, items, value, status (+ WhatsApp link).
- Started 24 Nov 2026; earlier carts were only in visitors' browsers, so there is no history before that.

## Conversion features (Nov 2026)
- `OfferProgress` ("Add ₹X more to unlock N% off") in cart page + cart drawer, from running PERCENT offers.
- Checkout shows the online-payment saving (prepaid % + no ₹49 COD) and a "switch to online" nudge when COD is chosen.
- `AddToCartButtons`: mobile-only sticky bottom bar (price + Add + Buy Now) after the main buttons scroll away.
- Checkout pincode → City/State autofill via `/api/pincode/[pin]` (India Post api.postalpincode.in, cached a week);
  unknown pincode shows "Invalid pincode" and blocks the order (not when the lookup service is down).
- Checkout funnel (`src/lib/funnel.ts` → `/api/track` PageView events checkout_view, checkout_submit, payment_open,
  payment_cancelled, payment_failed, checkout_error (meta = message), order_placed) → Admin → Traffic "Checkout Funnel".
- Razorpay safety net: `create-order` saves a `PendingCheckout` (shipping, items, coupon, customerId, subscriber status,
  Meta request context). Order creation goes through `fulfilRazorpayPayment` (`src/lib/razorpayFulfil.ts`), called by
  `/api/razorpay/verify` (browser) and `/api/razorpay/webhook` (Razorpay, events payment.captured + order.paid, env
  `RAZORPAY_WEBHOOK_SECRET`); an atomic claim makes sure only one creates the order. If creation fails after payment
  (e.g. out of stock) the owner gets a "Payment received but order NOT created" email.

## Christmas theme
- `src/lib/festive.ts`: active 1 Dec – 1 Jan (IST) unless switched off (SiteSetting `christmas_theme`, default ON;
  Admin → Dashboard toggle → `/api/admin/settings`). Adds `Snowfall` (CSS, z-30, pointer-events none), red festive
  `PromoBar` with "Merry Christmas from Samya!", and a Santa-hat SVG on the header logo. Turns itself off after 1 Jan.

## Gotchas learned
- Products with variants (colours/sizes): stock lives on `ProductVariant`; `ProductCard` and the product page show/
  default to the first in-stock variant, and the product is sold out only when every variant is.
- Earring detection must use category name/slug *contains* "earring"; cart items saved before a deploy may need
  re-adding.
- Never `pkill -f "next start"` in the same Bash call as other commands (kills the shell).
- `sitemap.xml` is force-dynamic (with a DB-failure fallback), so `next build` no longer needs the database.
- Local Prisma client must be regenerated (`npx prisma generate`) after schema edits before typechecking.

## Current status (last updated Oct 2026)
Everything below is live on production unless marked otherwise.
- Done: storefront + admin, Razorpay/COD checkout, order emails with GST invoice (GSTIN 07GQZPS6439G1ZS in
  footer + invoice), track-order page, reviews with approval, hero banner manager, category-driven menus,
  Build-Your-Own gift sets, Meta Pixel + product feed, subscriber capture (welcome popup + footer box →
  Admin → Subscribers, CSV export), admin-editable automatic offers (Admin → Coupons), "Buy any 3" tags on
  eligible products, 3-day return badge.
- Meta Ads: Pixel verified (PageView, AddToCart, InitiateCheckout received). Catalogue created in Commerce
  Manager from `/feed/meta.xml`, linked to dataset "Samya Website". Owner was about to create the Sales
  campaign (Advantage+ catalog ads). Use the Add to Cart / Initiate Checkout event until Purchase data builds up.
- Removed / not doing: Delhivery, WhatsApp, Google reviews section (owner's card was declined on Google Cloud
  billing; a "Rate us on Google" link needs only the Google Business review URL — offered, not built).

## Open items / ideas (none are blocking)
- Privacy Policy line about collecting emails, cart reminders, the Meta Pixel and Conversions API.
- About Us page improvements, extra trust badges, review-request email after delivery.
- Tawk.to live chat: widget code is in place, owner's account setup unconfirmed.
- Owner-side hygiene: delete the old Delhivery token and the Google API key that were pasted in chat; remove stale
  `DELHIVERY_*` env vars in Vercel; keep logins/env values in a password manager; database backups.
- Bulk-import scripts for bangles (KR-1xx) were generated for the owner to paste in the admin console; whether
  they were all run is unconfirmed — check Admin → Products before re-sending.
- Footer subscribe box only exists on the homepage; consider adding it to the site footer.

## Working with this owner
Hinglish, short messages, often screenshots. Prefer small, safe changes pushed straight to the branch; explain
what changed and what to check after the deploy in simple words. Never ask for or repeat secrets; tell them to
paste keys directly into Vercel.
