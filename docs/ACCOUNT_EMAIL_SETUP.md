# Account email and founder administration — December 16, 2026

## Implemented and isolated-tested

- Signed account-mail transport uses RSA-2048 / RSASSA-PKCS1-v1_5 / SHA-256. The private key stays outside Git and will be stored only in the existing Render service environment. The separate Apps Script project contains the public verification key, not a shared secret.
- The relay permits fixed verification, recovery, coach-invitation, advisor-invitation and participant-invitation templates. URLs target the fixed Studio origin. It rejects stale signatures, extra recipients and unauthorized templates. Request IDs prevent repeated delivery; uncertain sends are not automatically replayed.
- Relay limit is 40 recipients per rolling 24 hours, with at least 20 remaining Apps Script recipient quota reserved. This is a free pilot transport, not an unlimited commercial email service. Check the account-wide quota, which is shared with other scripts.
- New registrations require verification when account mail is enabled. Tokens are hashed in PostgreSQL, expire after 30 minutes and are single use. Existing users without a security record retain their existing access.
- Password reset invalidates all existing sessions. Studio, network and institutional invitation handlers report whether delivery was sent, unconfirmed or not configured. Receiving an invitation does not automatically accept it or share client information.
- Invitation/verification tokens use URL fragments and are removed from browser history after capture. Users must confirm verification or accept an invitation explicitly.
- The operator-only founder provisioning command requires an explicitly named, verified professional account. It grants directory reviewer access and records an audit event; it does not grant private client access or change passwords.

## Actual tests

26 Studio/account-security tests passed, zero failures/skips. Seven network tests passed. New coverage includes signed relay forgery/replay/quota rejection; both Studio and network registration verification; single-use verification; reset-driven session invalidation; legacy account access; all three invitation mail kinds; founder privilege refusal before verification and refusal for participant accounts; and explicit verified reviewer provisioning in isolated storage.

No real client, advisor or founder privilege change has been performed by these tests. Live signed delivery and owner inbox receipt were verified on December 16. On December 18 the founder reported successful sign-in to the professional dashboard. Email verification and reviewer provisioning were subsequently confirmed by the guarded founder operation on December 18.

## Separate Google Apps Script project

Project: CI World Secure Account Mail

https://script.google.com/home/projects/13cAHX5e2uL9PiusImLHaZuVbkf7r8xSIEmB4YmsYdYbs9uvm7WuPUk-q/edit

Owner visible in the editor: Angelo Segarra, angelo.segarra@gmail.com.

The working quiz and analytics projects are unchanged. The new project's manifest requests only `https://www.googleapis.com/auth/script.send_mail`. It cannot read the Gmail inbox. Google authorization is required before using MailApp. Keep normal error logging enabled; never log request payloads, recipients or tokens.

## Activation sequence

1. Complete the founder's Google authorization for the send-only scope. Authorize the actual relay project, not a similarly named project. Run `authorizeAccountMail` to check that authorization succeeds without sending a message.
2. Deploy this separate project as a web app executing as Angelo. Server requests must be reachable without a Google browser session; every POST still requires a valid private-key signature. Review this security-sensitive publication before activation. Never deploy an unsigned relay.
3. Record the resulting exact `https://script.google.com/macros/s/.../exec` URL. Set CI_ACCOUNT_MAIL_URL and CI_ACCOUNT_MAIL_PRIVATE_KEY together on the existing Studio service without displaying the key. No new paid service is needed. Never set only one of these variables, as startup intentionally fails on incomplete configuration.
4. Create a fresh logical backup on the existing database Recovery page before applying `node coach-app/ops/migrate-account-security.mjs`. This adds one new network security table; existing users/passwords/client records are not changed. Supply the verified CI_ECOSYSTEM_BACKUP_REFERENCE. Keep public onboarding closed.
5. Deploy the tested private application and verify recovery/verification/invitation delivery to the owner's inbox. Do not send messages to real clients or other people during technical testing.
6. Founder creates their own account/password through the secure browser flow and verifies their email. For an existing founder account, explicitly run `node coach-app/ops/prepare-founder-verification.mjs --send-founder-verification` with CI_FOUNDER_EMAIL set to the verified owner email. This preserves legacy login access and grants no privileges.
7. With the founder's explicit reviewer permission, run `node coach-app/ops/provision-founder.mjs --grant-verified-founder-reviewer`. Do not substitute a shared demo reviewer. Verify the administrative dashboard and audit entry privately.
8. Perform consenting-participant privacy validation, entitlement reconciliation and Android checks before deciding to open public onboarding. Email authorization alone does not open the site or authorize new charges.

## Live activation evidence

- Owner completed the send-only Google authorization. `authorizeAccountMail` completed successfully at 19:21 Jakarta.
- Version 1 of the signed mail relay was published at 19:24 Jakarta. GET readiness returned ready=true; unsigned POST returned rejected. Private signing key matches the deployed public key and is saved only in the existing Render service environment.
- Fresh Render logical export: `dpg-dbugsgtg1s2s73bqpt10-a/2026-12-16T12:27Z.dir.tar.gz`, available before migration.
- Deployment `dep-dch88apksfps738rhs7g` ran the explicit one-table security migration. Log: “Account security schema verified; existing identity records unchanged.” It became Live. The ordinary start command was restored immediately afterward.
- A signed verification-format test reached the owner's inbox at 19:29 Jakarta (message 1a27ed3f7763b2a4), although its transport confirmation exceeded the original 15-second timeout. A second signed recovery-format test returned HTTP 200 / sent in 12,998 ms. Both use inert test tokens and do not activate or reset an account. Sender timeout is increased to 60 seconds; uncertain outcomes are still never claimed as delivered or retried automatically.
- These are relay tests, not a verified founder enrollment or a complete live customer journey. Public onboarding remains closed.

## December 18 founder checkpoint

- Founder reported the professional dashboard, account email and Sign out button after resetting their own password and signing in. This is user-observed evidence; the agent did not handle the password or inspect the authenticated phone session.
- The founder uses the existing iCloud professional account; the Gmail address owns infrastructure and mail sending. Do not substitute the infrastructure address for founder provisioning.
- Explicit existing-account verification ran in deployment `dep-dcicrtbncjis73apsu5g`. It logged “Founder verification request processed; no privileges changed.” The outgoing verification message appears in the sender's Sent folder at 13:09:20 Jakarta on December 18 (message `1a287c4ee3e01eae`). The founder subsequently showed the verification confirmation flow and a signed-in profile editor; the guarded provisioning operation below confirmed verified email in PostgreSQL.
- Ordinary startup was restored and became live in `dep-dcicsfa9lscs73daprd0`. No schema migration, password change or reviewer grant was performed in this operation.
- Client requests now tolerate up to 75 seconds. Recovery links show the password-reset form first. Verification links show the confirmation form first, hide the populated token, and show Sign in after successful verification. Simulated 25-second request and form-visibility checks passed; seven network tests passed after the recovery fixes. The verification-only view passed a targeted behavior check, not a full live rendered authenticated test.

## December 18 founder administration and pilot preparation

- After the founder's explicit instruction to proceed, deployment `dep-dcifkt4s728c73816pa0` ran the existing guarded operator command for the founder's iCloud professional account. At 16:19:08 Jakarta it logged “Verified founder reviewer access provisioned; no client permissions changed.” The command requires a verified coach identity and commits the reviewer grant and audit event together. No password, client permission or pricing was changed.
- The one-time operation was removed immediately. Deployment `dep-dciflbek1f9s73armdfg` became Live with ordinary startup restored. No ongoing privileged startup command remains.
- A fresh isolated simulation of the deployed integration code passed 26 ecosystem tests and seven network tests, with zero failures/skips. It included five fictional coaches, ten clients, account security, publication, directory filtering, account isolation and restart persistence. Mail in the simulation was captured in a test transport; this does not verify a real participant's inbox or consent.
- Private pilot onboarding and privacy information now explain persistent storage, approved profile visibility, optional public contact fields, manual export/deletion requests, Render Oregon hosting, Google email, and separate Studio permissions. Fictional demo wording stays in demo mode. Eight network tests passed after this information change, including HTTP checks for mounted links and separation from demo content.
- The first pilot is limited to five to ten consenting coaches. General onboarding stays closed; no new subscriptions or charges are activated. Use fictional clients until genuine participant consent and privacy validation have been completed. No invitation has been sent to another person as part of this setup.

## Remaining blockers

The founder must confirm the rendered Administration page privately. Genuine coach consent, real participant privacy validation, retention/deletion operations, entitlements and Android checks remain launch checkpoints. Consenting-participant privacy validation, entitlements and Android checks remain prerequisites for public onboarding.

## References

- https://developers.google.com/apps-script/reference/mail/mail-app — send-only MailApp scope; no inbox access.
- https://developers.google.com/apps-script/guides/services/quotas — per-user recipient quotas may change and are shared with associated services.
