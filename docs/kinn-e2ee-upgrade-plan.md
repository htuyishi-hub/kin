# KINN end-to-end encryption upgrade plan

Status: evaluation and implementation plan only. This document does not authorize deployment or production data changes.

## User-visible invariants

- Preserve KINN's existing screens, navigation, matching, profiles, social feed, account system, and chat presentation.
- Users continue to see ordinary readable messages; ciphertext and key-management details are never rendered.
- Encryption failures fail closed. Never send plaintext as a fallback and never render ciphertext as if it were a message.
- Render/Postgres and the API may store and route ciphertext and public device material, but never message plaintext or private identity/session keys.

## Current defects confirmed in the app

- Android and web `e2eeService.ts` derive an AES key from `kinn-match-secret:<matchId>` and a fixed salt. A match ID is not a secret and this is not end-to-end key agreement.
- The mobile app uses WebCrypto APIs whose availability in the deployed Hermes runtime has not been established.
- The web history loader decrypts all messages in one `Promise.all`; one failed decrypt can prevent the full history from being displayed.
- The support API currently stores ciphertext/key envelopes, but does not implement client-side identity generation, session establishment, or a cryptographic protocol.

## SDK candidate under evaluation

OpenE2EE `@open-e2ee/signal-protocol-sdk` is a candidate because its published documentation describes a pure-TypeScript Signal-style protocol for Expo/Hermes and browsers, with Expo and browser storage adapters and a custom-transport option.

It is not Signal Messenger/libsignal wire-compatible. The publisher states that the implementation has not been audited by an independent security firm. Treat it as a candidate requiring source review, threat-model review, dependency review, protocol-vector tests, and ideally an independent cryptographic review before production use.

The SDK's documented Expo support begins at Expo SDK 55 / React Native 0.83.6. Expo SDK 55 targets React Native 0.83.2, so the exact patch-level compatibility must be verified rather than assumed. The SDK documentation also describes browser IndexedDB storage as application-controlled storage, not a defense against same-origin XSS.

## Upgrade strategy

1. Keep all work on an isolated feature branch; do not merge or deploy during evaluation.
2. Upgrade Expo incrementally, one SDK major at a time, following Expo's upgrade guidance. Confirm the exact supported React Native patch, React, Expo module versions, and LiveKit/WebRTC plugin compatibility before changing the lockfile.
3. Produce and validate a reproducible pnpm lockfile. Do not use `--force`, `--legacy-peer-deps`, or unreviewed overrides to conceal peer conflicts.
4. Build a minimal isolated Android/Hermes crypto proof and a browser proof before integrating KINN chat.
5. Define an authenticated device identity assertion using KINN's existing Supabase-authenticated user identity; never trust a user ID supplied by the client alone.
6. Implement device registration, public prekey publication/fetch, encrypted envelope transport, per-device fan-out, acknowledgements, retry/idempotency, device revocation, and safe session persistence.
7. Use device-local SDK stores: Expo's SQLCipher-backed store for Android and the documented browser store for the web app. Review browser XSS, CSP, multi-tab concurrency, and origin boundaries.
8. Keep old `e2ee:v1` messages in a read-only legacy compatibility path. Do not attempt to decrypt old records with a new protocol or silently re-encrypt without both participants' trusted devices. If no valid legacy key exists, display a clear unavailable state, never raw ciphertext.
9. Add cross-platform tests for Android-to-web and web-to-Android, restarts, multiple devices, untrusted/rotated keys, tampering, replay, revoked devices, missing storage, offline delivery, and failed decryption.
10. Only after tests and review pass, prepare a release build for user testing. No automatic production rollout.

## Support-chat boundary

Support conversations must use the same cryptographic identity/session model with explicit user-device and authorized support-device recipients. Authorized support devices can decrypt support messages; this must be disclosed honestly. Internal admin notes remain separate and server-side.

## Non-goals

- No redesign or navigation changes.
- No changes to matching, profiles, discovery, or the overall app structure.
- No plaintext fallback, server-side private-key escrow, or match-ID-derived shared keys.
- No production database migration or deployment during the evaluation phase.
