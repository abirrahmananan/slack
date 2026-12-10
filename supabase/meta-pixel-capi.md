# Meta Pixel + Conversions API setup

1. Run `supabase/setup.sql` in the Supabase SQL Editor. This creates the private settings table, the server-only Meta event idempotency table, and the admin-only row policies, then reloads the API schema cache. Wait for the script to complete successfully.
2. Link this folder to the correct Supabase project, then deploy the Edge Function:

   ```sh
   supabase link --project-ref <your-project-ref>
   supabase functions deploy meta-capi
   ```

   The project configuration requires a valid admin JWT for this function. The function verifies the user against `store_admins`, checks that the submission is approved, and reads the Meta token only on the server.
3. In `/admin`, open **Meta Pixel+CAPI**, enter the Pixel ID and Conversions API token, optionally add a Test Event Code, enable tracking, and save. If the table is still reported missing after setup succeeds, refresh `/admin` and try again.
4. To verify events, use Meta Events Manager's Test Events view with a test code, submit a COD request, approve it from **Order Review**, and remove the test code when verification is complete.

The browser Pixel sends PageView events. Purchase events are sent only by the Edge Function after admin approval; no Purchase event is fired when a customer submits the COD form. A server-side claim keyed by submission ID prevents concurrent or repeated requests from sending the same Purchase more than once. A confirmed Meta rejection can be retried; if delivery is uncertain (for example, a network timeout), the event is not sent again automatically to avoid a duplicate. The CAPI token is never stored in public `site_settings` or returned to the storefront.
