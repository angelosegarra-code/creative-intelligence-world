# Coaching Network implementation — development only

## Scope and design
The approved visual prototype is retained in `approved-design.html`; `index.html` remains a self-contained static review page with a link to the working demo. The new application serves `app.html`, using the original teal/cream/gold palette, Georgia headings, hero, cards and responsive grids. `server.mjs` serves the directory, public coach pages, account/dashboard/admin screens and API. No root production website files are modified.

## Storage and confidentiality
`db.mjs` provides a serialized transaction interface for isolated PostgreSQL (`pg`) or embedded PostgreSQL (`PGlite`). The public snapshot is distinct from the editable draft. Approval locks and checks the exact pending revision; edits invalidate pending review. Slugs are immutable and unique. Suspensions remove public content and block network edits; restore never republishes automatically. Audit events record the server-derived actor, owner, revision, action, reason and timestamp.

Photos are under 1 MB, MIME checked, decoded with a pixel limit, rotated/resized and re-encoded to JPEG (metadata removed). Only owner/reviewer can read a draft image; anonymous access requires an approved, non-suspended snapshot referencing that image. SQL access is parameterized. HTML is escaped and browser output uses textContent. A strict same-origin CSP, no wildcard CORS, JSON-only writes, origin validation and session-derived CSRF tokens protect the browser API. HTTP-only SameSite=Strict cookies are Secure on the hosted HTTPS app. Session tokens and recovery tokens are hashed at rest. Auth limits persist in the same database. Public requests contain no user email, review reasons or account IDs.

The network schema has no client/goal/reflection/institutional fields or API access. The public directory reads only an explicitly validated profile snapshot. Service roles for production still need a separate database privilege review; development connections are owners of their isolated databases, NOT least-privilege production roles.

## Identity reuse, not a separate production identity system
`identity.mjs` implements the deployed Coach Studio credential/session contract: existing `users` and `sessions`, 48-hex-character tokens hashed with SHA-256, scrypt(password, salt, 64), 8-hour sessions, coach/client role and `ci_coach_sid` cookie. Automated tests authenticate an existing Studio-format hash and reuse the same session row shape. Network reviewer and membership privileges live separately; registration cannot assign them. No new assessment is implemented.

The hosted fictional preview has an isolated identity store and does NOT use or synchronize production passwords. Shared sign-in is NOT activated. A genuine rollout must serve Studio and network under the same trusted origin (recommended `/network` within Studio, or a reviewed identity bridge), provision existing coaches' network membership after consent, and review password recovery as it would affect the shared Studio account. Never widen a cookie domain across `onrender.com` or copy credentials between systems. A membership tier cannot grant access to client records.

Recovery creates a single-use 30-minute hashed token, revokes all sessions after a successful reset, and uses an injected delivery function. No hosted email service is configured; the public demo reports recovery unavailable and disables its send button. Recovery tokens are not printed, returned by HTTP, or exposed via a demo inbox. Tests use an in-process mail sink. Production verified-email delivery and abuse review remain a launch gate.

## Branch reconciliation
As inspected 2026-12-12:
- deployed Studio branch `prototype/coach-dashboard-v1` is an ancestor of `feature/organization-workspaces-v1` (git merge-base --is-ancestor succeeds).
- Institutional head `2703231` contains additive organization schema and privacy/consent routes atop the deployed Studio.
- This isolated network branch includes `coach-app/` copied verbatim from that institutional head for regression testing and a concrete integration reference. It is not deployed by the network service and does not connect to the production database.
- No production merge, conflicting schema execution, auth replacement or changes to the deployed Studio branch were performed.
- Before merging: freeze heads; compare migration histories and verified_at; run both Studio and institutional PostgreSQL smoke suites against a restored disposable PG18 instance; verify legacy/client/coach/institution role isolation; then integrate a shared router and recovery delivery on a separately approved staging deployment.

## Membership
Directory/Professional/Practice Partner architecture is server-side, with proposed $19/$39 tiers. There is no payment API, Stripe checkout, subscription task or tier-upgrade route. `studio_eligible` and `lifetime_preserved` are separate flags; no billing state modifies them. Existing lifetime memberships are never imported, revoked or overwritten in the preview. Collaboration/referrals are labelled future benefits. Resources link to existing CI Profile, goal pathway, Team Challenge, Team Learning and Studio.

## Preview limits
Render service uses NETWORK_MODE=demo and only `.example` addresses. Fictional seeded accounts and a shared fictional reviewer are explicitly disclosed. These are NOT safe for real personal data. Production mode is blocked on Render until a reviewed code/configuration release. Embedded data resets on Render restart/spindown/redeploy. File-backed local durability is tested; it is not evidence of durable free Render storage. The existing free database slot is occupied, so no extra Render database was created. `postgres-profiles.mjs` and `schema-review.sql` are historical review artifacts, superseded by the implemented repository/schema for this isolated test app.

## Free preview memory
The initial hosted attempt exceeded the 512 MiB free limit while compiling embedded PostgreSQL. `server.mjs` now re-executes Node on Render with lazy baseline WebAssembly compilation, tier-up disabled and a 128 MB JS heap cap; no business state or password changes occur during re-exec. The database and all tests retain the same SQL backend. This avoids a paid upgrade but is a demo optimization, not a recommendation for a genuine persistent hosting architecture.
