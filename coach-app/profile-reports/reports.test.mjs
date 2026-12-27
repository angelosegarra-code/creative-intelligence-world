import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID,randomBytes} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {createReportStore,installReportSchema} from './store.mjs';
import {questions,validateAnswers,validateResult,escapeHtml,ReportError} from './model.mjs';
import {createNotificationWorker,createGeminiGenerator,createStripeReceiptVerifier} from './providers.mjs';
import {createReportHandler} from './http.mjs';
import {createEcosystemServer} from '../ecosystem-server.mjs';
import {createPostgresAdapter} from '../postgres-adapter.mjs';
import {createReportPreview} from './preview.mjs';
import {createOwnedReportService} from './service.mjs';

export const sampleAnswers=Object.fromEntries(questions.map(([key,label])=>[key,key==='name'?'Fictional Alex':key==='goal'?'Return to a regular painting practice.':'Fictional response to '+label]));
export const sampleResult=Object.fromEntries(['summary','creativePattern','strengths','growth','reflections','nextSteps'].map(key=>[key,'Fictional example: '+key+'. Notice what draws your attention, then choose one small experiment that feels useful to you.']));

test('owned PostgreSQL report workflow',{timeout:120000},async t=>{
 const directory=await mkdtemp(join(tmpdir(),'ci-reports-pg-')),password=randomBytes(20).toString('hex');
 const database=new EmbeddedPostgres({databaseDir:directory,user:'ci_test',password,port:55451,persistent:true,autoRehydrateSymlinks:true,postgresFlags:['-c','unix_socket_directories='],onLog:()=>{},onError:()=>{}});
 const closingPools=new WeakSet();
 let pool,server;const connect=()=>{const p=new pg.Pool({connectionString:`postgresql://ci_test:${password}@127.0.0.1:55451/ci_reports_test`,max:5});p.on('error',error=>{if(!closingPools.has(p)||error.code!=='57P01')throw error;});return p;};
 const closePool=async()=>{closingPools.add(pool);await pool.end();};
 let clock=Date.now(),store;const now=()=>clock;
 const owner=()=>randomUUID().replaceAll('-','');
 const user=async(id=owner())=>{await pool.query('INSERT INTO users(id,email) VALUES($1,$2)',[id,id+'@practice.example']);return id;};
 const member=async()=>{const id=await user();await store.grant(id,{source:'existing-lifetime'});return id;};
 try{
  await database.initialise();await database.start();await database.createDatabase('ci_reports_test');pool=connect();
  await pool.query('CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT NOT NULL)');await installReportSchema(pool,{testOnly:true});store=createReportStore(pool,{now});
  let saved;
  await t.test('migration requires a backup before production use',async()=>{await assert.rejects(installReportSchema(pool),/backup/);});
  await t.test('validation rejects missing, excessive and unexpected answers',()=>{assert.deepEqual(validateAnswers(sampleAnswers),sampleAnswers);assert.throws(()=>validateAnswers({...sampleAnswers,goal:''}));assert.throws(()=>validateAnswers({...sampleAnswers,goal:'a'.repeat(1501)}));assert.throws(()=>validateAnswers({...sampleAnswers,email:'other@practice.example'}));assert.throws(()=>validateResult({summary:'short'}));});
  await t.test('unentitled accounts cannot submit',async()=>{const id=await user();await assert.rejects(store.submit(id,randomUUID(),sampleAnswers),{code:'membership-required'});});
  await t.test('existing lifetime membership and concurrent double taps create one report',async()=>{const id=await member(),key=randomUUID();const results=await Promise.all(Array.from({length:6},()=>store.submit(id,key,sampleAnswers)));assert.equal(new Set(results.map(r=>r.id)).size,1);assert.equal(results.filter(r=>!r.duplicate).length,1);saved={owner:id,id:results[0].id,key};assert.equal((await store.get(id,saved.id)).status,'queued');});
  await t.test('reusing a submission key with changed answers is rejected',async()=>{await assert.rejects(store.submit(saved.owner,saved.key,{...sampleAnswers,goal:'A different goal.'}),{code:'submission-key-already-used'});});
  await t.test('accounts cannot read another person’s report',async()=>{assert.equal(await store.get(await member(),saved.id),null);assert.equal(await store.get(saved.owner,'not-a-uuid'),null);});
  await t.test('a saved report remains queued through a database and application restart',async()=>{await closePool();await database.stop();await database.start();pool=connect();store=createReportStore(pool,{now});assert.equal((await store.get(saved.owner,saved.id)).status,'queued');});
  await t.test('two workers cannot claim the same queued report',async()=>{const claims=await Promise.all([store.claim('generation'),store.claim('generation')]);assert.equal(claims.filter(Boolean).length,1);await store.complete(claims.find(Boolean),sampleResult,'fictional-test');});
  await t.test('email failure leaves the report readable and queues an independent retry',async()=>{const worker=createNotificationWorker({store,origin:'https://ci.example',notify:async()=>{throw Error('private provider error');}});await worker.tick();const r=await store.get(saved.owner,saved.id);assert.equal(r.status,'ready');assert.deepEqual(r.result,sampleResult);assert.equal(r.mailStatus,'queued');});
  await t.test('mail retry sends only a sign-in-protected report link with stable deduplication key',async()=>{clock+=31000;let sent;const worker=createNotificationWorker({store,origin:'https://ci.example',notify:async message=>{sent=message;return {sent:true};}});await worker.tick();assert.equal(sent.reportUrl,'https://ci.example/profile-reports/#report='+saved.id);assert.equal(sent.idempotencyKey,'ci-report-'+saved.id);assert.deepEqual(Object.keys(sent).sort(),['idempotencyKey','reportUrl','to']);assert.equal((await store.get(saved.owner,saved.id)).mailStatus,'sent');assert.equal((await worker.tick()).delivered,false);});
  await t.test('completed results survive a second restart without regeneration',async()=>{await closePool();await database.stop();await database.start();pool=connect();store=createReportStore(pool,{now});assert.deepEqual((await store.get(saved.owner,saved.id)).result,sampleResult);assert.equal(await store.claim('generation'),null);});
  await t.test('expired generation leases recover and stale workers cannot overwrite results',async()=>{const id=await member(),r=await store.submit(id,randomUUID(),sampleAnswers),old=await store.claim('generation');clock+=180001;const fresh=await store.claim('generation');assert.equal(fresh.id,r.id);assert.notEqual(fresh.lease_id,old.lease_id);assert.equal(await store.complete(old,sampleResult,'stale'),false);assert.equal(await store.complete(fresh,sampleResult,'fictional-test'),true);});
  await t.test('retry backoff is bounded and repeated generation failure is visible',async()=>{const id=await member(),r=await store.submit(id,randomUUID(),sampleAnswers);const worker=createNotificationWorker({store,origin:'https://ci.example',generate:async()=>{throw new ReportError('provider-unavailable');}});for(let n=0;n<5;n++){await worker.tick();clock+=3600001;}assert.equal((await store.get(id,r.id)).status,'needs-attention');const diagnostic=await pool.query('SELECT error_code FROM ci_reports.reports WHERE id=$1',[r.id]);assert.equal(diagnostic.rows[0].error_code,'provider-unavailable');});
  await t.test('abandoned final attempts do not remain stuck',async()=>{const id=await member(),r=await store.submit(id,randomUUID(),sampleAnswers);await pool.query('UPDATE ci_reports.reports SET attempts=4 WHERE id=$1',[r.id]);await store.claim('generation');clock+=180001;await store.claim('generation');assert.equal((await store.get(id,r.id)).status,'needs-attention');});
  await t.test('daily limit contains repeated model usage',async()=>{const id=await member();await store.submit(id,randomUUID(),sampleAnswers);await store.submit(id,randomUUID(),sampleAnswers);await assert.rejects(store.submit(id,randomUUID(),sampleAnswers),{code:'daily-report-limit'});await pool.query("UPDATE ci_reports.reports SET status='needs-attention' WHERE owner_id=$1",[id]);});
  await t.test('payment inbox survives checkout closure and grants only the verified matching email',async()=>{
   const id=await user(),other=await user(),email=id+'@practice.example',receipt={receiptId:'cs_live_durablepayment123456',email,paymentLink:'plink_approved'};
   await Promise.all([store.recordPayment(receipt),store.recordPayment(receipt)]);
   assert.equal(await store.claimPayments(other,other+'@practice.example'),0);assert.equal(await store.entitled(other),false);
   await closePool();await database.stop();await database.start();pool=connect();store=createReportStore(pool,{now});
   assert.equal(await store.claimPayments(id,email.toUpperCase()),1);assert.equal(await store.entitled(id),true);
   await assert.rejects(store.claimPayments(other,email),{code:'receipt-already-claimed'});
   await assert.rejects(store.recordPayment({...receipt,email:'changed@practice.example'}),{code:'receipt-conflict'});
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM ci_reports.paid_receipts WHERE receipt_id=$1',[receipt.receiptId])).rows[0].n,1);
  });
  await t.test('receipt cannot be claimed by another account',async()=>{const one=await user(),two=await user();await store.grant(one,{source:'stripe',receiptId:'cs_test_verified'});await assert.rejects(store.grant(two,{source:'stripe',receiptId:'cs_test_verified'}),{code:'receipt-already-claimed'});});
  await t.test('HTTP sign-in, consent, same-origin protections and owner isolation',async()=>{
   const a=await member(),b=await member();let origin;const handler=createReportHandler({store,ready:true,actor:async req=>req.headers.cookie==='test=a'?{id:a,email:a+'@practice.example',verified:true}:req.headers.cookie==='test=b'?{id:b,verified:true}:null,get origin(){return origin;},origin:'http://127.0.0.1:55452'});
   server=http.createServer(async(req,res)=>{if(!await handler(req,res)){res.writeHead(404);res.end();}});server.listen(55452,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:55452';
   let response=await fetch(origin+'/api/profile-reports');assert.equal(response.status,401);
   const post=(body,extra={})=>fetch(origin+'/api/profile-reports',{method:'POST',headers:{Cookie:'test=a','Content-Type':'application/json',Origin:origin,...extra},body:JSON.stringify(body)});
   const body={requestId:randomUUID(),answers:sampleAnswers,consent:true};response=await post(body,{Origin:'https://other.example'});assert.equal(response.status,403);response=await post({...body,consent:false});assert.equal(response.status,400);
   response=await post(body);assert.equal(response.status,202);const r=await response.json();response=await fetch(origin+'/api/profile-reports/'+r.id,{headers:{Cookie:'test=b'}});assert.equal(response.status,404);response=await fetch(origin+'/api/profile-reports/'+r.id,{headers:{Cookie:'test=a'}});assert.equal(response.status,200);assert.equal((await response.json()).report.status,'queued');
   response=await fetch(origin+'/profile-reports/');assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(await response.text(),/Your next chapter/);
   response=await post({...body,requestId:randomUUID(),answers:{...sampleAnswers,goal:'x'.repeat(18000)}});assert.equal(response.status,413);
   await new Promise(resolve=>server.close(resolve));server=null;
  });
  await t.test('missing provider configuration fails closed and does not consume a job',async()=>{const worker=createNotificationWorker({store,origin:'https://ci.example'});assert.deepEqual(await worker.tick(),{generated:false,delivered:false});assert.throws(()=>createGeminiGenerator({}),{code:'provider-not-configured'});});
  await t.test('Gemini request uses a server-held key, bounded output and validated structured response',async()=>{let request;const generate=createGeminiGenerator({apiKey:'test-only',model:'configured-model',fetchImpl:async(url,options)=>{request={url,options};return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(sampleResult)}]}}]})};}});assert.deepEqual((await generate(sampleAnswers)).result,sampleResult);assert.equal(request.options.headers['x-goog-api-key'],'test-only');assert.equal(JSON.parse(request.options.body).generationConfig.maxOutputTokens,5000);const bad=createGeminiGenerator({apiKey:'test-only',model:'configured-model',fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'MAX_TOKENS'}]})})});await assert.rejects(bad(sampleAnswers),{code:'invalid-model-output'});});
  await t.test('Stripe verification rejects unpaid, wrong-owner, wrong-offer and test-mode receipts',async()=>{const session={id:'cs_live_abcdefghijklmnop',status:'complete',payment_status:'paid',mode:'payment',livemode:true,payment_link:'plink_approved',customer_details:{email:'owner@practice.example'}};let current=session;const verify=createStripeReceiptVerifier({secretKey:'test-only',allowedPaymentLinks:['plink_approved'],fetchImpl:async()=>({ok:true,json:async()=>current})});assert.deepEqual(await verify(session.id,'owner@practice.example'),{source:'stripe',receiptId:session.id,paymentLink:session.payment_link});for(const change of [{payment_status:'unpaid'},{livemode:false},{payment_link:'plink_other'},{customer_details:{email:'other@practice.example'}}]){current={...session,...change};await assert.rejects(verify(session.id,'owner@practice.example'),{code:'receipt-not-eligible'});}});
  await t.test('untrusted report content is rendered as text, never innerHTML',async()=>{const client=await readFile(new URL('./client.js',import.meta.url),'utf8');assert.doesNotMatch(client,/innerHTML|insertAdjacentHTML|eval\(/);assert.equal(escapeHtml('<script>"&'), '&lt;script&gt;&quot;&amp;');});
  await t.test('shared application uses the existing session and verified identity for saved reports',async()=>{
   await pool.query("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'client';CREATE TABLE sessions(token_hash TEXT,user_id TEXT,expires_at BIGINT);CREATE SCHEMA coaching_network;CREATE TABLE coaching_network.account_security(owner_id TEXT,verified_at TIMESTAMPTZ);CREATE TABLE coaching_network.memberships(owner_id TEXT,studio_eligible BOOLEAN,suspended BOOLEAN);CREATE TABLE organization_learning_feedback(id TEXT);");
   const {createHash}=await import('node:crypto'),id=await member(),token=randomBytes(24).toString('hex');
   await pool.query('INSERT INTO sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),id,Date.now()+60000]);await pool.query('INSERT INTO coaching_network.account_security VALUES($1,CURRENT_TIMESTAMP)',[id]);
   const adapter=createPostgresAdapter(pool);adapter.close=async()=>{}; // This test harness owns the shared pool.
   const origin='http://127.0.0.1:55452';server=await createEcosystemServer({adapter,origin,publicAccess:true,reportService:{store,ready:true}});server.listen(55452,'127.0.0.1');await once(server,'listening');
   const cookie='ci_coach_sid='+token;let r=await fetch(origin+'/api/profile-reports/config',{headers:{Cookie:cookie}});assert.equal(r.status,200);assert.equal((await r.json()).entitled,true);
   r=await fetch(origin+'/api/profile-reports',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({requestId:randomUUID(),answers:sampleAnswers,consent:true})});assert.equal(r.status,202);
   await pool.query('UPDATE coaching_network.account_security SET verified_at=NULL WHERE owner_id=$1',[id]);r=await fetch(origin+'/api/profile-reports/config',{headers:{Cookie:cookie}});assert.equal(r.status,401);
   await pool.query('UPDATE coaching_network.account_security SET verified_at=CURRENT_TIMESTAMP WHERE owner_id=$1',[id]);await pool.query('UPDATE sessions SET expires_at=1');r=await fetch(origin+'/api/profile-reports/config',{headers:{Cookie:cookie}});assert.equal(r.status,401);
   await new Promise(resolve=>server.close(resolve));server=null;
  });
  await t.test('mail adapter uses fixed approved report notifications and retains the stable report id',async()=>{
   await pool.query("UPDATE ci_reports.reports SET mail_available_at=0 WHERE status='ready' AND mail_status='queued'");
   let message;const service=createOwnedReportService({pool,origin:'https://ci.example',apiKey:'test-only',model:'configured-model',sendAccountMail:async b=>{message=b;return {sent:true};},fetchImpl:async()=>({ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(sampleResult)}]}}]})})});
   // A ready report from an earlier test remains queued for independent delivery.
   await service.worker.tick();assert.equal(message.kind,'report-ready');assert.match(message.token,/^[a-f0-9]{32}0{16}$/);await service.stop();
  });
  await t.test('fictional preview is isolated by visitor cookie and never grants live membership',async()=>{
   const origin='http://127.0.0.1:55452',preview=createReportPreview({origin});server=http.createServer(async(req,res)=>{await preview(req,res);});server.listen(55452,'127.0.0.1');await once(server,'listening');
   let r=await fetch(origin+'/api/profile-reports/config'),cookie=r.headers.get('set-cookie').split(';')[0];assert.equal((await r.json()).preview,true);r=await fetch(origin+'/api/profile-reports',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({requestId:randomUUID(),answers:sampleAnswers,consent:true})});assert.equal(r.status,202);const report=await r.json();r=await fetch(origin+'/api/profile-reports/'+report.id);assert.equal(r.status,404);r=await fetch(origin+'/api/profile-reports/'+report.id,{headers:{Cookie:cookie}});assert.equal(r.status,200);await new Promise(resolve=>server.close(resolve));server=null;
  });
  await t.test('curated generation saves an owned report without Gemini or email configuration',async()=>{
   const id=await member(),saved=await store.submit(id,randomUUID(),sampleAnswers);
   await pool.query("UPDATE ci_reports.reports SET created_at=to_timestamp(0),available_at=0 WHERE id=$1",[saved.id]);
   const service=createOwnedReportService({pool,origin:'https://ci.example',fetchImpl:async()=>{throw Error('External provider must not be called');}});
   assert.equal((await service.worker.tick()).generated,true);
   const report=await store.get(id,saved.id);assert.equal(report.status,'ready');assert.equal(report.model,'ci-world-curated-reflection-v1');assert.ok(report.result.summary.includes(sampleAnswers.goal));assert.equal(report.mailStatus,'queued');
   assert.equal(await store.get(await member(),saved.id),null);await service.stop();
  });
 }finally{if(server)await new Promise(resolve=>server.close(resolve));if(pool)await closePool();await database.stop();await rm(directory,{recursive:true,force:true});}
});
