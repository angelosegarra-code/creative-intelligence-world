# Professional practice tools: private pilot
This is a gated development feature, not a live paid plan. No subscription or charge is created.

## Working in the isolated pilot
- Professional/partner coaches can add or close 30-minute availability slots.
- An approved public profile can link to a booking form. Clients consent to share their name and email with the coach. A slot can only be reserved once.
- Coaches see only their own bookings and client history and can record session and payment status. Payment status is manually recorded, not verified with Stripe.
- Clients can download an ICS calendar event with a 15-minute alarm. Optional email reminders have a separately gated, consent-based dispatcher and fixed mail template; neither is deployed by this change.
- Directory-only accounts cannot use the tools. Suspended coaches cannot access them.
- Slot times are UTC on the server and displayed in the device time zone. Sessions start on a UTC half hour.

## Verification
Run `node --test *.test.mjs` in coaching-network-prototype. With Playwright Chromium installed, run `node practice-tools.browser.mjs` for the mobile-width sign-in, availability, booking, calendar and status flow. The browser test uses fictional data only.

## Subscription and release
The gated billing integration uses Stripe Checkout subscriptions and Customer Portal. The price must be an active USD 19/month recurring price in the configured mode. Signed subscription webhooks synchronize access; an existing manually granted professional or partner tier is preserved. Client payments remain external and payment status is manual, not reconciled with Stripe.

1. Review and back up the target database. Run `node coach-app/ops/migrate-practice.mjs` with `CI_PRACTICE_DB_NAME` and `CI_PRACTICE_BACKUP_REFERENCE` set to the verified target and backup. Never run against an unverified database. The migration is additive and never runs on app startup.
2. Configure a Stripe test-mode price, restricted server key, and webhook endpoint `/network/api/practice-billing/webhook` for customer.subscription.created/updated/deleted/paused/resumed. Configure the Customer Portal. Set the following only in the intended environment: `CI_PRACTICE_TOOLS=approved`, `CI_PRACTICE_BILLING_APPROVED=yes`, `CI_PRACTICE_BILLING_MODE=test`, `CI_PRACTICE_STRIPE_KEY`, `CI_PRACTICE_PRICE_ID`, and `CI_PRACTICE_WEBHOOK_SECRET`. Do not put secrets in Git.
3. Test registration, checkout, webhook, cancellation, access revocation, and existing partner access using Stripe test mode and a real isolated PostgreSQL instance. Verify privacy, retention/deletion, terms and support before accepting real clients.
4. For email reminders, review and redeploy the separate Apps Script account-mail relay with its fixed template. Confirm quota and delivery monitoring, then set `CI_PRACTICE_REMINDERS=approved`. Unconfirmed sends require manual review and are not automatically retried. Calendar alarms require import.
5. Live billing is a separate launch decision. Configure a live price/key/webhook and explicitly set `CI_PRACTICE_BILLING_MODE=live` only after the test flow and launch review pass. No subscriptions or production settings are enabled by this code.
