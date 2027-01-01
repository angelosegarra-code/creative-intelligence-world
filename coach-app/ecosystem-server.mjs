// Shared HTTP origin and existing users/sessions; never starts a demo seed or migrates on boot.
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createPostgresAdapter} from './postgres-adapter.mjs';
import {createPostgresServer,stagingAccess} from './postgres-server.mjs';
import {createApp} from '../coaching-network-prototype/server.mjs';
import {dispatchPracticeReminders} from '../coaching-network-prototype/practice-tools.mjs';
import {createAccountMailer} from './account-mail.mjs';
import {createAccountSecurity} from './account-security.mjs';

export function networkStore(pool){
 return {embedded:false,query:(sql,args=[])=>pool.query(sql,args),async transaction(work){const client=await pool.connect();try{await client.query('BEGIN');const value=await work({query:(sql,args=[])=>client.query(sql,args)});await client.query('COMMIT');return value}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}}};
}
const digest=s=>createHash('sha256').update(s).digest('hex');
export async function createEcosystemServer({adapter,origin,publicAccess=false,publicNetworkAccess=false,mail=null,sendAccountMail=null,practiceToolsEnabled=false,practiceRemindersEnabled=false}={}){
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
 const network=await createApp({db,demo:false,seedData:false,origin,secure:new URL(origin).protocol==='https:',basePath:'/network',sharedStudioLogin:true,publicNetwork:publicNetworkAccess,practiceToolsEnabled,practiceRemindersEnabled,mail:sendAccountMail?((to,token)=>sendAccountMail({to,kind:'recovery',token})):mail,accountSecurity});
 const response=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
 const attempts=new Map();
 const server=http.createServer(async(req,res)=>{try{
  const path=new URL(req.url,origin).pathname;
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
 let timer=null,running=false;
 if(practiceRemindersEnabled){const tick=async()=>{if(running)return;running=true;try{await dispatchPracticeReminders(db,sendAccountMail)}catch{console.error('Practice reminder dispatch failed')}finally{running=false}};timer=setInterval(tick,60000);timer.unref()}
 server.on('close',()=>{if(timer)clearInterval(timer);studio.emit('close')});
 return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 if(process.env.CI_ECOSYSTEM_SCHEMA_READY!=='yes')throw Error('Verified migration and backup reference required before ecosystem startup');
 const sendAccountMail=createAccountMailer();
 if(process.env.CI_ECOSYSTEM_PUBLIC==='approved'&&!sendAccountMail)throw Error('Configure verified account email before public onboarding');
 const adapter=createPostgresAdapter();
 const server=await createEcosystemServer({adapter,origin:process.env.CI_ECOSYSTEM_ORIGIN,publicAccess:process.env.CI_ECOSYSTEM_PUBLIC==='approved',publicNetworkAccess:process.env.CI_NETWORK_PUBLIC==='approved',sendAccountMail,practiceToolsEnabled:process.env.CI_PRACTICE_TOOLS==='approved',practiceRemindersEnabled:process.env.CI_PRACTICE_REMINDERS==='approved'});
 server.listen(Number(process.env.PORT||3100),'0.0.0.0',()=>console.log('CI World ecosystem ready'));
 process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
}

