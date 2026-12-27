# KINN

KINN is an adult-focused dating and social connection platform being developed with an East African audience in mind. The product brings profile discovery, social activity, dating interests, conversations and member controls into one experience.

**Project status:** Active development. A successful build confirms that the relevant code compiles and bundles; it does not, by itself, certify production behaviour or end-to-end functionality.

- **Web app:** https://ap.kinn.ink
- **Primary development repository:** https://github.com/Honore23/kin
- **Deployment mirror:** https://github.com/htuyishi-hub/kin

## Product structure

The primary navigation is intentionally kept in this order:

1. **Discover** — browse eligible profiles and express interest.
2. **Social** — community content, posts, stories and trending activity.
3. **Likes** — incoming and outgoing interest, compliments and match requests.
4. **Chats** — conversations and existing matches.
5. **Profile** — member identity, profile editing, media, preferences, privacy and account controls.

Dating likes/matches and social follows are separate relationship types. Discovery controls must not silently remove existing matches or conversations.

## Current development status

**Last status review:** 4 December 2026  
**Last implementation commit reviewed:** `c27293564be4cb9241cf5312ad2f18c630463730`

| Area | Current state | What remains |
|---|---|---|
| Profile | Profile overview, editing areas, media management, preview, preferences, verification and membership sections are present. Photo ordering/primary selection and transactional deletion are implemented. Pause/resume controls are connected to the existing API. | Complete real-account testing: upload, six-photo limit, two-photo minimum, reorder/primary persistence, public visibility, privacy behaviour, verification lifecycle and language coverage. |
| Discover | Discovery and matchmaking code already exist. | Validate filters, candidate eligibility, privacy rules and behaviour across all discovery surfaces. |
| Social | Feed and social-content functionality exist in the codebase. | Verify posts, stories, reactions/comments, follow behaviour and moderation together. |
| Likes | Interest and match-request flows exist in the codebase. | Verify incoming/outgoing states, proposal eligibility, counts, duplicates and server-authoritative outcomes. |
| Chats | Messaging and match/conversation functionality exist in the codebase. | Verify real-time delivery, unread state, voice notes, reactions, read receipts and continuity when discovery is paused or hidden. |
| Membership | Marriage Room and membership entry points exist. | Payment history and cancellation must wait for supported payment APIs; show only confirmed entitlements and expiry data. |
| Video media | A preparation/disabled state is used rather than a fake uploader. | Do not enable uploads until private storage, authenticated APIs, validation, moderation, playback and deletion are ready. |

### Immediate milestone: Profile v1

The current development priority is to finish and verify the agreed Profile scope before treating it as stable. A visible control is not proof that its behaviour works.

Profile acceptance checks:

- [ ] Photo upload and deletion work with the six-photo ceiling and two-photo minimum.
- [ ] Primary photo and custom order survive refresh and a new sign-in.
- [ ] The profile preview matches what another eligible member can actually see.
- [ ] Incognito, Hide from People, Snooze/pause, read receipts and Free Tonight persist and have the intended server-side effect.
- [ ] Existing matches and chats remain available when discovery visibility is changed.
- [ ] Verification works through submission, pending, rejection/resubmission and approval.
- [ ] Profile editing and completion indicators reflect saved data; optional answers remain optional.
- [ ] English and Kinyarwanda screens have no missing or misleading text.
- [ ] Loading, empty, success and error states work on small mobile screens.

Track the active checks in [TODO.md](TODO.md). The detailed product requirements and implementation history are in [docs/KINN_IMPLEMENTATION_PLAN.md](docs/KINN_IMPLEMENTATION_PLAN.md).

After Profile v1 is accepted, the next product focus is Discover, followed by Social, Likes and Chats. International EAC expansion comes after the core experience and country-specific requirements have been verified.

## Technology and repository layout

This is a pnpm monorepo using Node.js 22 and pnpm 10.33.2.

| Path | Responsibility |
|---|---|
| `artifacts/kin` | Expo / React Native mobile application |
| `artifacts/kin-web` | Vite / React web application |
| `artifacts/api-server` | Express REST API and WebSocket server |
| `artifacts/kin-admin` | Administrative application |
| `artifacts/supabase` | Supabase-related project assets and configuration |
| `lib/db` | Shared database schema and Drizzle models |
| `lib/i18n` | Shared translations and i18next configuration |
| `lib/api-spec` | API specification |
| `lib/api-zod` | Shared API validation/types |
| `lib/api-client-react` | Generated React API client |
| `docs` | Product plans, technical audits and development documentation |

The applications use React and TypeScript. The mobile app uses Expo/React Native; the web app uses Vite; the API uses Express. Supabase is used for supported authentication, database and storage integrations, with Drizzle models in the shared database package.

### Languages

The supported application languages are:

- English (`en`)
- Kinyarwanda (`rw`)

User-facing strings should use the shared translation library in `lib/i18n`. Do not introduce hard-coded interface copy or show both languages side by side.

## Getting started

### Requirements

- Node.js 22
- pnpm 10.33.2
- Git
- The environment variables required by the app/API services you intend to run

### Install dependencies

From the repository root:

```bash
pnpm install --frozen-lockfile
```

### Build and validate

Run the same core build steps used by the web validation workflow:

```bash
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/kin-web run build
```

Useful development commands:

```bash
# Web app
pnpm --filter @workspace/kin-web run dev

# API server (requires its local environment configuration)
pnpm --filter @workspace/api-server run dev

# Native Expo app (requires its environment configuration)
pnpm --filter @workspace/kin exec expo start
```

The root `pnpm run typecheck` command runs workspace library and package type checks. It is separate from the current CI validation workflow; a successful production build should not be described as a clean full-repository type-check.

## Continuous integration and repository workflow

GitHub Actions currently provides:

- **Validate KINN web app** — installs the locked dependencies, builds workspace library declarations, builds the API server and builds the KINN web app.
- **Build Android APK** — supports a manual workflow dispatch and runs on configured mobile-app/library changes to `main`.
- **Sync to deployment repository** — synchronizes the source repository's pushed ref to `htuyishi-hub/kin`.

The canonical write target for this project is `Honore23/kin`. The `htuyishi-hub/kin` repository is the deployment mirror. Check the sync workflow and compare the two `main` commit SHAs before assuming a change has reached the deployment repository.

The latest Profile implementation reviewed here passed the web/API validation workflow and synchronized to the deployment mirror at commit `c27293564be4cb9241cf5312ad2f18c630463730`. This is build/sync evidence, not proof of a successful live deployment or end-to-end test. The Android workflow is configured separately; verify its run for the commit being released.

## Development and safety rules

- Preserve the five primary destinations and their order.
- Keep optional compatibility questions optional. A skipped answer means unknown, not a negative answer.
- Enforce account eligibility, age, verification, blocks and discovery privacy on the server—not only in the UI.
- Keep Snooze, Incognito, Hide Person, Block and Report distinct. Discovery visibility changes must not accidentally delete existing conversations.
- Do not claim a feature is complete until its UI, API, persistence, authorization and relevant tests have been checked.
- Review schema changes and versioned Supabase migrations before deployment. Never run production SQL or migrations without explicit approval.
- Never commit credentials, API keys, tokens or passwords. Keep local environment files out of Git.
- Follow the repository's [AGENTS.md](AGENTS.md) for implementation, localization and security conventions.

## Documentation

- [Development board](TODO.md)
- [Product implementation plan and implementation log](docs/KINN_IMPLEMENTATION_PLAN.md)
- [Onboarding, compatibility and privacy plan](docs/KINN_ONBOARDING_COMPATIBILITY_PRIVACY_PLAN.md)
- [Phase 0 technical audit](docs/KINN_PHASE_0_TECHNICAL_AUDIT.md)
- [Agent and contributor guidelines](AGENTS.md)
