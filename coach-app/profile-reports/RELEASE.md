# Owned Creative Intelligence Profile delivery — development release

This branch adds a separate replacement for the paid individual assessment flow. It does not change any price, Stripe link, production database, existing lifetime membership, existing quiz, or deployed Google Apps Script project. Make and Tally have not been disabled.

## Customer experience

Verified CI World account → existing purchase/lifetime entitlement → assessment → PostgreSQL queue → Gemini → saved report → independent email notification. Users can read and print their report without waiting for email delivery. Existing account identity and session expiration are enforced; coaches cannot read another user's report through this API.

The fictional preview at `/profile-reports/` on the separate development service uses a bounded per-visitor memory store and a clearly labeled fixed example. It never calls Gemini, sends email, charges money, grants production membership, or reads production tables. Its state expires after two hours or a service restart. This preview is not a persistence demonstration: the PostgreSQL restart tests cover that separately.

## Implemented and tested

- Additive `ci_reports` schema; migration is explicit, requires a backup reference outside isolated tests, and is never run at application startup.
- Existing session and verified-email identity. Separate entitlement; no automatic grant to all Studio or directory accounts.
- Existing lifetime grants supported without expiry or replacement subscriptions. Trusted server provisioning is required; there is no public grant endpoint.
- Owned and private saved reports, generation state, email state, duplicate-request protection, limited retries/backoff and expired lease recovery with stale-worker rejection.
- Two submissions per account per day and five provider attempts per report. These are conservative development limits, not new commercial terms.
- Bounded Gemini structured output, explicit configured model, no provider response/credential/answer logging, and text-only report rendering.
- Existing Stripe receipt retrieval verifies paid/completed status, live mode, allowed Payment Link ID and the verified account email; a receipt can belong to only one account. It never creates a payment or subscription.
- Fixed report-ready notification using the existing signed account-mail relay. No answers or report text in email. Stable report notification ID prevents repeat sends after an ambiguous retry. The existing daily mail quota and reserve remain in force.
- Mobile layout, status polling, print/PDF through the browser, saved history and separate error messages.

Command: `node --test account-mail.test.mjs profile-reports/reports.test.mjs` from `coach-app`.

Latest result: **27 tests passed, 0 failed, 0 skipped**. These include a real isolated local PostgreSQL cluster restarted twice, concurrent duplicate submissions, concurrent workers, lease recovery, generation/email failures, account isolation, shared application sessions, mocked Gemini/Stripe requests and signed mail relay behavior. Earlier runs exposed a test database-address normalization error and test-harness shutdown/ownership issues; these were corrected and the final suite passes. External Gemini output quality, live Stripe receipt verification, real email delivery, production migration and real-phone rendering are not verified by these tests.

## Remaining activation steps

1. Review the interpretation prompt (`ci-reflective-profile-v1-review`) against the existing educational method. The new prompt intentionally treats symbolic answers as reflective invitations and does not invent numerical scores. Compare the existing Google Sheets scoring rules before deciding whether to retain any published scoring behavior. No claim of equivalence to the old report is made.
2. Securely configure the existing Gemini key and a currently available approved model on the existing service. The current environment key inventory did not show Gemini credentials. Run one fictional provider test and review the actual report. Do not purchase new services or change AI billing settings.
3. Identify and verify the existing individual Stripe Payment Link ID(s), using read-only Stripe access. Configure a restricted server key; test with Stripe test receipts without purchases. Confirm the after-payment route and verified account mapping before changing the current Tally redirect. The intended future redirect is `/profile-reports/#checkout_session={CHECKOUT_SESSION_ID}`. The customer must already be signed in or return to this URL after verification. Never trust a success URL as evidence of payment.
4. Deploy the reviewed fixed-template Apps Script extension to the **separate account-mail project**. Do not paste it into the working quiz/analytics projects. Confirm existing verification, recovery and invitation emails still work, then send a real report notification to the founder. Notification remains disabled until this is verified. Existing Google account authorization may still need founder action; moving away from Make does not bypass that requirement.
5. Before any production schema change, create an encrypted database backup, record its location/time and verify restoration into isolated PostgreSQL. Review `schema.sql`; apply it in a transaction after explicit founder authorization. Existing tables are referenced but never rewritten or dropped. Export and check existing lifetime entitlement records before additive provisioning.
6. Enable only after those checks: `CI_REPORTS_ENABLED=approved`, `CI_REPORTS_SCHEMA_READY=yes`, `CI_REPORT_PROMPT_APPROVED=ci-reflective-profile-v1-review`, `GEMINI_API_KEY`, `CI_REPORT_MODEL`. Add `CI_REPORT_MAIL_READY=yes` only after the real mail test. Receipt claims additionally require `CI_REPORT_STRIPE_KEY` and comma-separated approved `CI_REPORT_PAYMENT_LINK_IDS`. Secrets stay in Render, not GitHub or chat.
7. Test a founder account and multiple fictional owners on the deployed service, including returning after a restart and reading the report when email fails. Monitor `store.health()` through a private operational channel; never expose the support counters or report content in public health checks. Arrange an operator alert for needs-attention jobs before commercial rollout. Automatic retries stop after five attempts; support can inspect status without asking the user to resubmit.
8. Change the paid post-checkout destination only after the full path passes. Preserve original Make/Tally settings and the two queued submissions for reconciliation. Do not process the same historical submission through both systems. Notify each affected customer only once after verifying entitlement and report ownership.

## Operations, costs and rollback

No new hosting, database, domain, email service or paid plan is required by this code. It can reuse the existing Render application and PostgreSQL database, subject to measured capacity. Existing free web compute can sleep, so processing/notifications may pause while the service sleeps; an always-on worker/paid compute would require a separate cost decision. The queue survives restarts because it is in PostgreSQL. Gemini usage and mail quota still apply; no live provider usage was validated here. Existing database cost remains the previously approved plan; no additional costs were incurred by the local tests.

Production processing is **at least once**, not an exactly-once provider billing guarantee. An abandoned generation request may need a new model call after its lease expires. Email retries use a stable relay identifier; an ambiguous send stops for support rather than blindly creating a new notification ID. Runtime privacy/logging controls and model-provider data retention must be reviewed before real responses are processed.

Rollback: disable `CI_REPORTS_ENABLED`, stop the worker and restore the previous application commit. Retain the additive schema, reports and entitlements for recovery; do not drop them. This cannot undo emails already sent or AI calls already made. Restore a backup only for verified corruption, to an isolated database first, with explicit approval and a plan for writes since the backup.
