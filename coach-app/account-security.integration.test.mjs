import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createPostgresPool} from './postgres-store.mjs';
import {createPostgresAdapter} from './postgres-adapter.mjs';
import {createEcosystemServer,networkStore} from './ecosystem-server.mjs';
import {migrateEcosystem} from './ops/migrate-ecosystem.mjs';
import {migrateAccountSecurity} from './ops/migrate-account-security.mjs';
const url=process.env.CI_ECOSYSTEM_TEST_DATABASE_URL;
test('account security: new Studio/network users verify once; legacy access, recovery and signed-in invitations remain isolated',{skip:!url},async t=>{
 assert.equal(new URL(url).hostname,'127.0.0.1');const pool=createPostgresPool({connectionString:url});await migrateEcosystem(pool,{testOnly:true});await migrateAccountSecurity(pool,{testOnly:true});
 const mail=[],origin='http://127.0.0.1:55882',password='Fictional-account-security-2026!';const server=await createEcosystemServer({adapter:createPostgresAdapter(pool),origin,publicAccess:true,sendAccountMail:async b=>{mail.push(b);return {sent:true}}});await new Promise(r=>server.listen(55882,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const nonce=randomBytes(6).toString('hex');let cookie='',coachCookie='',coachId,coachEmail,clientEmail;async function call(path,body){const response=await fetch(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},...(body?{body:JSON.stringify(body)}:{})});if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];return {status:response.status,body:await response.json()}}
 for(const network of [true,false]){
  const email=(network?'coach-':'client-')+nonce+'@example.test';const registered=await call(network?'/network/api/auth/register':'/api/register',{email,password,role:network?undefined:'client',consent:true});assert.equal(registered.status,201);assert.equal(registered.body.verificationRequired,true);
  assert.equal((await call('/api/login',{email,password})).status,403);assert.equal((await call('/network/api/auth/login',{email,password})).status,403);
  const item=mail.find(x=>x.to===email&&x.kind==='verify');assert.ok(item);assert.equal((await call('/network/api/auth/verify',{token:item.token})).status,200);assert.equal((await call('/network/api/auth/verify',{token:item.token})).status,400);
  assert.equal((await call('/api/login',{email,password})).status,200);const me=await call('/api/me');assert.equal(me.body.email,email);
  const oldCookie=cookie;await call('/network/api/auth/recover',{email});const reset=mail.find(x=>x.to===email&&x.kind==='recovery');assert.ok(reset);assert.equal((await call('/network/api/auth/reset',{token:reset.token,password:password+'new'})).status,200);cookie=oldCookie;assert.equal((await call('/api/me')).status,401);assert.equal((await call('/api/login',{email,password:password+'new'})).status,200);if(network){coachCookie=cookie;coachId=me.body.id;coachEmail=email}else clientEmail=email;
 }
 const {provisionFounder}=await import('./ops/provision-founder.mjs');
 await assert.rejects(provisionFounder(pool,{email:coachEmail}),/approval required/);
 await assert.rejects(provisionFounder(pool,{email:clientEmail,approved:true}),/Founder must/);
 await pool.query('UPDATE coaching_network.account_security SET verified_at=NULL WHERE owner_id=$1',[coachId]);await assert.rejects(provisionFounder(pool,{email:coachEmail,approved:true}),/Founder must/);
 await pool.query('UPDATE coaching_network.account_security SET verified_at=CURRENT_TIMESTAMP WHERE owner_id=$1',[coachId]);await provisionFounder(pool,{email:coachEmail,approved:true});assert.equal((await pool.query('SELECT reviewer,studio_eligible FROM coaching_network.memberships WHERE owner_id=$1',[coachId])).rows[0].reviewer,true);
 await pool.query('UPDATE coaching_network.memberships SET studio_eligible=true WHERE owner_id=$1',[coachId]);cookie=coachCookie;
 const invite=await call('/api/invitations',{email:clientEmail});assert.equal(invite.status,201);assert.equal(invite.body.emailDelivery,'sent');assert.equal(mail.find(x=>x.kind==='coach-invite').to,clientEmail);
 const org=await call('/api/organizations',{name:'Fictional mail institution'});assert.equal(org.status,201);
 const advisorInvite=await call('/api/organizations/'+org.body.id+'/invitations',{email:'advisor-'+nonce+'@example.test'});assert.equal(advisorInvite.body.emailDelivery,'sent');assert.ok(mail.find(x=>x.kind==='advisor-invite'));
 await pool.query("UPDATE organization_members SET role='professional' WHERE organization_id=$1 AND user_id=$2",[org.body.id,coachId]);const participantInvite=await call('/api/organizations/'+org.body.id+'/participants/invitations',{email:clientEmail});assert.equal(participantInvite.body.emailDelivery,'sent');assert.ok(mail.find(x=>x.kind==='participant-invite'));
 // No security row means an existing account retains its established access.
 const a=(await pool.query('SELECT id,email FROM users LIMIT 1')).rows[0];await pool.query('DELETE FROM coaching_network.account_security WHERE owner_id=$1',[a.id]);const {createAccountSecurity}=await import('./account-security.mjs');const legacyMail=[];const security=createAccountSecurity({db:networkStore(pool),mail:async m=>legacyMail.push(m)});assert.equal(await security.mayLogin(a.id),true);await security.resend(a.email);assert.equal(legacyMail.length,1);assert.equal((await pool.query('SELECT verification_required FROM coaching_network.account_security WHERE owner_id=$1',[a.id])).rows[0].verification_required,false);assert.equal(await security.mayLogin(a.id),true,'Requesting report verification must not lock a legacy user out of Studio');assert.equal(await security.verify(legacyMail[0].token),true);assert.equal(await security.mayLogin(a.id),true);
 assert.equal((await call('/network/api/auth/verify',{token:'0'.repeat(48)})).status,400);const count=mail.length;await call('/network/api/auth/resend-verification',{email:'missing-'+nonce+'@example.test'});assert.equal(mail.length,count);
});

