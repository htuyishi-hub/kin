# KINN PWA workspace

This is the isolated browser/PWA copy of the KINN application. All browser-specific changes belong under `artifacts/kin-pwa`; the Android source under `artifacts/kin` must remain untouched by PWA work.

## Boundaries

- Keep this PWA branch separate from Android release work.
- The production PWA origin is `https://ap.kinn.ink`; keep it isolated from the marketing site and native Android release.
- The PWA is intended to run at the root of its own dedicated HTTPS domain, in a separate Vercel project.
- The service worker may cache static app assets only. It must never cache authenticated API responses, Supabase data, private profiles, messages, or call data.

## Build and validation

From the repository root, using Node.js 22 and pnpm 10.33.2:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck:libs
pnpm --filter @workspace/kin-pwa run typecheck
pnpm --filter @workspace/kin-pwa run build:web
```

The Expo web export is written to `artifacts/kin-pwa/dist-web`. The GitHub Actions workflow `Validate isolated KINN PWA` verifies dependency installation, library declarations, PWA TypeScript, web export, and the presence of the HTML, manifest, and service worker. A passing workflow confirms build integrity; it does not replace real-browser acceptance testing.

## Deployment

The preview workflow is manual and preview-only. It requires the GitHub Actions secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` to point to a dedicated PWA Vercel project. Do not point these secrets at the marketing, Android, or admin projects. No production alias is assigned by this workflow.

The app is configured to run at `/` on its dedicated domain (manifest start URL and scope, HTML metadata, and service-worker scope). Configure the Vercel project to serve the exported static files from the domain root. Do not mount it under `/app/` or point it at another KINN project.

## Configuration and browser requirements

- Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for the intended Supabase project.
- Set `EXPO_PUBLIC_API_URL` to the intended KINN API origin; the code currently has a Render fallback for development.
- Register the final PWA origin and callback URL with the configured authentication provider before testing OAuth.
- Browser push requires the API's Web Push/VAPID configuration and HTTPS.
- Browser voice/video calling requires HTTPS, camera/microphone permission, and a working LiveKit WebRTC deployment.

## Security and release status

The KINN Help chat has a separate per-device key-envelope implementation. The current match-chat `e2ee:v1` service derives a shared key from the match ID and a fixed application string; it encrypts message payloads but is **not genuine end-to-end encryption**. Do not describe match chat as end-to-end encrypted or make that security promise until a proper authenticated per-device key exchange is implemented and tested across Android and web.

The PWA has passed its automated typecheck and static web-export workflow. It is **not yet approved for public release** until the browser acceptance checks in [RELEASE-CHECKLIST.md](./RELEASE-CHECKLIST.md) pass on the actual hosted preview, including authentication, uploads, chat, calls, notifications, installability, and offline shell behavior.

## Workspace integration

This PWA is maintained in `artifacts/kin-pwa/` on the repository `main` branch. Its workspace importer is recorded in the root `pnpm-lock.yaml`; install dependencies from the repository root with `pnpm install --frozen-lockfile`.
