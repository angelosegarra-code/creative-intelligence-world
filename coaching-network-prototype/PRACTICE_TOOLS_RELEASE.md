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

## Release gates
1. Review the feature and existing practice-action-links changes together. Back up the intended database and apply practice-tools.sql only after confirming the target and permissions. This migration is additive and is never run automatically by the app.
2. In an isolated environment, set CI_PRACTICE_TOOLS=approved after migration and enable professional access for explicitly approved test accounts. The flag is off by default. Test public consent, privacy, cancellation, account suspension, and recovery against PostgreSQL.
3. Before selling the proposed subscription, implement and verify Stripe Billing Checkout, signed webhooks, entitlement reconciliation, cancellation and customer self-service. No billing integration is included here. Payment collection remains with the coach's own provider.
4. Before enabling email reminders, review and redeploy the separate Apps Script account-mail relay with the new fixed template. Confirm quota, approved sender configuration and delivery monitoring, then set CI_PRACTICE_REMINDERS=approved alongside CI_PRACTICE_TOOLS=approved in an isolated environment. Unconfirmed sends require manual review and are not automatically retried.
5. Review privacy, retention/deletion, support and terms before collecting real client information. Confirm a real coach can use the flow before enabling the feature or accepting subscriptions.
