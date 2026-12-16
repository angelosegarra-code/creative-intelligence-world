# CI World production integration review — December 16, 2026

## Operational public website

The whole-person homepage and five dimensions remain live. The public coach finder lists only Angelo Segarra's real founding practice. Every category links to practical resources and an inquiry route if no listed coach matches. Existing Art Life Coaching, Art of Seeing, books, quizzes, pricing, analytics and Google Apps Script integrations are preserved.

Customer links:
- Home: https://creativeintelligence.world/
- Coach finder: https://creativeintelligence.world/find-a-coach.html
- Art Life Coaching: https://creativeintelligence.world/art-life-coaching.html
- Individual offer: https://creativeintelligence.world/pricing.html#individual
- Free self-coaching quiz: https://creativeintelligence.world/self-coaching-quiz.html
- Original Creative Intelligence quiz: https://creativeintelligence.world/creative-intelligence.html#decision-quiz
- Teams and institutions: https://creativeintelligence.world/teams-institutions.html
- Current institutional pilot: https://creativeintelligence.world/pricing.html#institutions
- Art and prints: https://creativeintelligence.world/art-of-seeing.html
- Books and journals: https://creativeintelligence.world/books-art.html

## Verified database and deployment state

Render reports ci-world-coach-studio-pilot-db available on paid 0.1c-256mb compute with 1 GB disk. The existing database has been retained. No database network, credential, security, plan or storage changes were made during this review.

The database's empty external allowlist blocks the SQL connector. Render dashboard access requires sign-in. No production schema/data inspection, export or migration has been completed. A local logical export/restore attempt could not run because the test binary package does not contain pg_dump. Do not treat that attempt as a verified backup or restore.

The existing Studio web service remains on prototype/coach-dashboard-v1 with a staging gate. The hosted network remains a temporary fictional-data demonstration. The paid database upgrade did not automatically activate shared accounts or network storage.

## Isolated integration implemented

Branch feature/ecosystem-production-integration adds a shared HTTP origin with Studio and /network routes. It reuses the existing users/sessions credential contract and PostgreSQL pool. Network registration does not grant Studio entitlement automatically. Original Studio users can keep existing access while opting into a directory membership. Existing network/public profile modules are reused, not rebuilt.

All five development categories are supported, while legacy specialties remain valid. Profiles require review; private uploads become public only with approval. Demo seeding is disabled in the integration server. Public mode disables the shared demo-invite interface. Studio and network retain separate authorization boundaries around confidential client records.

The deployment entry point refuses to auto-migrate. A separate transaction-protected additive migration requires a verified backup reference. It preserves existing account rows. Production startup and removal of staging restrictions remain pending backup, schema inspection and deployment verification.

## Actual test evidence

- Studio baseline on isolated PostgreSQL 18.7: 22 tests passed, 0 failed, 0 skipped.
- Extended suite including ecosystem simulation: 23 tests passed, 0 failed, 0 skipped.
- Network HTTP/auth/profile suite: 7 tests passed, 0 failed, 0 skipped.
- Existing self-coaching scoring, consent, spam, retry and archetype regression suite passed.
- Expanded simulation: 3 individual learners; 5 coaches across all five dimensions; 10 coaching clients; 1 institutional administrator; 2 advisors; 6 participants. All synthetic and confined to local test storage.
- Covered registration, sign-in, shared sessions, five approved directory profiles, image upload/privacy, invitation acceptance and replay prevention, private goals, experiments, reflections, progress, advisor feedback, administrator count-only reporting, cross-account denial and application restart persistence.
- Live self-coaching and archetype quiz report emails were submitted through the website and received in the connected inbox on December 16 at 13:36 Jakarta. Self-coaching email contained all three scores and practical exercises. Audience rows recorded both sources; future-insights consent remained FALSE.
- Recovery tokens and session revocation are tested using an injected mail sink. Production account-recovery delivery is not configured or verified.
- The live public coach finder was browser-checked for name filtering, category filtering, empty-result resource links and contact routes.
- Stripe checkout displayed the existing $19.95 lifetime product, one payment with no subscription, in live mode. No purchase was submitted.
- Additional isolated capacity fixtures verify rejection beyond three advisors and fifteen active participants; accepted invitations and existing enrollment records are preserved.
- npm production dependency audits: zero reported vulnerabilities in Studio and network packages at review time.
- The original Creative Intelligence Profile is imported into the learning workflow; no new assessment or validity claim is introduced.

## Not yet commercially verified

- Production shared account integration, permanent network profiles and reviewed admin provisioning.
- Account email verification and automated Studio invitation/recovery delivery. The existing quiz-report inbox delivery is verified.
- Stripe webhook/entitlement reconciliation and the complete post-purchase registration journey. No real purchase was made.
- Genuine consenting client/coach validation and privacy review.
- Physical Android browser testing and rendered browser testing of the new unified backend.
- Full Inner Cube Test / standalone report purchase delivery. Existing links must be distinguished from a verified end-to-end purchase.

## Revenue and cost boundaries

Existing public offers remain available under their current pricing: individual lifetime $19.95; Become Your Own Coach workshop $47; Team experience $750; continuing Team Learning $225/month; Institutional Founding Pilot $495/30 days, up to 3 advisors and 15 participants. Art Life Coaching remains inquiry-based; prints retain their existing purchase links. These are existing offer listings, not proof of a completed purchase or automatic fulfillment.

Network $19/$39 membership proposals remain unactivated. No new charges or subscriptions were introduced. The user-confirmed $6/month database compute remains in place; no extra service, storage increase or plan upgrade was purchased. Existing free web services can sleep, which may delay first visits. A paid web-service upgrade would require separate approval.

## Required next operator action

Sign in to Render in the prepared browser. Create and verify a database export on Recovery. Inspect the existing schema and backup coverage before applying the reviewed additive migration or changing the running service entry point. Preserve the current staging boundary until production authentication, recovery and privacy readiness are verified.

## Subsequent backup and access verification

Render authorization completed. The 06:44 UTC logical export completed and was downloaded privately. A local restore into isolated PostgreSQL 18.7 succeeded. All 18 original tables retained the same row hashes after the additive migration; eight network and seven institutional tables were added only in the restore test. Render PITR currently shows three days and exports at least seven days. The free Studio web service has no maintenance shell; no upgrade was purchased. Production SQL access remains private. Earlier references to backup being blocked by dashboard authorization are superseded by this verification. The mounted network now shares the existing private staging gate and has regression coverage for unauthenticated registration rejection.
