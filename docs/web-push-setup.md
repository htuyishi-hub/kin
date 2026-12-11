# Browser Web Push setup

The KINN web client uses the browser Push API and the API server sends encrypted
Web Push payloads. Browser subscriptions are stored in the private
`push_subscriptions` table; the table has row-level security enabled and direct
access is revoked from Supabase `anon` and `authenticated` roles.

## VAPID keys

Generate a matching P-256 key pair on a trusted local machine:

```sh
node scripts/generate-vapid-keys.mjs
```

Add the three printed values to the **KINN API Render service**
(`https://kin-x81d.onrender.com`), not the separate legacy media service:

- `WEB_PUSH_VAPID_PUBLIC_KEY`
- `WEB_PUSH_VAPID_PRIVATE_KEY`
- `WEB_PUSH_VAPID_SUBJECT`

The private key must remain server-side. Never add it to Vite or Expo
`EXPO_PUBLIC_*` variables, source control, or client bundles. The public key is
returned to an authenticated web client by
`GET /api/notifications/web-push/public-key`.

## Database

The API startup schema bootstrap creates the subscription table and message
idempotency index idempotently. The corresponding SQL migration is
`lib/db/drizzle/0027_web_push_subscriptions.sql`. Apply it through the normal
database migration process when managing the schema outside API startup.

## Behaviour

- Each signed-in web-app visit checks browser permission and the existing
  service-worker subscription.
- Granted permission is reused; the browser is not prompted again.
- A missing subscription is created and synchronized with the authenticated API.
- Permission must be requested from a user gesture when the browser has not
  decided yet.
- Logout removes the server association and unsubscribes that browser.
- Revoked permission and expired push endpoints are cleaned up.
