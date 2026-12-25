# KINN PWA browser release checklist

Run these checks against a dedicated HTTPS preview deployment, using test accounts and non-production test data. Record browser/device, result, and any issue before marking a check complete.

## Hosting and installation

- [ ] The preview serves the app at the dedicated domain root (`/`) without redirecting to the marketing home page or another KINN project.
- [ ] Refreshing and directly opening nested app routes works at the domain root.
- [ ] The web manifest loads and the browser offers installation/Add to Home Screen.
- [ ] Installed app opens in standalone display mode with the expected KINN icon and theme.
- [ ] Service worker installs and activates; static app shell can reopen offline after one successful online visit.
- [ ] API, authentication, Supabase, private profile, message, and call responses are not stored in Cache Storage.

## Accounts and onboarding

- [ ] Email sign-up/sign-in, sign-out, session restoration, and password recovery work.
- [ ] Google OAuth returns to the correct PWA callback and restores the session.
- [ ] Two-photo onboarding, photo permissions, upload, removal, and profile rendering work.
- [ ] Kinyarwanda/English language selection persists after reload.

## Core app

- [ ] Discover loads profiles and navigation works on narrow and desktop viewports.
- [ ] Likes, matches, and Chats load and update correctly.
- [ ] Social feed shows posts across member genders; likes/comments and media rendering work.
- [ ] Profile edits, photo/video uploads, settings, and account actions work.

## Messaging and support

- [ ] Match chat sends and receives readable text on two separate browser sessions.
- [ ] Existing message history remains readable; no raw `e2ee:v1:` payload is shown.
- [ ] Match-chat attachment upload, download, and opening work for each supported file type.
- [ ] Voice notes record, send, play, and stop correctly.
- [ ] KINN Help initializes secure device setup, sends and receives readable messages, and handles attachments in both directions.
- [ ] Admin/support can view and reply to test support conversations and retrieve permitted attachments.

**Security gate:** match-chat `e2ee:v1` currently derives a shared key from the match ID and a fixed application string. It is not genuine end-to-end encryption. Do not advertise match chat as E2EE or treat this as a completed security review.

## Calls and notifications

- [ ] Voice call connects between two browser users over HTTPS.
- [ ] Video call connects, displays both streams, and releases camera/microphone on exit.
- [ ] Browser permission-denied and device-unavailable states show a recoverable message.
- [ ] Notification permission is requested only after a clear user action.
- [ ] Web Push subscription registers with the API, delivery arrives, and notification click opens the correct in-app destination.
- [ ] Signing out detaches the browser's push subscription as intended.

## Release decision

- [ ] All critical checks pass in current Chrome desktop and at least one Android mobile browser.
- [ ] API environment variables, Supabase storage buckets, OAuth callback allowlists, LiveKit, and Web Push/VAPID configuration are confirmed for the deployment.
- [ ] No unresolved critical security, privacy, upload, authentication, or navigation issue remains.
- [ ] The PWA preview has been reviewed and the user explicitly approves production release.

A successful CI export alone does not satisfy this checklist.
