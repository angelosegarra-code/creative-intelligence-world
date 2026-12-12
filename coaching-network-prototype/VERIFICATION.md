# Verification — 2026-12-12

## Executed locally
- `npm test --prefix coaching-network-prototype`: 7 tests passed, 0 failed, 0 skipped. Three full HTTP practices (art/creativity, leadership, life transitions), role/owner isolation, private photo validation/upload, exact-revision publication, filters, suspension/restore/unpublish, feedback/audit, malicious input and CSRF rejection, shared Studio hash/session compatibility, logout and password recovery single-use/session revocation.
- Approved profiles and photograph retained after the HTTP application AND file-backed embedded PostgreSQL engine were closed and reopened. This validates isolated file-backed durability; it does NOT validate persistence on a free Render web service.
- `npm test --prefix coach-app` against the unchanged institutional branch files: 21 tests discovered; 18 passed, 0 failed, 3 skipped. Skips require external PostgreSQL test connection: private demo redemption, institutional HTTP flow and organization invitation lifecycle. No live DB suite was executed.
- `node coaching-network-prototype/browser-check.mjs`: desktop 1440px and Chromium Android Pixel 7 emulation passed directory filtering, founder photo rendering, sign-in, edit/preview/save/submit, coach denial of admin view, reviewer approval, sign-out and horizontal-overflow checks on five routes. No browser JavaScript exceptions. Not tested on a physical Android device.
- Existing approved layout retained via its original CSS/structure; rendered screenshot inspection is part of release review.
- No production application, client record or database mutation was made. No subscriptions, upgrades or payments were enabled.

## Deployment verification
Recorded after the isolated demonstration deployment below. Public URL availability and live rendered checks are required before claiming it is working.

## Outstanding gates
- Durable hosted profile/photo/account storage is not configured. Hosted demo is ephemeral and accepts fictional data only.
- Shared-origin Studio sign-in is not activated. Identity compatibility is tested, not a production SSO rollout.
- Recovery token logic is tested with an in-process mail sink; hosted recovery EMAIL DELIVERY is not configured or tested.
- Production database read-only query was blocked by its private networking policy. Metadata confirms PostgreSQL 18 and December 18 expiry; live schema/row counts and backup/restore are not verified. Networking was not widened.
- External PostgreSQL adapter runtime and disposable PG18 restore/institutional smoke tests remain to be run. Source/schema review and embedded PostgreSQL tests do not replace those tests.
- Qualified administrator assignments, privacy/retention/deletion/export procedures, email ownership verification, real coach consent and genuine Studio participant validation require review before real onboarding or commercial expansion.
- Public directory approval is moderation, not credential accreditation. The founder’s profile uses information already approved on his Art Life Coaching page.

## Deployment issue corrected during release
The first free Render deployment built successfully but failed at runtime because embedded PostgreSQL's default WebAssembly compilation exceeded 512 MiB. No paid upgrade was made. Runtime now re-executes with lazy baseline WebAssembly compilation, no tier-up and a 128 MB JS heap cap on Render. A local seeded startup with these flags used approximately 356 MB RSS. The flags are also used for the release regression/browser checks. The initial dependency audit found one high-severity sharp/libvips advisory; sharp was updated to 0.35.6 and the production dependency audit then reported zero vulnerabilities. Live memory/availability still require verification after deployment.
