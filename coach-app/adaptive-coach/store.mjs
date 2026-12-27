import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {coachingContext,ADAPTIVE_VERSION,AdaptiveError,validateGuidance} from './model.mjs';
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export async function installAdaptiveSchema(pool,{backupReference,testOnly=false}={}){
 if(!backupReference&&!testOnly)throw Error('Verified backup reference required');
 if(testOnly){const r=(await pool.query('SELECT current_database() AS name,host(inet_server_addr()) AS host')).rows[0];if(r.name!=='ci_adaptive_test'||!['127.0.0.1','::1'].includes(r.host))throw Error('Isolated adaptive test database required');}
 const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(184320947,10)');await c.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export function createAdaptiveStore(pool,{now=Date.now}={}){
 const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
 async function entitled(c,owner){return !!(await rows(c,'SELECT 1 FROM ci_reports.entitlements e JOIN public.users u ON u.id=e.owner_id WHERE e.owner_id=$1 AND u.role=\'client\'',[owner]))[0];}
 async function context(c,owner,goalId,question){
  const [goal]=await rows(c,`SELECT v.title,v.motivation,v.uncertainty,v.status FROM journey_goals g JOIN journey_goal_revisions v ON v.id=(SELECT id FROM journey_goal_revisions WHERE goal_id=g.id ORDER BY created_at DESC,id DESC LIMIT 1) WHERE g.id=$1 AND g.client_id=$2`,[goalId,owner]);
  if(!goal)throw new AdaptiveError('goal-unavailable',404);
  const [profile]=await rows(c,'SELECT primary_mode AS primary,secondary_mode AS secondary,summary FROM journey_profiles WHERE client_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[owner]);
  const queries={
   revisions:'SELECT title,motivation,uncertainty,status,created_at AS "createdAt" FROM journey_goal_revisions WHERE goal_id=$1 ORDER BY created_at DESC,id DESC LIMIT 5',
   explorations:'SELECT perspective,note,created_at AS "createdAt" FROM journey_explorations WHERE goal_id=$1 ORDER BY created_at DESC,id DESC LIMIT 5',
   challenges:'SELECT c.text,c.coach_id<>c.client_id AS "fromCoach",c.created_at AS "createdAt" FROM challenges c JOIN journey_challenge_links j ON j.challenge_id=c.id WHERE j.goal_id=$1 ORDER BY c.created_at DESC,c.id DESC LIMIT 5',
   experiments:'SELECT e.possibility,e.action,e.notice,e.created_at AS "createdAt" FROM journey_experiments e JOIN journey_challenge_links j ON j.challenge_id=e.challenge_id WHERE j.goal_id=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 5',
   reflections:'SELECT r.text,r.created_at AS "createdAt" FROM reflections r JOIN journey_reflection_links l ON l.reflection_id=r.id JOIN journey_challenge_links j ON j.challenge_id=r.challenge_id WHERE j.goal_id=$1 ORDER BY r.created_at DESC,r.id DESC LIMIT 5',
   learning:'SELECT n.changed,n.next_move AS "nextMove",n.created_at AS "createdAt" FROM journey_learning n JOIN reflections r ON r.id=n.reflection_id JOIN journey_challenge_links j ON j.challenge_id=r.challenge_id WHERE j.goal_id=$1 ORDER BY n.created_at DESC,n.id DESC LIMIT 5'
  };
  const data={goal,profile};for(const [key,sql] of Object.entries(queries))data[key]=(await rows(c,sql,[goalId])).reverse();
  data.previousGuidance=(await rows(c,"SELECT result FROM ci_reports.adaptive_turns WHERE owner_id=$1 AND goal_id=$2 AND status='ready' ORDER BY created_at DESC,id DESC LIMIT 2",[owner,goalId])).reverse().map(r=>r.result);
  return coachingContext(data,question);
 }
 return {
  entitled:owner=>entitled(pool,owner),
  async goals(owner){return rows(pool,`SELECT g.id,v.title FROM journey_goals g JOIN journey_goal_revisions v ON v.id=(SELECT id FROM journey_goal_revisions WHERE goal_id=g.id ORDER BY created_at DESC,id DESC LIMIT 1) WHERE g.client_id=$1 ORDER BY v.created_at DESC,v.id DESC LIMIT 30`,[owner]);},
  async submit(owner,requestId,goalId,question){
   if(!uuid(requestId)||typeof goalId!=='string'||!/^[a-f0-9]{48}$/.test(goalId)||typeof question!=='string'||question.length>1200)throw new AdaptiveError('check-request');
   const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
    if(!await entitled(c,owner))throw new AdaptiveError('membership-required',403);
    const [prior]=await rows(c,'SELECT id,goal_id,context FROM ci_reports.adaptive_turns WHERE owner_id=$1 AND request_id=$2',[owner,requestId]);
    if(prior){if(prior.goal_id!==goalId||prior.context.question!==question.trim())throw new AdaptiveError('request-already-used',409);await c.query('COMMIT');return {id:prior.id,duplicate:true};}
    const snapshot=await context(c,owner,goalId,question),hash=createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const [same]=await rows(c,"SELECT id FROM ci_reports.adaptive_turns WHERE owner_id=$1 AND goal_id=$2 AND context_hash=$3 AND status IN ('queued','generating')",[owner,goalId,hash]);
    if(same){await c.query('COMMIT');return {id:same.id,duplicate:true};}
    const [count]=await rows(c,"SELECT count(*)::int AS n FROM ci_reports.adaptive_turns WHERE owner_id=$1 AND created_at>CURRENT_TIMESTAMP-INTERVAL '1 day'",[owner]);if(count.n>=10)throw new AdaptiveError('daily-limit',429);
    const id=randomUUID();await c.query('INSERT INTO ci_reports.adaptive_turns(id,owner_id,goal_id,request_id,context_hash,context,prompt_version,available_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,owner,goalId,requestId,hash,snapshot,ADAPTIVE_VERSION,now()]);await c.query('COMMIT');return {id,duplicate:false};
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async list(owner){return rows(pool,'SELECT id,goal_id AS "goalId",status,result,model,created_at AS "createdAt" FROM ci_reports.adaptive_turns WHERE owner_id=$1 ORDER BY created_at DESC,id DESC LIMIT 20',[owner]);},
  async get(owner,id){if(!uuid(id))return null;return (await rows(pool,'SELECT id,goal_id AS "goalId",status,result,model,created_at AS "createdAt" FROM ci_reports.adaptive_turns WHERE id=$1 AND owner_id=$2',[id,owner]))[0]||null;},
  async claim(){const t=now();await pool.query("UPDATE ci_reports.adaptive_turns SET status='needs-attention',lease_id=NULL,lease_until=NULL WHERE status='generating' AND lease_until<$1 AND attempts>=2",[t]);return (await rows(pool,`WITH candidate AS (SELECT id FROM ci_reports.adaptive_turns WHERE attempts<2 AND ((status='queued' AND available_at<=$1) OR (status='generating' AND lease_until<$1)) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1) UPDATE ci_reports.adaptive_turns a SET status='generating',attempts=attempts+1,lease_id=$2,lease_until=$1+90000 FROM candidate c WHERE a.id=c.id RETURNING a.*`,[t,randomUUID()]))[0]||null;},
  async complete(job,output){const result=validateGuidance(output.result);return (await pool.query("UPDATE ci_reports.adaptive_turns SET status='ready',result=$1,model=$2,lease_id=NULL,lease_until=NULL,error_code=NULL WHERE id=$3 AND lease_id=$4 AND status='generating' AND lease_until>=$5",[result,output.model,job.id,job.lease_id,now()])).rowCount===1;},
  async fail(job,code){const safe=['gemini-unavailable','invalid-guidance','guidance-incomplete'].includes(code)?code:'gemini-unavailable';await pool.query("UPDATE ci_reports.adaptive_turns SET status='needs-attention',error_code=$1,lease_id=NULL,lease_until=NULL WHERE id=$2 AND lease_id=$3 AND status='generating'",[safe,job.id,job.lease_id]);}
 };
}
