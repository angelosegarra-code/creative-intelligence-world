# Individual profile and continuing-learning release

Adds `/individual/` backed by existing users, sessions and journey records. New individuals have the client role and receive no professional membership. Existing coaches keep their real role and Studio permissions when they use paid individual access for their own growth.

Implemented: adult individual registration, existing verified email and recovery, shared sign-in, payment receipt matching to verified email, owned goals/revisions/pause, challenges, experiments, reflections and learning. Reports link to the individual workspace; adaptive guidance can be edited and explicitly saved as a challenge. Sharing and organizational routes are not exposed through this namespace.

Signed Stripe fulfillment now uses the official SDK's local `Stripe.webhooks.constructEvent`. No server API credential is needed for incoming signed payments. Optional historical receipt lookup still requires a restricted credential. Preserve the existing $19.95 link and all lifetime entitlements.

Adaptive prompt v2 forbids treating one observation as proof. Private production AI is gated on `CI_GEMINI_PAID_READY=yes`, which must only be set after checking the actual Google project's paid data handling. Existing recorded fictional responses remain unchanged.

## Cost constraint

The user has questioned additional costs. No upgrade or credit purchase is authorized. Keep existing infrastructure unchanged. Render's free web service sleeps and lacks shell access; its $7/month upgrade is OPTIONAL and has not been purchased. Gemini paid billing has not been activated. Do not send private customer content through the free Gemini tier, and do not describe prepared guidance as live AI. The existing database's $6/month plan remains unchanged.

## Validation and remaining activation

Tests use isolated local PostgreSQL and fictional accounts, covering the returning learning cycle, recovery/session revocation, verification, trusted payment matching, cross-owner/cross-origin rejection and preservation of existing coach roles. No real purchase or customer record was used.

Before production schema changes: restore-check the existing database export, then run the reviewed additive report/adaptive migrations over the existing private network. Never open the external database allowlist as a workaround. Confirm current Studio/network/organization behavior after deployment with flags off. Verify actual signed report-email delivery, then live paid receipt delivery without real purchases before changing the existing checkout redirect. Existing verification/recovery emails open the shared account page; users return to `/individual/` after confirming. Reconcile changes onto latest main without overwriting newer website work.

Not yet completed: production migration/restore verification, real report notification from Render, Stripe webhook registration and fulfillment, checkout redirect, paid-private Gemini activation and complete live end-to-end journey. No production database, live payment link, customer account or billable resource changed during this preparation.
