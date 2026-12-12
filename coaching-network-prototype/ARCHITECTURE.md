# Coaching Network: multi-coach foundation

Review-only. No deployment, migration, billing or live account changes authorized.

## Reuse
The deployed Coach Studio branch uses Node HTTP, PostgreSQL, hashed session tokens, scrypt passwords and coach/client roles. Reuse its verified identity contract after security review, not a second password store. Its staging gate remains intact. The public directory must not call private Studio endpoints. A separate public reader credential can access only published_profiles. Use the existing static site for the landing page and a server-rendered public profile route for discoverability; routing/domain integration remains to be tested.

## API contract (proposed, not implemented)
- GET /network/directory?q=&specialization=&cursor= : published fields only, bounded pagination.
- GET /network/coaches/:slug : approved snapshot only.
- GET /network/me/profile : authenticated coach, own draft only.
- PUT /network/me/profile : authenticated coach, owner derived from verified session, validated fields, revision precondition.
- POST /network/me/profile/submit : mark current revision pending.
- POST /network/review/:id/approve : explicitly authorized reviewer, exact submitted revision, transactionally create allowlisted public snapshot and review event.
- POST /network/review/:id/reject : reviewer only.
- POST /network/me/profile/unpublish : owner only; remove public snapshot immediately.

Edits never automatically change the published snapshot. Editing pending content invalidates the submitted revision. Approval must lock the row and verify the revision. Slug changes after first publication are deferred. No client IDs, client reflections, account emails, passwords or private notes in public responses. Public contact is an explicitly supplied HTTPS link. Image storage and credential evidence handling are deferred until safe upload and retention controls are designed. Reviewer identity must be assigned server-side, never self-selected at registration.

## Acceptance tests before deployment
1. Unauthenticated users can read only published snapshots.
2. Coach A cannot read, edit, submit or unpublish Coach B's draft.
3. Client-role account cannot edit a professional profile.
4. Pending and rejected drafts never appear in directory.
5. Editing a published profile does not change the public snapshot until approval.
6. Stale revision approval fails; simultaneous slug claims produce one winner.
7. Unpublish removes profile from directory and direct route.
8. Public reader cannot select private Studio tables or profile drafts.
9. Invalid URL, oversized text, script markup and unexpected fields are rejected or safely rendered as text.
10. Verify backups, restore, deletion, session security, CSRF, rate limits and reviewer authorization.
11. Genuine consenting participant validation and privacy review remain prerequisites for commercial Coach Studio access.

## Deployment blockers
Live schema inaccessible from connector; no allowlist changes made. Reconcile deployed prototype branch with institutional branch before integrating identity. Verify database preservation before December 18 expiry. Test migration on disposable PostgreSQL, never the live pilot. No membership prices or existing individual entitlements change.
