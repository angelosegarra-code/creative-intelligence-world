// Isolated UI demonstration. Never reads production identity, payment or report tables.
// No provider calls and no external email. Memory is bounded and expires after 2 hours.
import {randomUUID} from 'node:crypto';
import {createReportHandler} from './http.mjs';
import {validateAnswers,ReportError} from './model.mjs';
import {generateCuratedReport} from './curated.mjs';
export const fictionalAnswers={name:'Alex · fictional participant',cubeSize:'A medium cube, about the size of a small table.',cubeColor:'Blue with warm yellow reflections.',cubeMaterial:'Translucent glass.',cubePosition:'On the ground, a few steps ahead of me.',ladderMaterial:'Wood.',ladderPosition:'Beside the cube, leaning gently toward it.',horse:'A brown horse standing calmly nearby.',weather:'Clear skies, with a few clouds on the horizon.',flowers:'Small wildflowers around the cube.',goal:'Make room for painting again, one small step at a time.'};
export function createReportPreview({origin,secure=false}={}){
 const sessions=new Map();
 return async(req,res)=>{
  const path=new URL(req.url,origin).pathname;if(!path.startsWith('/profile-reports/')&&!path.startsWith('/api/profile-reports'))return false;
  const now=Date.now();for(const [id,s] of sessions)if(s.expires<now)sessions.delete(id);
  let sid=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ci_report_preview='))?.slice(18),session=sessions.get(sid);
  if(!session){if(sessions.size>=100){res.writeHead(503,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end('Preview busy. Please try later.');return true;}sid=randomUUID();session={expires:now+7200000,reports:new Map(),keys:new Map()};sessions.set(sid,session);res.setHeader('Set-Cookie','ci_report_preview='+sid+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=7200'+(secure?'; Secure':''));}
  const store={
   entitled:async()=>true,
   list:async()=>[...session.reports.values()].map(({id,status,mailStatus,createdAt})=>({id,status,mailStatus,createdAt})),
   get:async(_,id)=>session.reports.get(id)||null,
   submit:async(_,key,input)=>{
    const answers=validateAnswers(input),fingerprint=JSON.stringify(answers);
    if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key))throw new ReportError('invalid-request-id');
    const output=await generateCuratedReport(answers);
    const prior=session.keys.get(key);
    if(prior){if(prior.fingerprint!==fingerprint)throw new ReportError('submission-key-already-used',409);return {id:prior.id,duplicate:true};}
    if(session.reports.size>=2)throw new ReportError('daily-report-limit',429);
    const id=randomUUID();
    session.keys.set(key,{id,fingerprint});
    session.reports.set(id,{id,status:'ready',mailStatus:'not-sent',createdAt:new Date().toISOString(),result:output.result,model:output.model});
    return {id,duplicate:false};
   }
  };
  if(req.method==='GET'&&path==='/api/profile-reports/config'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});res.end(JSON.stringify({ready:true,preview:true,method:'curated',adaptiveAvailable:true,entitled:true,receiptEnabled:false,fictionalAnswers}));return true;}
  return createReportHandler({store,actor:async()=>({id:sid,verified:true}),origin,ready:true,preview:true})(req,res);
 };
}
