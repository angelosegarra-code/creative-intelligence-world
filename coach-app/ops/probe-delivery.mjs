// Explicit operator QA: fixed founder-owned alias, fictional profile, no AI or charge.
import {createHash,randomBytes,scryptSync} from 'node:crypto';
import {questions} from '../profile-reports/model.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
export async function probeDelivery({pool,probeId,origin,port,fetchImpl=fetch,tick=async()=>{}}={}){
 if(!/^[a-f0-9-]{36}$/.test(probeId||'')||!origin||!Number.isInteger(port)||port<1||port>65535)throw Error('Explicit local delivery probe configuration required');
 const owner=digest('ci-delivery-probe:'+probeId).slice(0,48),email='angelo.segarra+ci-delivery-'+probeId.slice(0,8)+'@gmail.com',session=randomBytes(24).toString('hex'),salt=randomBytes(24).toString('hex'),password=randomBytes(32).toString('hex');
 const client=await pool.connect();try{await client.query('BEGIN');const existing=(await client.query('SELECT id FROM users WHERE email=$1',[email])).rows[0];if(existing&&existing.id!==owner)throw Error('Probe alias is already used by another account');
  await client.query("INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,'client',$3,$4) ON CONFLICT(id) DO NOTHING",[owner,email,salt,scryptSync(password,salt,64).toString('hex')]);
  await client.query('INSERT INTO coaching_network.account_security(owner_id,verified_at) VALUES($1,CURRENT_TIMESTAMP) ON CONFLICT(owner_id) DO NOTHING',[owner]);
  await client.query("INSERT INTO ci_reports.entitlements(owner_id,source) VALUES($1,'pilot') ON CONFLICT(owner_id) DO NOTHING",[owner]);
  await client.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)',[digest(session),owner,Date.now()+180000]);await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 const call=async(path,body)=>{const r=await fetchImpl('http://127.0.0.1:'+port+path,{method:body?'POST':'GET',headers:{Cookie:'ci_coach_sid='+session,Origin:origin,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});const b=await r.json();if(!r.ok)throw Error('Delivery probe request failed at '+path);return b;};
 try{
  const config=await call('/api/profile-reports/config');if(!config.ready||!config.entitled||config.method!=='curated'||config.preview)throw Error('Probe requires real guided-report delivery; no AI processing permitted');
  const answers=Object.fromEntries(questions.map(([k,label])=>[k,k==='name'?'Fictional launch delivery check':k==='goal'?'Explore one small painting experiment.':'Fictional example: '+label]));
  const submitted=await call('/api/profile-reports',{requestId:probeId,answers,consent:true});let report;
  for(let attempt=0;attempt<100;attempt++){await tick();report=(await call('/api/profile-reports/'+submitted.id)).report;if(report.status==='needs-attention'||report.mailStatus==='needs-attention')throw Error('Profile or delivery needs attention');if(report.status==='ready'&&report.mailStatus==='sent')break;await new Promise(r=>setTimeout(r,1000));}
  if(report?.status!=='ready'||report.mailStatus!=='sent')throw Error('Profile delivery was not confirmed within the probe window');
  const account=await call('/api/individual/account');if(!account.signedIn||!account.entitled)throw Error('Individual access is unavailable');
  const journey=await call('/api/individual/journey');let goal=journey.goals.find(g=>g.title==='Fictional delivery-check goal');if(!goal)goal=await call('/api/individual/journey/goals',{title:'Fictional delivery-check goal',motivation:'Verify the saved pathway without customer data',uncertainty:'One small step'});
  const detail=await call('/api/individual/journey/goals/'+goal.id);if(!detail.goal)throw Error('Saved pathway was not readable');
  return {profileReady:true,notificationAccepted:true,individualAccessVerified:true,savedGoalReadable:true,aiUsed:false,realPaymentUsed:false};
 }finally{await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(session)]);}
}
