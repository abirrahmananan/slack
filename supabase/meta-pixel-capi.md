# Meta Pixel + Conversions API setup

1. Run `supabase/setup.sql` in the Supabase SQL Editor. It creates or updates the private settings and event tables, adds a database-generated unique `meta_event_id` to each order submission, and configures the admin-only row policies. Wait for the script to complete successfully.
2. Link this folder to the correct Supabase project, then deploy the Edge Function:

   ```sh
   supabase link --project-ref <your-project-ref>
   supabase functions deploy meta-capi
   ```

   The project configuration requires a valid admin JWT for this function. The function verifies the user against `store_admins`, checks for an approved submission and non-cancelled official orders, and reads the Meta token only on the server.
3. In `/admin`, open **Meta Pixel+CAPI**, enter the Pixel ID and Conversions API token, optionally add a Test Event Code, enable tracking, and save. If the table is still reported missing after setup succeeds, refresh `/admin` and try again.
4. To verify events, use Meta Events Manager's Test Events view with a test code, submit a COD request, approve it from **Order Review**, and remove the test code when verification is complete.

The browser Pixel sends deduplicated PageView events. Because checkout requests remain pending until an administrator creates official orders, the storefront does not fire a browser Purchase; CAPI sends Purchase only after approval. Checkout stores a validated client IP from the first `x-forwarded-for` entry when the hosting proxy supplies one; CAPI sends it un-hashed as `client_ip_address`. This is personal data, so disclose the collection and Meta sharing in the store's privacy notice and configure any required consent before enabling tracking. Each request receives a separate database-generated event UUID, and the same UUID is returned to the checkout client and used for every server retry. A unique database claim prevents concurrent or repeated CAPI sends. A confirmed Meta rejection can be retried; uncertain delivery (for example, a network timeout) is not retried automatically to avoid duplicates. The CAPI token is never stored in public `site_settings` or returned to the storefront. CAPI parameters use official order records and omit addresses and product names.
