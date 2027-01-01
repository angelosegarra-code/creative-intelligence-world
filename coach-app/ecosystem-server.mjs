// Shared HTTP origin and existing users/sessions; never starts a demo seed or migrates on boot.
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createPostgresAdapter} from './postgres-adapter.mjs';
import {createPostgresServer,stagingAccess} from './postgres-server.mjs';
import {createApp} from '../coaching-network-prototype/server.mjs';
import {createPracticeBilling,handlePracticeWebhook} from './practice-billing.mjs';
import {dispatchPracticeReminders} from '../coaching-network-prototype/practice-tools.mjs';
import {createAccountMailer} from './account-mail.mjs';
import {createAccountSecurity} from './account-security.mjs';
import {createReportHandler} from './profile-reports/http.mjs';
import {createOwnedReportService} from './profile-reports/service.mjs';
import {PROMPT_VERSION} from './profile-reports/model.mjs';
import {ADAPTIVE_VERSION} from './adaptive-coach/model.mjs';
import {createAdaptiveService} from './adaptive-coach/service.mjs';
import {createIndividualHandler} from './individual/http.mjs';
import {createAdaptiveHandler} from './adaptive-coach/http.mjs';

export function networkStore(pool){
 return {embedded:false,query:(sql,args=[])=>pool.query(sql,args),async transaction(work){const client=await pool.connect();try{await client.query('BEGIN');const value=await work({query:(sql,args=[])=>client.query(sql,args)});await client.query('COMMIT');return value}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}};
}
const digest=s=>createHash('sha256').update(s).digest('hex');
export async function createEcosystemServer({adapter,origin,publicAccess=false,publicNetworkAccess=false,mail=null,sendAccountMail=null,reportService=null,adaptiveService=null,practiceToolsEnabled=false,practiceRemindersEnabled=false,practiceBilling=null}={}){
 if(!adapter||!origin)throw Error('Database adapter and explicit origin required');
 if(publicNetworkAccess&&(!sendAccountMail||publicAccess))throw Error('Public coach registration requires verified account email and a separate protected Studio');
 const pool=adapter.pool,db=networkStore(pool);
 const ready=await pool.query("SELECT to_regclass('coaching_network.memberships') AS membership,to_regclass('public.organization_learning_feedback') AS feedback");
 if(!ready.rows[0]?.membership||!ready.rows[0]?.feedback)throw Error('Apply reviewed ecosystem migration after backup before starting');
 if(practiceToolsEnabled){const r=await pool.query("SELECT to_regclass('coaching_network.practice_slots') AS slots,to_regclass('coaching_network.practice_bookings') AS bookings");if(!r.rows[0]?.slots||!r.rows[0]?.bookings)throw Error('Apply reviewed practice tools migration before enabling');}
 if(practiceRemindersEnabled&&(!practiceToolsEnabled||!sendAccountMail))throw Error('Practice reminders require enabled tools and approved mail relay');
 let accountSecurity=null;
 if(sendAccountMail){const table=await pool.query("SELECT to_regclass('coaching_network.account_security') AS security");if(!table.rows[0]?.security)throw Error('Apply reviewed account security migration before enabling account mail');accountSecurity=createAccountSecurity({db,mail:sendAccountMail})}
 const studio=createPostgresServer(adapter,{publicAccess,accountSecurity,sendAccountMail});
 const staging=process.env.RENDER&&!publicAccess?stagingAccess(process.env.STAGING_ACCESS_USER,process.env.STAGING_ACCESS_PASSWORD):null;
 const network=await createApp({db,demo:false,seedData:false,origin,secure:new URL(origin).protocol==='https:',basePath:'/network',sharedStudioLogin:true,publicNetwork:publicNetworkAccess,individualAvailable:!!reportService&&!!accountSecurity,practiceToolsEnabled,practiceRemindersEnabled,practiceBilling,mail:sendAccountMail?((to,token)=>sendAccountMail({to,kind:'recovery',token})):mail,accountSecurity});
 const response=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
 // Opt-in only. No schema installation, payment activation or provider calls on boot.
 const resolveReportActor=async req=>{
  const sid=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('ci_coach_sid='))?.slice(13);
  if(!sid)return null;
  const row=(await pool.query(`SELECT u.id,u.email,u.role,a.verified_at FROM sessions s JOIN users u ON u.id=s.user_id JOIN coaching_network.account_security a ON a.owner_id=u.id WHERE s.token_hash=$1 AND s.expires_at>$2`,[digest(sid),Date.now()])).rows[0];
  return row?{id:row.id,email:row.email,role:row.role,verified:!!row.verified_at}:null;
 };
 const reportHandler=reportService?createReportHandler({...reportService,origin,adaptiveAvailable:!!adaptiveService,actor:resolveReportActor}):null;
 const adaptiveHandler=adaptiveService?createAdaptiveHandler({...adaptiveService,origin,actor:resolveReportActor}):null;
 const individualHandler=reportService&&accountSecurity?createIndividualHandler({adapter,db,origin,accountSecurity,sendAccountMail,actor:resolveReportActor,reportStore:reportService.store,adaptiveAvailable:!!adaptiveService}):null;
 const attempts=new Map();
 const server=http.createServer(async(req,res)=>{try{
  const path=new URL(req.url,origin).pathname;
  if(practiceBilling&&path==='/network/api/practice-billing/webhook'&&await handlePracticeWebhook(req,res,practiceBilling))return;
  if(reportService?.stripeWebhookHandler&&await reportService.stripeWebhookHandler(req,res))return;
  if(individualHandler&&await individualHandler(req,res))return;
  if(reportHandler&&await reportHandler(req,res))return;
  if(adaptiveHandler&&await adaptiveHandler(req,res))return;
  if(path==='/health'){await pool.query('SELECT 1');return response(res,200,{ok:true,storage:'postgresql',identity:'shared'})}
  if((path==='/network'||path.startsWith('/network/'))&&process.env.RENDER&&!publicAccess&&!publicNetworkAccess&&(!staging||(!staging.hasSession(req)&&!staging.hasCredentials(req))))return studio.emit('request',req,res);
  if(path==='/network'){res.writeHead(303,{Location:'/network/','Cache-Control':'no-store'});return res.end()}
  if(path.startsWith('/network/')){req.url=req.url.slice('/network'.length);return network.emit('request',req,res)}
  if(path.startsWith('/api/')&&req.method!=='GET'&&publicAccess){
   if(req.headers.origin!==origin)return response(res,403,{error:'Open this workspace directly to submit changes'});
   if(['/api/login','/api/register'].includes(path)){
    // Same service proxy address is used conservatively; untrusted forwarded IPs are not accepted.
    const key=(req.socket.remoteAddress||'unknown')+path,now=Date.now();
    if(attempts.size>10000)for(const [k,v] of attempts)if(v.expires<now)attempts.delete(k);
    const limit=attempts.get(key);const bucket=limit&&limit.expires>now?limit:{count:0,expires:now+900000};bucket.count++;attempts.set(key,bucket);
    if(bucket.count>30)return response(res,429,{error:'Too many attempts. Try again later.'});
   }
  }
  // Directory membership never silently grants Studio entitlement. Existing Studio accounts
  // without network memberships retain their existing authorization contract.
  if(path.startsWith('/api/')&&!['/api/login','/api/register','/api/logout','/api/me'].includes(path)){
   const sid=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('ci_coach_sid='))?.slice(13);
   if(sid){const a=(await pool.query(`SELECT u.role,m.studio_eligible,m.suspended FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN coaching_network.memberships m ON m.owner_id=u.id WHERE s.token_hash=$1 AND s.expires_at>$2`,[digest(sid),Date.now()])).rows[0];if(a?.role==='coach'&&(a.suspended||a.studio_eligible===false))return response(res,403,{error:'Coach Studio access has not been activated for this professional membership.'})}
  }
  return studio.emit('request',req,res);
 }catch{response(res,503,{error:'The workspace is temporarily unavailable. Please try again.'})}});
 server.requestTimeout=20000;server.headersTimeout=15000;
 let reminderTimer=null,reminderRunning=false,reminderJob=null;
 if(practiceRemindersEnabled){const tick=()=>{if(reminderRunning)return;reminderRunning=true;reminderJob=dispatchPracticeReminders(db,sendAccountMail).catch(()=>console.error('Practice reminder dispatch failed')).finally(()=>{reminderRunning=false})};reminderTimer=setInterval(tick,60000);reminderTimer.unref()}
 if(reportService?.start)server.once('listening',()=>reportService.start());
 if(adaptiveService?.start)server.once('listening',()=>adaptiveService.start());
 let draining=null;
 // Finish in-flight durable jobs before closing their database connections.
 server.drain=()=>draining||(draining=(async()=>{if(reminderTimer)clearInterval(reminderTimer);await Promise.all([reportService?.stop?.(),adaptiveService?.stop?.(),reminderJob]);await adapter.close();})());
 server.on('close',()=>{void server.drain().catch(()=>console.error('CI_ECOSYSTEM_SHUTDOWN_UNCONFIRMED'));});
 return server;
}
export async function startEcosystemFromEnvironment(){
 if(process.env.CI_ECOSYSTEM_SCHEMA_READY!=='yes')throw Error('Verified migration and backup reference required before ecosystem startup');
 const sendAccountMail=createAccountMailer();
 if(process.env.CI_ECOSYSTEM_PUBLIC==='approved'&&!sendAccountMail)throw Error('Configure verified account email before public onboarding');
 const adapter=createPostgresAdapter();
 let reportService=null;
 if(process.env.CI_REPORTS_ENABLED==='approved'){
  if(process.env.CI_REPORT_METHOD==='gemini'&&process.env.CI_GEMINI_PAID_READY!=='yes')throw Error('Verify paid Gemini data handling before generating private customer reports');
  if(process.env.CI_REPORTS_SCHEMA_READY!=='yes'||process.env.CI_REPORT_PROMPT_APPROVED!==PROMPT_VERSION)throw Error('Report schema and reviewed interpretation required before activation');
  const table=await adapter.pool.query("SELECT to_regclass('ci_reports.reports') AS reports,to_regclass('ci_reports.entitlements') AS entitlements");
  if(!table.rows[0].reports||!table.rows[0].entitlements)throw Error('Reviewed report migration is missing');
  reportService=createOwnedReportService({pool:adapter.pool,origin:process.env.CI_ECOSYSTEM_ORIGIN,method:process.env.CI_REPORT_METHOD||'curated',apiKey:process.env.GEMINI_API_KEY,model:process.env.CI_REPORT_MODEL,sendAccountMail:process.env.CI_REPORT_MAIL_READY==='yes'?sendAccountMail:null,stripeKey:process.env.CI_REPORT_STRIPE_KEY,stripeWebhookSecret:process.env.CI_REPORT_STRIPE_WEBHOOK_SECRET,paymentLinks:(process.env.CI_REPORT_PAYMENT_LINK_IDS||'').split(',').filter(Boolean),onWorkerError:code=>console.error(code)});
 }
 let adaptiveService=null;
 if(process.env.CI_ADAPTIVE_ENABLED==='approved'){
  if(process.env.CI_GEMINI_PAID_READY!=='yes')throw Error('Verify paid Gemini data handling before processing private customer records');
  if(process.env.CI_ADAPTIVE_SCHEMA_READY!=='yes'||process.env.CI_ADAPTIVE_PROMPT_APPROVED!==ADAPTIVE_VERSION)throw Error('Reviewed adaptive schema and prompt required');
  const table=await adapter.pool.query("SELECT to_regclass('ci_reports.adaptive_turns') AS turns");
  if(!table.rows[0].turns)throw Error('Reviewed adaptive migration is missing');
  adaptiveService=createAdaptiveService({pool:adapter.pool,apiKey:process.env.GEMINI_API_KEY,model:process.env.CI_ADAPTIVE_MODEL});
 }
 let practiceBilling=null;
 if(process.env.CI_PRACTICE_BILLING_APPROVED==='yes'){
  if(process.env.CI_PRACTICE_TOOLS!=='approved')throw Error('Enable practice tools before billing');
  const table=await adapter.pool.query("SELECT to_regclass('coaching_network.practice_billing') AS billing,to_regclass('coaching_network.practice_billing_events') AS events");
  if(!table.rows[0]?.billing||!table.rows[0]?.events)throw Error('Apply reviewed practice billing migration first');
  practiceBilling=createPracticeBilling({db:networkStore(adapter.pool),origin:process.env.CI_ECOSYSTEM_ORIGIN,key:process.env.CI_PRACTICE_STRIPE_KEY,priceId:process.env.CI_PRACTICE_PRICE_ID,webhookSecret:process.env.CI_PRACTICE_WEBHOOK_SECRET,mode:process.env.CI_PRACTICE_BILLING_MODE||'test',testOwnerIds:(process.env.CI_PRACTICE_TEST_OWNER_IDS||'').split(',').map(id=>id.trim()).filter(Boolean)});
  await practiceBilling.verifyPrice();
 }
 const server=await createEcosystemServer({adapter,adaptiveService,origin:process.env.CI_ECOSYSTEM_ORIGIN,publicAccess:process.env.CI_ECOSYSTEM_PUBLIC==='approved',publicNetworkAccess:process.env.CI_NETWORK_PUBLIC==='approved',sendAccountMail,reportService,practiceBilling,practiceToolsEnabled:process.env.CI_PRACTICE_TOOLS==='approved',practiceRemindersEnabled:process.env.CI_PRACTICE_REMINDERS==='approved'});
 server.listen(Number(process.env.PORT||3100),'0.0.0.0',()=>console.log('CI World ecosystem ready'));
 process.on('SIGTERM',()=>server.close(async()=>{try{await server.drain();process.exit(0);}catch{process.exit(1);}}));
 return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await startEcosystemFromEnvironment();

