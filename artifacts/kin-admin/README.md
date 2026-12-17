# kinn Admin

This folder is the independently deployable KINN Admin frontend. It is a separate Vercel project and does not replace, move, or change the consumer app. It authenticates against the existing Supabase project and asks the API to verify that the signed-in user is authorized before showing admin queues.

## Vercel project setup

Create a new Vercel project using the existing `htuyishi-hub/kin` repository and set:

- **Project name:** `kinn-admin`
- **Root Directory:** `artifacts/kin-admin`
- **Framework Preset:** Vite
- **Build Command:** `pnpm --filter @workspace/kin-admin build`
- **Output Directory:** `dist`
- **Install Command:** `pnpm install --frozen-lockfile`

Keep the Root Directory set to this folder. Vercel will use the repository's pnpm workspace and lockfile to resolve the shared `@workspace/i18n` package, while building and publishing only this app.

## Environment variables

Set these in the Vercel project's Production and Preview environments:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (public Supabase anon/publishable key; never use a service-role key)
- `VITE_API_URL` (Render API origin, without a trailing slash)

The API server must include each administrator's Supabase user ID in `ADMIN_USER_IDS`. The app uses the API's existing CORS configuration.

## Build locally

From the repository root:

```sh
pnpm --filter @workspace/kin-admin build
```

The deployable static output is `artifacts/kin-admin/dist`. For local development:

```sh
pnpm --filter @workspace/kin-admin dev
```

## Important separation

This is a frontend-only deployment. Supabase remains the authentication/database provider and the existing Render service remains the API. Do not deploy the API from this Vercel project, and do not change the main KINN app's Vercel project or domain when configuring this project.
