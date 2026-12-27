// Isolated UI demonstration. Never reads production identity, payment or report tables.
// No provider calls and no external email. Memory is bounded and expires after 2 hours.
import {randomUUID} from 'node:crypto';
import {createReportHandler} from './http.mjs';
import {validateAnswers,ReportError} from './model.mjs';
export const fictionalAnswers={name:'Alex · fictional participant',cubeSize:'A medium cube, about the size of a small table.',cubeColor:'Blue with warm yellow reflections.',cubeMaterial:'Translucent glass.',cubePosition:'On the ground, a few steps ahead of me.',ladderMaterial:'Wood.',ladderPosition:'Beside the cube, leaning gently toward it.',horse:'A brown horse standing calmly nearby.',weather:'Clear skies, with a few clouds on the horizon.',flowers:'Small wildflowers around the cube.',goal:'Make room for painting again, one small step at a time.'};
export const fictionalReport={
 summary:'Fictional example report — this is a demonstration, not an AI-generated interpretation of your responses. A return to painting can begin with a little room to notice what interests you. You do not need to decide what kind of artist you are, produce something impressive, or recover an earlier version of yourself. Begin with what is present now. This example shows how your saved report will remain readable even if an email cannot be delivered.',
 creativePattern:'Creative Intelligence World offers four perspectives you can move between: Dreamer, Observer, Alchemist and Visionary. You might imagine what is possible, notice what is already here, try a small change, and choose a direction. The cube and other images are invitations to reflection; they cannot prove a personality type. In a real personalized report, the text would respond to your particular images and goal. You remain free to decide what feels relevant.',
 strengths:'For this fictional painting practice, curiosity is a useful starting point. Notice a color, a gesture or a mark you want to stay with. Attention can be a strength even before it becomes an image. Another resource is your ability to choose a small commitment rather than solve everything at once. These are possibilities to explore, not conclusions about you. Your own experience is the evidence that matters.',
 growth:'A useful experiment might be to separate beginning from evaluating. Put a brush, pencil or a few scraps of paper somewhere easy to reach. Spend a short period making marks without deciding whether the work is good. Then look again and notice one detail you appreciate. This is not a rule for everyone; change the practice if a different invitation makes it easier for you to begin.',
 reflections:'What draws your eye in the imagined landscape? Which detail would you like to change, and what becomes possible when you change it? When you think about painting again, what feels inviting and what feels demanding? What would a manageable beginning look like today? There are no correct answers. Keep the questions that help you notice something new and set the others aside.',
 nextSteps:'1. Prepare one small surface and one tool. Give yourself permission to start with very little.\n\n2. Spend ten minutes making marks, following a color or a shape that catches your attention. Stop when the time feels right.\n\n3. Return later and write one sentence about what you noticed. Choose whether to repeat, change or leave the experiment. Your next step belongs to you.'
};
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
   get:async(_,id)=>{const report=session.reports.get(id);if(report&&report.status==='queued'&&Date.now()-new Date(report.createdAt)>1500){report.status='ready';report.mailStatus='needs-attention';report.result=fictionalReport;}return report||null;},
   submit:async(_,key,answers)=>{validateAnswers(answers);if(!/^[a-f0-9-]{36}$/.test(key))throw new ReportError('invalid-request-id');if(session.keys.has(key))return {id:session.keys.get(key),duplicate:true};if(session.reports.size>=2)throw new ReportError('daily-report-limit',429);const id=randomUUID();session.keys.set(key,id);session.reports.set(id,{id,status:'queued',mailStatus:'waiting',createdAt:new Date().toISOString(),result:null,model:'fictional-example'});return {id,duplicate:false};}
  };
  if(req.method==='GET'&&path==='/api/profile-reports/config'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'});res.end(JSON.stringify({ready:true,preview:true,entitled:true,receiptEnabled:false,fictionalAnswers}));return true;}
  return createReportHandler({store,actor:async()=>({id:sid,verified:true}),origin,ready:true,preview:true})(req,res);
 };
}
