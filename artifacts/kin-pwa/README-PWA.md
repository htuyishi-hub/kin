# KINN Android PWA workspace

This directory is an isolated copy of the tracked Android application source from `artifacts/kin`.

## Safety boundary
- Keep the original Android application in `artifacts/kin` unchanged.
- Make all browser/PWA-specific changes in this directory.
- Do not redirect, replace, or merge this app with the separate `app.kinn.ink` project.
- The intended marketing-site integration target is `kinn.ink/app`, through the marketing Vercel project only.
- Do not cache authenticated API responses, private profile data, messages, or other sensitive user content in the service worker.

This is a source snapshot, not yet a configured or validated web build. Web export, dependency compatibility, routing, authentication, and PWA installation still need to be implemented and tested before publishing.
