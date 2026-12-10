# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.

## Supabase Setup

1. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Restart the Vite server after changing environment variables.
2. In the Supabase SQL Editor, run [`supabase/setup.sql`](supabase/setup.sql). This creates or updates the product catalog (including optional product video URLs), image bucket, read/write policies, and seeds the current catalog. Re-run this script after pulling schema updates.
3. Create the admin account in Supabase Authentication and confirm its email address.
4. In [`supabase/grant-admin.sql`](supabase/grant-admin.sql), replace `admin@example.com` with that account's email, then run the script in the Supabase SQL Editor. The script adds the matching Auth user to `store_admins` and reports an error if the account does not exist.
5. Sign in to `/admin` with that account's email and password. Admin product changes and image uploads are stored in Supabase; storefront visitors can read published products without signing in.

## COD Order Review

Checkout uses Cloudflare Turnstile, a bot-check widget that issues a short-lived verification token. The `place-order` Edge Function checks that token with Cloudflare before accepting an order. Both keys must belong to the same Turnstile widget.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/turnstile), create a Turnstile widget and allow your storefront’s domain (and `localhost` if you need local development). Copy its **site key**.
2. Set `VITE_TURNSTILE_SITE_KEY=<your-site-key>` in the project-root `.env` for local work. For a hosted storefront, set the same variable in the hosting provider’s environment settings, then rebuild and redeploy the frontend. The site key is public; do not put the secret key here.
3. In Supabase Dashboard → **Edge Functions** → **Secrets**, add `TURNSTILE_SECRET_KEY` with that widget’s **secret key**. Never use a `VITE_` prefix for this secret. Local Edge Function development also needs this value in `supabase/functions/.env`.
4. Restart the Vite server after local frontend environment changes. Deploy `place-order` after changing function code; changing a Supabase secret takes effect without a function redeploy.
5. Run `supabase/setup.sql` in the Supabase SQL Editor, then deploy both functions with `supabase functions deploy place-order` and `supabase functions deploy meta-capi`. The function settings in `supabase/config.toml` allow public checkout submissions but require a valid JWT for Meta CAPI.
6. COD submissions are checked against the live product catalog and stored in the private admin review queue. Each request gets a stable database-generated Meta event ID. Approving a request rechecks and reserves stock, creates official orders, then sends one Meta CAPI Purchase event using the official order values. Rejected requests never become orders and do not send Purchase. Since approval happens later in the admin workflow, checkout does not fire a browser Purchase event.
7. Review requests from the new **Order Review** page in `/admin`. Enable Meta Pixel+CAPI in Admin settings to send Purchase events after approval.
8. The **Orders** page shows a separate table for each local calendar date. Admins can edit or delete an order; product and quantity changes, cancellations, and deletions adjust reserved stock. Editing or deleting an order does not retract a Purchase event already sent to Meta.

Checkout intentionally stays unavailable if either key is missing or Turnstile verification fails. Do not remove this check or use Cloudflare’s test keys on a live store.
