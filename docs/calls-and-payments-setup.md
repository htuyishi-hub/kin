# KINN calls and payments configuration

The call experience is implemented around authenticated match rooms. Keep all LiveKit secrets and MoMo credentials on the API server; never place them in the Android or web app environment.

## LiveKit API server secrets

Set these on the KINN API service:

- `LIVEKIT_URL`: LiveKit project WebSocket URL (for example, `wss://your-project.livekit.cloud`)
- `LIVEKIT_API_KEY`: server-side LiveKit API key
- `LIVEKIT_API_SECRET`: matching server-side API secret

The API issues short-lived participant tokens only after checking that the signed-in member belongs to an active match. The room name is derived from the match ID; the client never receives the API secret.

## Call-time policy

- Each match pair receives a shared allowance of 120 seconds of free video calling.
- Voice calls require purchased call-time credits.
- The default paid extension grants 300 seconds (5 minutes).
- Configure `CALL_EXTENSION_PRICE_RWF` on the API service before enabling paid call extensions.
- Optionally set `CALL_EXTENSION_SECONDS` (60–3600 seconds; defaults to 300).

The server reserves paid seconds, tracks actual duration, refunds unused reserved seconds when a caller ends early, and removes both participants when the session limit is reached. The clients also show a live countdown and poll the server.

## MTN MoMo Collection API

The API server now has a real Collection `requesttopay` client, token caching, transaction-status polling and a callback endpoint. Keep these values on the API server only:

- `MOMO_BASE_URL`: the exact base URL supplied for the KINN Rwanda MoMo account
- `MOMO_USER_ID`: partner-portal user ID (or the sandbox API user)
- `MOMO_CREDENTIAL_TOKEN`: partner-portal credential token (or sandbox API key)
- `MOMO_COLLECTION_SUBSCRIPTION_KEY`: Collection product subscription key
- `MOMO_TARGET_ENVIRONMENT`: `mtnrwanda` for Rwanda production or `sandbox` for sandbox
- `MOMO_CURRENCY`: `RWF` for Rwanda production; set the sandbox currency required by MTN
- `MOMO_CALLBACK_URL`: optional public callback URL, `https://your-domain/api/payments/momo/callback`
- `CALL_EXTENSION_PRICE_RWF`: the agreed price for the default five-minute extension

The Rwanda target environment is `mtnrwanda`. MTN's platform and base URL can vary during its platform migration, so use the base URL MTN confirms for the KINN merchant account rather than assuming a global hostname. The callback host must match the host registered to the MoMo API user.

The server creates a pending payment, sends the Collection request-to-pay call, and stores the MoMo reference. The callback is not trusted on its own: KINN checks the transaction status directly with MTN and verifies the external payment ID and amount before fulfilling the purchase. Clients can also poll the payment-status endpoint if a callback is delayed.

Do not mark a payment as completed based only on a client response or a screenshot. Only a verified MTN status response or an authorized payment review may issue call-time credits.

## Rebuild requirement

LiveKit uses native WebRTC modules and is not supported in Expo Go. Install KINN through a rebuilt Android APK after the LiveKit config plugins have run. The web app uses the LiveKit browser SDK.
