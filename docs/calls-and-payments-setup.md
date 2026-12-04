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

## MoMo

The payment flow currently creates a pending payment and prepares the USSD handoff. The actual MTN MoMo API credentials, callback/webhook verification, and automatic payment confirmation are intentionally not simulated. Add the official MoMo API credentials and callback URL to the API service, then connect verified provider callbacks to the existing payment fulfillment transaction.

Do not mark a payment as completed based only on a client response or a screenshot. Only a verified MoMo callback or an authorized payment review may issue call-time credits.

## Rebuild requirement

LiveKit uses native WebRTC modules and is not supported in Expo Go. Install KINN through a rebuilt Android APK after the LiveKit config plugins have run. The web app uses the LiveKit browser SDK.
