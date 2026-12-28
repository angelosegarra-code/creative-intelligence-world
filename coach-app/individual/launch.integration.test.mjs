import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import Stripe from 'stripe';
import {probeDelivery} from '../ops/probe-delivery.mjs';
import {createEcosystemServer} from '../ecosystem-server.mjs';
import {createPostgresAdapter} from '../postgres-adapter.mjs';
import {createOwnedReportService} from '../profile-reports/service.mjs';
import {questions} from '../profile-reports/model.mjs';
import {createAdaptiveStore} from '../adaptive-coach/store.mjs';
import {createAdaptiveWorker} from '../adaptive-coach/service.mjs';

// Full mounted service, isolated PostgreSQL, signed fictional event and fake delivery.
// No external network request, actual Stripe charge or live AI response is involved.
test('mounted launch journey: signed payment to private report to returning progress review',{timeout:120000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ci-launch-')),dbPassword=randomBytes(24).toString('hex');
 const database=new EmbeddedPostgres({databaseDir:dir,user:'ci_test',password:dbPassword,port:55469,persistent:true,autoRehydrateSymlinks:true,postgresFlags:['-c','unix_socket_directories='],onLog:()=>{},onError:()=>{}});
 const prior=Object.fromEntries(['RENDER','STAGING_ACCESS_USER','STAGING_ACCESS_PASSWORD'].map(k=>[k,process.env[k]]));
 const origin='http://127.0.0.1:55885',signingSecret='fictional-local-signing-secret',link='plink_fixture';
 const credentials={email:'launch@practice.example',password:'Fictional-local-password-for-launch-test'};
 const mail=[],providerInputs=[];let pool,server,reports,mountedReports,adaptive,cookie='',reportId,goalId,firstReview,closing=false;
 function connect(){pool=new pg.Pool({connectionString:`postgresql://ci_test:${dbPassword}@127.0.0.1:55469/ci_launch_test`,max:5});pool.on('error',e=>{if(!closing)throw e;});return pool;}
 const guidance=context=>({reflection:context.reflections.length?'You said the shorter action felt manageable.':'You have chosen to explore a first step.',learning:context.learning.length?'You noticed a smaller start helped on this occasion.':'You can learn from a small experiment without needing a fixed result.',nextStep:context.reflections.length?'If it feels useful, consider trying two colors.':'If you wish, consider making one blue mark.',whyThisStep:'This invitation connects to the goal and observations you chose to save.',question:'What would make this step feel manageable for you?',reviewPrompt:'After trying it, return and note what helped or changed.'});
 async function start(){connect();const adapter=createPostgresAdapter(pool);reports=createOwnedReportService({pool,origin,sendAccountMail:async m=>{mail.push(m);return {sent:true};},stripeWebhookSecret:signingSecret,paymentLinks:[link]});const store=createAdaptiveStore(pool);adaptive={store,ready:true,model:'fictional-local-provider',worker:createAdaptiveWorker({store,generate:async context=>{providerInputs.push(context);return {result:guidance(context),model:'fictional-local-provider'};}})};
  // Tick explicitly so queue assertions are deterministic. Nothing runs remotely.
  mountedReports={...reports,start(){}};server=await createEcosystemServer({adapter,origin,publicNetworkAccess:true,sendAccountMail:async m=>{mail.push(m);return {sent:true};},reportService:mountedReports,adaptiveService:adaptive});server.listen(55885,'127.0.0.1');await once(server,'listening');}
 async function stop(){if(server){closing=true;server.closeAllConnections();const serverDrain=server.drain();await new Promise(r=>server.close(r));server=null;await serverDrain;pool=null;closing=false;}}
 async function request(path,body,options={}){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{Cookie:cookie,Origin:origin,...(body?{'Content-Type':'application/json'}:{}),...options.headers},...(body?{body:JSON.stringify(body)}:{}),...options});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const type=r.headers.get('content-type')||'';return {status:r.status,body:type.includes('application/json')?await r.json():await r.text(),headers:r.headers};}
 async function ok(path,body,status=200){const r=await request(path,body);assert.equal(r.status,status,path+': '+JSON.stringify(r.body));return r.body;}
 try{
  await database.initialise();await database.start();await database.createDatabase('ci_launch_test');connect();
  for(const file of ['../db/postgres-schema.sql','../db/organizations.sql','../../coaching-network-prototype/schema.sql','../db/account-security.sql','../profile-reports/schema.sql','../adaptive-coach/schema.sql'])await pool.query(await readFile(new URL(file,import.meta.url),'utf8'));await pool.end();pool=null;
  process.env.RENDER='true';process.env.STAGING_ACCESS_USER='fictional-stage';process.env.STAGING_ACCESS_PASSWORD='fictional-local-staging-only';await start();
  await t.test('individual service opens while Studio remains protected',async()=>{assert.equal((await request('/')).status,401);assert.equal((await request('/api/organizations')).status,401);assert.equal((await request('/individual/')).status,200);for(const route of ['individual','profile-reports','adaptive-coach']){const r=await fetch(origin+'/'+route,{redirect:'manual'});assert.equal(r.status,303);assert.equal(r.headers.get('location'),'/'+route+'/');}const config=await ok('/network/api/config');assert.equal(config.individualAvailable,true);const page=await ok('/network/account');assert.match(page,/id="individual-entry"/);const script=await ok('/network/network.js');assert.match(script,/link.href='\/individual\/'/);});
  await t.test('only signed paid notifications activate the matching verified individual',async()=>{
   const session={object:'checkout.session',id:'cs_live_fictionalLaunch123456',livemode:true,mode:'payment',status:'complete',payment_status:'paid',payment_link:link,customer_details:{email:credentials.email}};
   const event={id:'evt_fixture_launch',object:'event',livemode:true,type:'checkout.session.completed',data:{object:session}},payload=JSON.stringify(event),signature=Stripe.webhooks.generateTestHeaderString({payload,secret:signingSecret});
   const post=header=>fetch(origin+'/api/profile-reports/stripe-webhook',{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':header},body:payload});
   assert.equal((await post('invalid')).status,400);assert.equal((await post(signature)).status,200);assert.equal((await post(signature)).status,200);
   assert.equal((await request('/api/profile-reports/config')).status,401);
   await ok('/api/individual/register',{...credentials,adult:true,consent:true},202);assert.equal((await request('/api/individual/login',credentials)).status,403);
   const verification=mail.find(m=>m.kind==='verify');assert.ok(verification);await ok('/network/api/auth/verify',{token:verification.token});await ok('/api/individual/login',credentials);assert.equal((await ok('/api/individual/account')).entitled,true);assert.equal((await ok('/api/profile-reports/config')).entitled,true);
   assert.equal((await pool.query('SELECT count(*)::int AS n FROM ci_reports.paid_receipts')).rows[0].n,1);assert.equal((await pool.query('SELECT count(*)::int AS n FROM coaching_network.memberships')).rows[0].n,0);
  });
  await t.test('a profile becomes readable and sends only a private sign-in link',async()=>{
   const answers=Object.fromEntries(questions.map(([key,label])=>[key,key==='name'?'Fictional Morgan':key==='goal'?'Explore painting in small steps.':'Fictional response: '+label]));
   const result=await ok('/api/profile-reports',{requestId:randomUUID(),answers,consent:true},202);reportId=result.id;
   assert.equal((await ok('/api/profile-reports/'+reportId)).report.status,'queued');const tick=await reports.worker.tick();assert.equal(tick.generated,true);assert.equal(tick.delivered,true);
   const report=(await ok('/api/profile-reports/'+reportId)).report;assert.equal(report.status,'ready');assert.equal(report.mailStatus,'sent');assert.ok(report.result.nextSteps);assert.equal(mail.filter(m=>m.kind==='report-ready').length,1);const notification=mail.find(m=>m.kind==='report-ready');assert.equal(notification.to,credentials.email);assert.match(notification.token,/^[a-f0-9]{32}0{16}$/);assert.deepEqual(Object.keys(notification).sort(),['kind','to','token']);
   assert.match(await ok('/profile-reports/client.js'),/:'\/individual\/'/);
  });
  await t.test('explicitly chosen steps become experiments and saved reflections',async()=>{
   const goal=await ok('/api/individual/journey/goals',{title:'Explore one color',motivation:'Make space for painting',uncertainty:'How small to start'},201);goalId=goal.id;
   const review=await ok('/api/adaptive-coach',{requestId:randomUUID(),goalId,question:'Where might I start?',consent:true},202);firstReview=review.id;assert.equal((await adaptive.worker.tick()).generated,true);const turn=(await ok('/api/adaptive-coach/'+firstReview)).turn;assert.equal(turn.status,'ready');assert.equal((await pool.query('SELECT count(*)::int AS n FROM challenges')).rows[0].n,0,'AI guidance is not silently adopted');
   const path='/api/individual/journey/goals/'+goalId;
   const challenge=await ok(path+'/challenges',{text:turn.result.nextStep},201);
   const experiment=await ok(path+'/experiments',{challengeId:challenge.id,possibility:'An easier beginning',action:'Try a blue mark',notice:'How starting feels'},201);
   const reflection=await ok(path+'/reflections',{experimentId:experiment.id,text:'One blue mark felt manageable. Ten minutes had felt too much.'},201);
   await ok(path+'/learning',{reflectionId:reflection.id,changed:'A smaller start helped today',nextMove:'Explore a second color'},201);
   await ok(path+'/revision',{title:'Explore two colors',motivation:'Follow curiosity',uncertainty:'Which colors to try',status:'active'});
  });
  await t.test('returning session restores progress and next guidance uses changed observations',async()=>{
   await ok('/api/individual/logout',{});cookie='';assert.equal((await request('/api/adaptive-coach/'+firstReview)).status,401);await stop();await start();await ok('/api/individual/login',credentials);
   const account=await ok('/api/individual/account');assert.equal(account.entitled,true);const detail=await ok('/api/individual/journey/goals/'+goalId);assert.equal(detail.goal.title,'Explore two colors');assert.equal(detail.learning.length,1);assert.equal((await ok('/api/profile-reports/'+reportId)).report.status,'ready');
   const review=await ok('/api/adaptive-coach',{requestId:randomUUID(),goalId,question:'What could I adapt?',consent:true},202);assert.equal((await adaptive.worker.tick()).generated,true);const latest=providerInputs.at(-1);assert.equal(latest.goal.title,'Explore two colors');assert.match(latest.reflections[0].text,/manageable/);assert.equal(latest.previousGuidance.length,1);assert.doesNotMatch(JSON.stringify(latest),/@practice.example|password_hash|password_salt/);assert.notEqual((await ok('/api/adaptive-coach/'+review.id)).turn.result.nextStep,(await ok('/api/adaptive-coach/'+firstReview)).turn.result.nextStep);
   assert.equal((await request('/')).status,401);assert.equal(mail.filter(m=>m.kind==='report-ready').length,1,'Returning does not send a duplicate report notification');
  });
  await t.test('operator probe uses only a founder alias and fictional private records',async()=>{
   const probeId=randomUUID(),result=await probeDelivery({pool,probeId,origin,port:55885,tick:()=>reports.worker.tick()});assert.equal(result.profileReady,true);assert.equal(result.notificationAccepted,true);assert.equal(result.savedGoalReadable,true);assert.equal(result.aiUsed,false);assert.equal(result.realPaymentUsed,false);
   assert.ok(mail.some(m=>m.to==='angelo.segarra+ci-delivery-'+probeId.slice(0,8)+'@gmail.com'&&m.kind==='report-ready'));const again=await probeDelivery({pool,probeId,origin,port:55885,tick:()=>reports.worker.tick()});assert.equal(again.profileReady,true);assert.equal(mail.filter(m=>m.to==='angelo.segarra+ci-delivery-'+probeId.slice(0,8)+'@gmail.com'&&m.kind==='report-ready').length,1);
  });
  await t.test('shutdown finishes in-flight work before closing database connections',async()=>{
   let release,announce;const gate=new Promise(r=>release=r),started=new Promise(r=>announce=r);const original=mountedReports.stop;
   mountedReports.stop=async()=>{announce();await gate;await pool.query('SELECT 1');await original();};
   const activeServer=server;server=null;activeServer.closeAllConnections();const closed=new Promise(r=>activeServer.close(r));await started;
   assert.equal(pool.ending,false);assert.equal((await pool.query('SELECT 1 AS alive')).rows[0].alive,1);release();await closed;await activeServer.drain();assert.equal(pool.ended,true);pool=null;
  });
 }finally{await stop();if(pool)await pool.end();await database.stop();await rm(dir,{recursive:true,force:true});for(const [k,v] of Object.entries(prior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
