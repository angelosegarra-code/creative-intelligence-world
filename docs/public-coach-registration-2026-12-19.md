# Public professional registration, separate protected Studio — December 19, 2026

Founder approved opening professional coach registration; confidential Studio and institutional access remain protected. No invitation is required for creating a free professional network account. Paid memberships remain proposals. No billing, database migration, production seed, change to existing credentials, or new paid infrastructure is needed.

## Access boundaries

- CI_NETWORK_PUBLIC=approved opens only the mounted /network routes, while CI_ECOSYSTEM_PUBLIC must remain unset. Startup rejects public network mode without configured account mail, recovery and shared identity, or with full Studio public access. The default when CI_NETWORK_PUBLIC is absent/other is the previous private network gate.
- Real new accounts are persisted in the existing PostgreSQL database; email must be verified before login. Public auth login/recovery/resend are scoped to professional network accounts. Generic registration/recovery responses avoid confirming private Studio account existence. Existing account mail relay quota and database-backed per-peer/account/global registration limits remain in effect; there is no unlimited delivery guarantee.
- New directory memberships are free, studio_eligible=false and reviewer=false. Public self-enrollment of legacy Studio identities is disabled; existing access rights are not changed and legacy users can contact the operator to arrange membership. Studio and institution routes retain prior staging and entitlement gates.
- Each public profile revision requires explicit publication consent; reviewed publication stores the exact revision. Existing private approvals and photos are excluded from public retrieval unless a specific revision was submitted with explicit public consent and approved. Owners can edit drafts and unpublish; publication does not imply credential accreditation. Clients and private reflections must not be included in profile data.
- Account/profile privacy information is presented before registration and submission. Export, deletion and retention requests continue to be manual through the published coordinator contact. Do not claim automated erasure or an unlimited mail facility.
- Search within the directory and sharing individual approved profile URLs are available; existing noindex directives are retained for now. Real client and commercial entitlement validation remain separate.

## Tests before deploy (isolated, fictional accounts only)

- PostgreSQL 18 ecosystem harness: 27 passed, 0 failed, 0 skipped. New boundary test covers public registration, role injection/CSRF, verification, duplicate-account non-enumeration, client account recovery denial, default ineligibility for Studio, private former approvals/photos, exact consent and reviewer approval, unpublication and blocked private institutional APIs.
- Network HTTP/simulation suite: 8 passed, 0 failed, 0 skipped.
- Chromium Pixel 7 emulation: registration form, captured test email confirmation including same-tab link, login, profile edit/save, required publication consent, submission for review, and viewport fit. This is an emulated device, not a physical-phone test.
- No real account, mail, profile approval, client record, subscription or production database write used by the tests. Existing production signed-mail delivery and founder verification are recorded in ACCOUNT_EMAIL_SETUP.md; a new person's end-to-end live inbox/approval still needs real-world confirmation.

## Rollout and rollback

Use the existing service, existing database and current controlled integration branch. Add only CI_NETWORK_PUBLIC=approved; never change the Studio public flag, staging credentials, database URL or existing mail keys. Wait for the new deployment to be live; independently verify /health, /network/account, /network/api/config, public privacy/onboarding, anonymous approved directory, and 401 responses for private Studio and network admin APIs. Update main public website links only once service checks pass. No manual deployment needed after the env-var update triggers the latest branch.

If a blocker occurs, set CI_NETWORK_PUBLIC=closed and redeploy; this preserves records. Do not delete or restore the database. Review current deployment status before retrying. No staging access credentials are distributed to public users.
