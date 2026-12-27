# Individual profile and continuing-learning release

Adds `/individual/` backed by existing users, sessions and journey records. New individuals have the client role and receive no professional membership. Existing coaches keep their real role and Studio permissions when they use paid individual access for their own growth.

Implemented: adult individual registration, existing verified email and recovery, shared sign-in, payment receipt matching to verified email, owned goals/revisions/pause, challenges, experiments, reflections and learning. Reports link to the individual workspace; adaptive guidance can be edited and explicitly saved as a challenge. Sharing and organizational routes are not exposed through this namespace.

Signed Stripe fulfillment now uses the official SDK's local `Stripe.webhooks.constructEvent`. No server API credential is needed for incoming signed payments. Optional historical receipt lookup still requires a restricted credential. Preserve the existing $19.95 link and all lifetime entitlements.

Adaptive prompt v2 forbids treating one observation as proof. Private production AI is gated on `CI_GEMINI_PAID_READY=yes`, which must only be set after checking the actual Google project's paid data handling. Existing recorded fictional responses remain unchanged.

## Cost constraint

The user has questioned additional costs. No upgrade or credit purchase is authorized before January 3, 2027. Reassess necessity and exact costs on that date; do not treat the date as an automatic purchase instruction. Keep existing infrastructure unchanged. Render's free web service sleeps and lacks shell access; its $7/month upgrade is OPTIONAL and has not been purchased. Gemini paid billing has not been activated. Do not send private customer content through the free Gemini tier, and do not describe prepared guidance as live AI. The existing database's $6/month plan remains unchanged.

## Validation and remaining activation

Tests use isolated local PostgreSQL and fictional accounts, covering the returning learning cycle, recovery/session revocation, verification, trusted payment matching, cross-owner/cross-origin rejection and preservation of existing coach roles. No real purchase or customer record was used.

Before production schema changes: restore-check the existing database export, then run the reviewed additive report/adaptive migrations over the existing private network. Never open the external database allowlist as a workaround. Confirm current Studio/network/organization behavior after deployment with flags off. Verify actual signed report-email delivery, then live paid receipt delivery without real purchases before changing the existing checkout redirect. Existing verification/recovery emails open the shared account page; users return to `/individual/` after confirming. Reconcile changes onto latest main without overwriting newer website work.

Not yet completed: production migration/restore verification, real report notification from Render, Stripe webhook registration and fulfillment, checkout redirect, paid-private Gemini activation and complete live end-to-end journey. No production database, live payment link, customer account or billable resource changed during this preparation.

## Combined release verification

On the December 27, 2026 preparation, `node ops/run-isolated-verification.mjs` completed with **89 tests passed, 0 failed, 0 skipped**, using isolated PostgreSQL. The existing simulation covered three individuals, five coaches, ten coaching clients, one institutional administrator, two advisors and six participants. Shared sign-in, publication, photographs, private records and returning sessions were checked. A separate network package run (`node --test network-http.test.mjs network-simulation.test.mjs pilot-information.test.mjs`) passed all eight tests.

The new mounted-service integration test covers a signed fictional paid event (including rejection of a forged event and durable deduplication), new individual verification through the actual shared network endpoint, sign-in, verified-email purchase matching, queued profile generation, a fixed report-ready notification to a fake delivery adapter, explicit challenge adoption, experiment/reflection/learning, changed-goal guidance using a fake provider, application restart, and returning account persistence. Studio stays behind its existing staging gate. These are local simulations, not proof of a real checkout, real Google mail delivery, live Gemini processing or a production migration.

Shared verification and recovery pages now offer a clear route back to the individual workspace when individual access is enabled. Existing professional sign-in and role checks remain unchanged. Individual/profile/adaptive page URLs without a trailing slash redirect to their canonical pages. Graceful shutdown now waits for active report and adaptive workers before closing the database pool; a delayed-worker test verifies that the connection remains available until that work finishes.

No paid service upgrade, production deployment, database change, checkout redirect or live webhook activation occurred during this verification. Recheck actual production state and obtain a fresh verified backup before any eventual migration; an old export may have expired by the intended launch date.
