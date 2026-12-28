# Shoulder Slack storefront

React storefront for Shoulder Slack, backed by Supabase Auth, Database, Storage, and Edge Functions. It supports product browsing, cash-on-delivery order review, and optional Meta Pixel + Conversions API tracking.

## Local development

1. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_TURNSTILE_SITE_KEY`. Restart Vite after changing environment variables.
2. In the Supabase SQL Editor, run [`supabase/setup.sql`](supabase/setup.sql). It creates the catalog, admin-only order tables and policies, and public product image/video buckets. The script is designed to be re-run safely.
3. Create and confirm the store administrator in Supabase Auth. Replace `admin@example.com` in [`supabase/grant-admin.sql`](supabase/grant-admin.sql) with that account's email, then run the script.
4. Add `TURNSTILE_SECRET_KEY` to Supabase Edge Function secrets. Deploy both functions with the Supabase CLI.
5. Run `npm run dev`, then sign in at `/admin`.

The catalog supports T-Shirt, Wallet, and Gadget product types. Re-running the updated `supabase/setup.sql` moves existing products in categories named `Gadget` or `Gadgets` from the legacy Wallet type to Gadget.

The Turnstile site key is public and belongs in the Vite environment. Its secret key must stay in Supabase secrets. Production builds intentionally fail when required public settings are missing or still contain the example placeholders.

## Production deployment

1. Configure the three public Vite variables from `.env.example` in Vercel's production environment. Use the production Supabase project and a Turnstile widget that allows the production domain.
2. Apply the current `supabase/setup.sql` to the Supabase project, and confirm only intended administrators are listed in `store_admins`.
3. Set `TURNSTILE_SECRET_KEY` in Supabase secrets. Keep Meta's Conversions API token in the admin-only `meta_pixel_settings` table; never expose server secrets through `VITE_` variables.
4. Deploy `place-order` and `meta-capi` with `supabase functions deploy`. `place-order` is public but requires server-verified Turnstile; `meta-capi` requires an authenticated admin.
5. Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, and `npm audit`. Configure Vercel to build with `npm run build` and serve `dist`.
6. Smoke-test direct navigation to `/product/<id>`, `/cart`, and `/admin`, then submit a test order and review Supabase and Meta logs before announcing launch.
7. Publish owner-approved privacy, terms, delivery, and returns policies, and replace the footer's placeholder links. Disclose checkout IP collection and Meta sharing; confirm any required tracking consent before enabling Pixel/CAPI.

## Messenger webhook

The Vercel endpoint at `/api/messenger/webhook` verifies Meta's challenge and signed Page events, then records supported incoming text messages. Successful challenge checks and signed POST deliveries are separately timestamped in the existing admin-protected `ai_activity_logs` table; the status endpoint reports those timestamps separately from persisted messages. Apply the updated `supabase/setup.sql` to add its transaction-safe message persistence function. No new table or RLS policy is needed for webhook diagnostics.

Configure these as server-side Vercel environment variables: `META_VERIFY_TOKEN`, `META_APP_SECRET`, `META_PAGE_ID`, `SUPABASE_URL`, and `SUPABASE_SECRET_KEY`. `SUPABASE_SERVICE_ROLE_KEY` is accepted only as a backward-compatible fallback. Never use a `VITE_` prefix for these values. This phase does not send replies and does not require `META_PAGE_ACCESS_TOKEN`.

### Debugging deliveries

In the Meta App Dashboard, configure the Page webhook callback as `https://<production-domain>/api/messenger/webhook` (not `/api/messenger/status`) and use the matching verify token. A `subscribed_apps` listing confirms Page field subscriptions, but not that a delivery reached Vercel. For a Development Mode test, add the sending Facebook account as an app tester/developer/admin, have them accept the role invitation, then send a text message to the subscribed Page. Check Vercel logs for the webhook's method, route, HTTP status, and safe error category. The Admin status distinguishes the recorded verification handshake, signed POST delivery, and stored incoming message. Postbacks/referrals can be delivered but are intentionally not stored as incoming text messages.

## Cash-on-delivery workflow

Checkout uses Cloudflare Turnstile, a short-lived verification token checked by the `place-order` Edge Function. Both Turnstile keys must belong to the same widget. Never use a `VITE_` prefix for the secret key or Cloudflare's test keys on a live store.

Order submissions are priced and checked against the live catalog on the server, then held in the private admin review queue. Approval rechecks and reserves stock, creates official orders, and may send a Meta Purchase event; rejected requests do not create orders. Since approval happens later, checkout does not send a browser Purchase event. Editing or deleting an order adjusts reserved stock but cannot retract a Purchase event already sent to Meta.
