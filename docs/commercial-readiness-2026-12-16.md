# Creative Intelligence World — commercial readiness, December 16, 2026

The redesigned public website and real coach finder are live. Following the founder’s explicit approval, the backed-up additive migration completed successfully on the existing production database on December 16 at 14:14 Jakarta. The combined application is deployed privately on the existing Studio service. Public real-client onboarding remains restricted pending account-security, entitlement and privacy readiness checks.

## Public customer routes

| Offering | Direct link | Current verified state |
| --- | --- | --- |
| Whole-person homepage | https://creativeintelligence.world/ | Live; existing five-dimension design preserved |
| Find a coach | https://creativeintelligence.world/find-a-coach.html | Live; real founding practice, name/category/location/language filtering and useful empty-result routes |
| Physical development | https://creativeintelligence.world/personal-training.html | Live resource/exercise and inquiry pathway; no invented coach listing |
| Personal development | https://creativeintelligence.world/life-coaching.html | Live resource/exercise and inquiry pathway |
| Spiritual development | https://creativeintelligence.world/spiritual-coaching.html | Live resource/exercise and inquiry pathway |
| Creative development | https://creativeintelligence.world/creative-coaching.html | Live resource/exercise and Art Life Coaching pathway |
| Professional development | https://creativeintelligence.world/leadership-coaching.html | Live resource/exercise and team inquiry pathway |
| Self-coaching quiz | https://creativeintelligence.world/self-coaching-quiz.html | Live results, optional email, working report delivery and audience recording |
| Original archetype quiz | https://creativeintelligence.world/creative-intelligence.html#decision-quiz | Preserved; live report email verified |
| Individual pricing | https://creativeintelligence.world/pricing.html#individual | Existing $19.95 lifetime Stripe product verified in live checkout; no purchase made |
| Teams and institutions | https://creativeintelligence.world/teams-institutions.html | Live explanation and inquiry paths; backend remains restricted |
| Organizational Studio information | https://creativeintelligence.world/organization-studio.html | Live; existing pilot offer preserved |
| Art Life Coaching | https://creativeintelligence.world/art-life-coaching.html | Live founding coach information and contact route |
| Art of Seeing | https://creativeintelligence.world/art-of-seeing.html | Live; gallery and purchase links preserved |
| Books and journals | https://creativeintelligence.world/books-art.html | Live; existing offerings preserved |
| Professional information | https://creativeintelligence.world/for-coaches.html | Live; distinguishes available public resources from proposed memberships |

The public finder lists only Angelo Segarra's real practice. The interactive network preview contains clearly labeled fictional practices and must not be presented as an active commercial network. The updated preview is live at https://ci-world-coaching-network-dev.onrender.com/ (Render deploy dep-dch3cj7lot8c739qea30, source 7c797751395b1e934ab7406763a205a1585991e6). The five categories and useful empty-result links were verified in the actual rendered browser. It uses its existing temporary demo storage and is not connected to the production database.

## Implementation completed on the integration branch

`feature/ecosystem-production-integration`, draft PR https://github.com/angelosegarra-code/creative-intelligence-world/pull/3, reconciles the institutional and network modules with the latest public website without rebuilding those modules.

- One HTTP origin combines Studio with `/network/`, retaining existing users, password hashes, sessions and customer records.
- Network registration does not automatically grant Coach Studio entitlement. Existing Studio accounts retain their existing authorization contract.
- All five development categories are accepted alongside the earlier specialties.
- Professional webpages retain photo, biography, qualifications, approach, services, articles, events and external contact links. Approved revisions only appear in the directory; draft editing leaves the approved revision public.
- Photo decoding/resizing and metadata stripping, private draft images, profile review, suspension/unpublication, account isolation and audit records are reused.
- The existing staging gate now also protects mounted network routes. Anonymous network registration is rejected while the private gate remains active.
- Organizational invitations enforce the existing maximum of three advisors and fifteen active participants. This does not activate a paid pilot or implement automatic 30-day expiry.
- Public mode disables shared demo invitation administration. Demo seeds and shared reviewer accounts are never created by the integrated server.
- A separate additive, transaction-protected migration requires a verified backup reference. Ordinary server startup does not migrate.

## Actual test results

| Check | Result | Scope |
| --- | --- | --- |
| PostgreSQL Studio baseline | 22 passed; 0 failed; 0 skipped | Isolated PostgreSQL 18.7 |
| Extended Studio and ecosystem suite | 23 passed; 0 failed; 0 skipped | Includes complete simulation and mounted staging-gate regression |
| Network HTTP/auth/profile suite | 7 passed; 0 failed; 0 skipped | Isolated test storage |
| Existing quiz regression suite | Passed | Scoring, personalization, consent, spam, retry/failure and archetype preservation |
| Production dependency audits | 0 reported vulnerabilities | Studio and network production dependencies at review time |
| Production backup restore rehearsal | Passed | Render export restored into isolated PostgreSQL 18.7 |
| Migration preservation rehearsal | Passed | All records in the 18 original tables retained identical row hashes |
| Live quiz email and audience sheet | Passed | Both website quizzes submitted to the owner's connected inbox; recorded in existing sheet |
| Live Stripe checkout | Product and one-time price verified | No real purchase or payment submission |
| Physical Android testing | Not completed | Responsive code and prior phone screenshots do not prove this release on a physical device |

The comprehensive simulation used three individual learners, five coaches across the five dimensions, ten coaching clients, one institutional administrator, two advisors and six participants, plus extra synthetic capacity fixtures. No fictional accounts were added to production.

The simulation covered registration, login, returning sessions, profile creation/editing, photo approval/privacy, publication approval, directory searches, invitation acceptance/replay rejection, private goals, explorations, challenges, experiments, reflections, learning records, advisor feedback, count-only administrator reports and cross-account denial. Approved profiles and sessions survived application restart. Account recovery used an injected test mail sink; this does not verify production recovery delivery.

Both quiz report emails arrived on December 16 at 13:36 Jakarta. The self-coaching report contained Self-awareness, Self-trust and Self-direction scores and practical exercises. The Creative Intelligence Audience sheet recorded both submissions with their proper sources; future-insights consent was FALSE. No marketing subscription was enabled by the tests.

The live public finder was checked in the browser for name filtering, category filtering, empty-result resources and contact routes. All actual five specialty URLs, public assessments, profile/goal pages, team pages, art pages and book page returned HTTP 200. Exploratory checks of guessed `*-development.html` URLs returned 404; those are not the linked production specialty URLs.

## Database protection and deployment state

The existing `ci-world-coach-studio-pilot-db` is available on the user-approved $6/month compute plan. No database credentials, external network allowlist, security settings, storage or paid services were changed.

Render logical export `2026-12-16T06:44Z` completed, was downloaded privately, and was restored into isolated PostgreSQL 18.7. The restored production schema had 18 public tables. The additive migration created eight network tables and seven institutional tables in the isolated restored copy. Every original record retained the same row hash. Private backup data and connection credentials are not committed to GitHub.

Render displayed a three-day point-in-time recovery window and logical export retention of at least seven days. A destructive restore or paid recovery instance has not been attempted and would require approval. Create a fresh export before a later migration if this one is no longer current.

The existing free Studio web service has no maintenance shell or pre-deploy command. After the founder explicitly approved the backed-up additive migration and private deployment, Render deployed commit `c515067e4a7fdc938938ec5d8c65738ee5aceee9` as `dep-dch3k8s0916s739rj7ig`. Logs confirmed `Ecosystem schema verified; existing accounts preserved.` and `CI World ecosystem ready`. The migration checked existing account counts within its transaction. The earlier restore rehearsal compared every original row across 18 tables; production verification must not be described as a second full row-hash comparison.

Live `/health` returned HTTP 200 with PostgreSQL storage and shared identity. Unauthenticated `/network/account`, `/network/api/directory` and `/api/me` returned HTTP 401, verifying that the private boundary remains in place. No production fictional accounts were created.

Studio now uses branch `feature/ecosystem-production-integration`, root `.`, build `npm ci --omit=dev --prefix coach-app && npm ci --omit=dev --prefix coaching-network-prototype`, start `node coach-app/ecosystem-server.mjs`, health path `/health`. The one-time migration command has been removed from the saved start command. Automatic deployments are deliberately OFF during the controlled private rollout. DATABASE_URL and staging credentials remain unchanged. CI_ECOSYSTEM_SCHEMA_READY is yes and CI_ECOSYSTEM_PUBLIC remains unset. The second deployment `dep-dch3l2pksfps738db4jg` became live at 07:16 UTC / 14:16 Jakarta. Logs showed only the ordinary server command and readiness, with no migration execution. The PostgreSQL/shared-identity health endpoint remained healthy after replacement of the first application instance.

## Remaining commercial blockers

1. Complete authenticated rendered checks of the integrated production workspace. Migration and private deployment are completed; public opening is not approved by that private-release decision.
2. Secure production account-recovery and invitation email delivery, account email verification and founder-owned reviewer provisioning. Working quiz emails do not supply these security functions.
3. Reconcile existing lifetime access and commercial entitlements; verify Stripe post-purchase fulfillment/webhooks. No real checkout was submitted.
4. Genuine consenting participant validation and privacy review before opening confidential client workflows commercially.
5. Rendered browser checks of the unified production backend and physical Android validation.
6. Full Inner Cube Test / standalone report purchase delivery remains unverified. Existing linked assessments are not a completed purchase journey.
7. Institutional pilot payment activation and the 30-day entitlement lifecycle remain operator-managed rather than automatically enforced.

## Existing offers and costs

Existing listed offers remain unchanged: Individual lifetime $19.95; Become Your Own Coach workshop $47; Team experience $750; continuing Team Learning $225/month; Institutional Founding Pilot $495 for 30 days, up to three advisors and fifteen participants. Art Life Coaching uses inquiries; artwork retains its existing Stripe/Fine Art America links. These listings are not evidence of completed payment or automatic backend fulfillment.

Free Directory Membership and the proposed $19/month Professional / $39/month Practice Partner memberships are not activated for billing. Existing lifetime access has not been replaced.

No additional costs were incurred or approved. The database compute is the user-confirmed $6/month plan. Existing free web services can sleep and delay first visits. Any paid web-service upgrade, new service, larger storage or other financial commitment requires separate approval.

## Next operational work

Complete secure recovery/invitation delivery, owner-owned reviewer access, commercial entitlement reconciliation and consenting participant privacy validation. Any new credential authorization, security-sensitive privilege assignment, paid upgrade or public-opening decision must be handled explicitly. No additional approval for the already completed additive migration is needed.

## Account-security implementation checkpoint

The account email, verification and verified-founder provisioning release is implemented and has passed 26 Studio/security tests plus seven network tests. It is not activated until Google authorization, signed mail relay deployment, an additional backed-up security-table migration and live inbox checks. The founder must create/verify their own account before reviewer permissions can be granted. See `docs/ACCOUNT_EMAIL_SETUP.md` for exact scope, evidence and the separate Google Apps Script project. Public onboarding remains closed.
