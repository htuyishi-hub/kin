# Group dating end-to-end verification

The API-level journey test is in `artifacts/api-server/scripts/group-dating-e2e.mjs`. It exercises the real API and database, not mocked handlers.

## Safety requirements

- Run this only against an isolated staging API/database. It creates two groups, invitations, a group match, messages, one accepted private-chat request, and one declined request. These records are intentionally left in the staging database for inspection.
- Do not point it at production. The script refuses the known production API host and requires an explicit mutation confirmation.
- Use four separate test accounts (A1, A2, B1, B2). All four must be signed in, active, and at least 18 years old. Identity verification, vouches, trust scores, and a shared city are not prerequisites for group dating.
- A1/A2 form one pair; B1/B2 form the other. The optional group location defaults to `Across KINN`.
- Keep access tokens in the shell environment or GitHub Actions secrets. Never commit tokens or paste them into chat, issues, or commits.

## Run

For a repeatable GitHub-hosted run, add these repository Actions secrets: `KINN_E2E_API_URL`, `KINN_E2E_USER_A1_TOKEN`, `KINN_E2E_USER_A2_TOKEN`, `KINN_E2E_USER_B1_TOKEN`, and `KINN_E2E_USER_B2_TOKEN`. Then open **Actions → Group Dating Staging E2E → Run workflow** and select the branch being validated. A city secret is not required.

From the repository root, the same script can also be run locally:

```bash
KINN_E2E_API_URL=https://YOUR-STAGING-API.example \
KINN_E2E_MUTATIONS_CONFIRMED=YES \
KINN_E2E_USER_A1_TOKEN="..." \
KINN_E2E_USER_A2_TOKEN="..." \
KINN_E2E_USER_B1_TOKEN="..." \
KINN_E2E_USER_B2_TOKEN="..." \
node artifacts/api-server/scripts/group-dating-e2e.mjs
```

The test prints a PASS line for each verified stage:

1. Create each group and accept its second member.
2. Discover the opposing group from both sides.
3. Send reciprocal likes and create the group match.
4. Confirm the match is visible to both groups.
5. Send a group message and read it from the other group.
6. Load the opposite group's members.
7. Send a private-chat request and accept it, verifying a private match is created.
8. Send a second private-chat request and decline it, verifying no private match is created.

A successful API E2E run does not replace checking Android UI behaviour, push notification delivery, or WebSocket delivery on real devices. Those require the staging app build and test accounts to be signed in on two devices.
