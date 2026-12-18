# Integrated ecosystem deployment — private production release completed

This release combines the institutional Coach Studio modules with the network profile modules on one origin. The live main website is preserved. The completed Render export from 2026-12-16 06:44 UTC was downloaded privately and restored into isolated PostgreSQL 18.7. All 18 original tables retained identical row hashes after the additive migration. No private backup contents are committed.

## Reproduce isolated verification

```
npm ci --prefix coach-app
npm ci --prefix coaching-network-prototype
npm run test:ecosystem --prefix coach-app
npm test --prefix coaching-network-prototype
```

The ecosystem harness starts a loopback PostgreSQL 18 instance, creates only test databases, runs 23 Studio/integration tests, then stops and removes synthetic storage. It does not read DATABASE_URL or contact Render production. It requires Linux/macOS supported by embedded-postgres. Native package symlinks are repaired automatically inside the package's test installation. Production installs omit this development dependency.

## Before deployment

1. Sign in to Render and create a logical export on the existing database Recovery page. Wait for a completed export, record its reference and download privately. Confirm PITR coverage. Do not change the external allowlist.
2. Use the existing Render service's internal connection. Inspect existing schema and account table contract privately; never copy credentials into source, chat or logs.
3. Review the additive migration. It creates the coaching_network schema/tables, retains Studio identity, adds existing institutional tables as needed, uses an advisory lock/transaction, and checks account counts. The migration contains permissions for newly created network objects; do not alter existing database networking or users.
4. Apply `npm run db:ecosystem --prefix coach-app` only with a verified CI_ECOSYSTEM_BACKUP_REFERENCE in the existing service environment. This does not seed demonstration users or a reviewer. Production reviewer identity must be explicitly provisioned for the owner; never use the shared demo account.

## Existing service configuration, after readiness checks

Use the existing ci-world-coach-studio service, same workspace/region/database. Root directory must include both coach-app and coaching-network-prototype; do not point at a child-only build context.

Build: `npm ci --omit=dev --prefix coach-app && npm ci --omit=dev --prefix coaching-network-prototype`
Start: `node coach-app/ecosystem-server.mjs`
Health: `/health`

Keep existing DATABASE_URL and credentials unchanged. Set CI_ECOSYSTEM_ORIGIN to the existing HTTPS service origin and CI_ECOSYSTEM_SCHEMA_READY=yes only after migration verification. CI_ECOSYSTEM_PUBLIC=approved controls the public route; it is not a substitute for a privacy/security review or working account recovery. Do not remove staging restrictions until the real-client readiness checks pass. No service upgrade or paid resource is required by the code; the existing free web service may sleep.

## Service behavior

- `/` and Studio API retain existing private customer records and ownership rules.
- `/network/`, `/network/account`, `/network/dashboard`, `/network/admin` and `/network/coaches/<slug>` reuse the same cookie and hashed session table.
- Directory signup never auto-grants Studio eligibility. Membership proposals and lifetime access flags are preserved; no billing is activated.
- Network public profiles contain professional fields only. Photos require publication review. Demo seeding and the shared demo management interface are disabled in public mode.
- Three advisor / fifteen active participant limits match the existing pilot. The 30-day pilot activation/payment lifecycle still needs operator entitlement handling; it is not made automatic by this release.

## Rollback

Keep the previous deployed Studio commit and environment. Roll back the application entry point/branch if checks fail. The additive network tables may remain dormant; do not drop data as rollback. If recovery is required, use the verified export/PITR via the documented Render workflow and seek approval before any destructive restoration or paid recovery instance.

## Still incomplete

Owner reviewer setup, SMTP or equivalent secure account recovery, account email verification, invitations delivery, commercial entitlement reconciliation, genuine consenting participant validation, and physical Android browser checks. Real account onboarding should remain closed until these are verified. Existing public coaching/team offers can continue through their established inquiry and payment routes.

## Backup verification on December 16

Render logical export `2026-12-16T06:44Z` completed. Local restore succeeded using pg_restore 17.12 into isolated PostgreSQL 18.7. The restored production schema contained 18 public tables. All original records remained byte-equivalent through row hashes after the migration, which added eight network tables and seven institutional tables. PITR showed a three-day window; logical exports are retained for at least seven days. No external database allowlist or credentials were changed.

The private release uses the existing staging gate for BOTH Studio and `/network/`. An anonymous mounted-network registration attempt is rejected in automated testing. Keep `CI_ECOSYSTEM_PUBLIC` unset until account recovery, owner reviewer provisioning, client privacy validation and entitlements are ready.

For the single backed-up release only, the start command may explicitly run `node coach-app/ops/migrate-ecosystem.mjs && exec node coach-app/ecosystem-server.mjs`. After verifying the deployment, restore the ordinary start command to `node coach-app/ecosystem-server.mjs`, which never migrates during startup.

## Approved private production release

The founder explicitly approved the backed-up additive migration and private deployment. Render deployment `dep-dch3k8s0916s739rj7ig` became live on December 16 at 07:14 UTC / 14:14 Jakarta from commit `c515067e4a7fdc938938ec5d8c65738ee5aceee9`. Logs confirmed the migration account-count preservation check and application readiness. Health returned HTTP 200; anonymous network and Studio API requests returned HTTP 401.

The saved start command is now `node coach-app/ecosystem-server.mjs`; ordinary restarts do not migrate. Root is `.`, build installs both packages with dev dependencies omitted, health path is `/health`, branch is the integration branch. Auto-deploy is OFF during controlled rollout. Keep original DATABASE_URL and staging credentials. CI_ECOSYSTEM_SCHEMA_READY is yes; CI_ECOSYSTEM_PUBLIC is not set.

The initial automatic review rejection was resolved by the founder’s explicit approval; it is not a remaining migration blocker. The second deployment `dep-dch3l2pksfps738db4jg` became live at 07:16 UTC / 14:16 Jakarta. Logs confirmed ordinary server startup without a migration command, and the PostgreSQL/shared-identity health endpoint remained healthy. Keep all remaining public readiness requirements in place.
