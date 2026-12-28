# Meta Pixel + Conversions API setup

## Meta access and roles

1. In Meta Events Manager, create or select the website Pixel/data source for the store. Verify the production website domain and make sure the Pixel belongs to the intended Business Portfolio and ad account.
2. In Business Settings, give the responsible business user or system user permission to manage the Pixel/data source. Give the app operator an authorized store-admin account in Supabase; only users listed in `public.store_admins` can save Meta settings or invoke the protected CAPI function.
3. Generate a Conversions API access token for that same Pixel/data source. Keep the token private. Do not put it in a `VITE_` variable, source file, browser request, or public `site_settings` row.

Meta may change the labels in Business Settings. The required outcome is permission to manage the chosen data source and an access token generated for that same source; ad-account access alone does not grant the app a CAPI token.

## Supabase and storefront configuration

1. Run `supabase/setup.sql` in the Supabase SQL Editor and confirm it finishes successfully. It creates the private CAPI settings and delivery tables, adds a unique Meta event ID to each order submission, and configures the admin-only policies. Run `supabase/grant-admin.sql` for each authorized store administrator.
2. Link this folder to the correct Supabase project and deploy both Edge Functions:

   ```sh
   supabase link --project-ref <your-project-ref>
   supabase functions deploy place-order
   supabase functions deploy meta-capi
   ```

   `place-order` verifies checkout with Turnstile. `meta-capi` requires a valid admin JWT and checks the account against `store_admins`; its Meta token stays server-side.
3. Sign in at `/admin`, open **Meta Pixel+CAPI**, enter the numeric Pixel ID and the token for that same Pixel, optionally enter a Test Event Code, enable tracking, and save. Leave the token field blank later to keep the stored token. If settings report a missing table after applying the SQL, refresh `/admin`.
4. Publish the production site with the correct Supabase project and public Pixel settings. Do not install a second copy of the Pixel in the hosting platform, tag manager, or page HTML; duplicate installations inflate events and complicate diagnostics.

## Event behavior

| Event | Source | When it is sent |
| --- | --- | --- |
| `PageView` | Browser Pixel | Storefront route visits; not sent on `/admin` |
| `ViewContent` | Browser Pixel | Product detail view |
| `AddToCart` | Browser Pixel | Customer adds a product to the cart |
| `InitiateCheckout` | Browser Pixel | Checkout opens with valid items |
| `Purchase` | Conversions API | An authorized admin approves the COD request and official orders are created |

COD form submission is only an order request, not a confirmed order, so it intentionally does **not** send `Purchase`. Rejected requests and cancelled orders do not count as purchases. The browser does not send Purchase; this avoids counting an unapproved order and avoids accidental browser/server duplicates. CAPI sends the verified order value in BDT, product IDs, quantities, and a stable event ID. Product IDs are the database UUIDs; they must match the IDs in a Meta catalog if catalog matching is used.

## Verify in Meta Events Manager

1. Open the selected data source's **Test Events** view and copy its current Test Event Code into the admin form. Save.
2. Browse a product page, add an item, and open checkout. Confirm `PageView`, `ViewContent`, `AddToCart`, and `InitiateCheckout` appear from the browser.
3. Submit a valid COD request, then approve it in **Order Review**. Confirm exactly one server `Purchase` appears. The admin result reports if Meta skipped, rejected, or already received the event.
4. Remove the Test Event Code from admin settings after the test. Test-code events are for diagnostics and should not be used for production reporting.

For ongoing verification, check the `meta-capi` Edge Function logs, `public.meta_capi_events` (delivery status), and Events Manager diagnostics. A confirmed Meta rejection is marked failed and can be retried from Order Review. A timeout or other uncertain delivery is not retried automatically, to avoid duplicate purchases. Meta accepts event times only within seven days; approve requests promptly and resolve older failed requests rather than repeatedly retrying them.

## Match quality and privacy

CAPI sends the submitted phone number, normalized customer name, country, browser identifiers (`_fbp` / `_fbc` when available), client IP, user agent, and event source URL. Direct identifiers are hashed as required by Meta; browser IDs, IP, and user agent are sent in their expected un-hashed forms. The checkout does not collect email, so email is not part of matching. Do not invent customer fields to raise event match quality. Keep Pixel/catalog product IDs aligned and review Meta's event diagnostics for missing or invalid parameters.

The IP address and other attribution data are personal data. Disclose the collection and Meta sharing in the store privacy notice and apply any consent requirements for the storefront's jurisdictions before enabling tracking. CAPI omits customer addresses and product names; its token is never returned to the storefront.
