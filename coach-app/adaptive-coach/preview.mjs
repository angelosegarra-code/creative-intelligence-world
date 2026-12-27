import {randomUUID} from 'node:crypto';
import {createAdaptiveHandler} from './http.mjs';
import {createAdaptiveService} from './service.mjs';
import {AdaptiveError,coachingContext} from './model.mjs';
import {scenarios} from './fixtures.mjs';
import {recordedGuidance} from './recordings.mjs';
// Fictional cases only; no user free text is sent to Gemini. A hard process-wide
// budget and one worker bound this temporary provider review to twelve calls.
export function createAdaptivePreview({origin,secure=false,apiKey,model,generateService=createAdaptiveService}={}){
 const sessions=new Map(),jobs=[];let calls=0;
 const store={
  entitled:async()=>true,goals:async()=>Object.entries(scenarios).map(([id,s])=>({id,title:s.label})),
  async submit(owner,key,goalId,question){
   const session=sessions.get(owner);if(!session||!scenarios[goalId]||question!==''||typeof key!=='string'||!/^[a-f0-9-]{36}$/.test(key))throw new AdaptiveError('check-request');
   const prior=session.keys.get(key);if(prior){if(prior.goalId!==goalId)throw new AdaptiveError('request-already-used',409);return {id:prior.id,duplicate:true};}
   if(session.turns.size>=3||calls>=12)throw new AdaptiveError('daily-limit',429);
   if([...session.turns.values()].some(t=>['queued','generating'].includes(t.status)))throw new AdaptiveError('guidance-pending',409);
   calls++;const id=randomUUID();const context=coachingContext({...structuredClone(scenarios[goalId].data),previousGuidance:[...session.turns.values()].filter(t=>t.status==='ready').map(t=>t.result)});
   const job={id,owner_id:owner,goalId,context,status:'queued',createdAt:new Date().toISOString(),result:null,model:null};
   session.keys.set(key,{id,goalId});session.turns.set(id,job);jobs.push(job);return {id,duplicate:false};
  },
  list:async owner=>[...(sessions.get(owner)?.turns.values()||[])].map(({context,owner_id,...publicTurn})=>publicTurn).reverse(),
  get:async(owner,id)=>{const t=sessions.get(owner)?.turns.get(id);if(!t)return null;const {context,owner_id,...result}=t;return result;},
  claim:async()=>{while(jobs.length){const job=jobs.shift();if(sessions.has(job.owner_id)){job.status='generating';return job;}}return null;},
  complete:async(job,output)=>{if(!sessions.has(job.owner_id))return false;Object.assign(job,{status:'ready',result:output.result,model:output.model});return true;},
  fail:async job=>{job.status='needs-attention';}
 };
 const service=apiKey&&model?generateService({apiKey,model,store}):null;
 const handle=createAdaptiveHandler({origin,store,ready:!!service,preview:true,model:service?.model,recordedExamples:service?[]:recordedGuidance,scenarios:Object.fromEntries(Object.entries(scenarios).map(([id,s])=>[id,{description:s.description}])),actor:async req=>({id:req.adaptivePreviewId,verified:true})});
 return {start:()=>service?.start(),stop:()=>service?.stop(),async handle(req,res){
  const path=new URL(req.url,origin).pathname;if(!path.startsWith('/adaptive-coach/')&&!path.startsWith('/api/adaptive-coach'))return false;
  const now=Date.now();for(const [id,s] of sessions)if(s.expires<now)sessions.delete(id);
  let id=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ci_adaptive_preview='))?.slice(20);
  if(!sessions.has(id)){if(sessions.size>=100){res.writeHead(503,{'Cache-Control':'no-store'});res.end('Preview busy');return true;}id=randomUUID();sessions.set(id,{expires:now+7200000,keys:new Map(),turns:new Map()});res.setHeader('Set-Cookie','ci_adaptive_preview='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200'+(secure?'; Secure':''));}
  req.adaptivePreviewId=id;return handle(req,res);
 }};
}
