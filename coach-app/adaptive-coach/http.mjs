import {readFile} from 'node:fs/promises';
import {AdaptiveError} from './model.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const send=(res,status,data,type='application/json; charset=utf-8')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(data):data);};
export async function adaptiveInput(req){if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new AdaptiveError('json-required',415);let size=0,parts=[];for await(const p of req){size+=p.length;if(size>5000)throw new AdaptiveError('request-too-large',413);parts.push(p);}try{return JSON.parse(Buffer.concat(parts).toString());}catch{throw new AdaptiveError('invalid-json');}}
export function createAdaptiveHandler({origin,actor,store,ready=false,preview=false,model=null,scenarios=null,recordedExamples=[]}={}){
 return async(req,res)=>{
  const path=new URL(req.url,origin).pathname;
  if(path==='/adaptive-coach'){if(req.method==='GET'){res.writeHead(303,{...headers,Location:'/adaptive-coach/'});res.end();}else send(res,405,{error:'method-not-allowed'});return true;}if(!path.startsWith('/adaptive-coach/')&&!path.startsWith('/api/adaptive-coach'))return false;
  try{
   const assets={'/adaptive-coach/':['index.html','text/html; charset=utf-8'],'/adaptive-coach/client.js':['client.js','text/javascript; charset=utf-8'],'/adaptive-coach/style.css':['style.css','text/css; charset=utf-8']};
   if(req.method==='GET'&&assets[path]){const [file,type]=assets[path];send(res,200,await readFile(new URL(file,import.meta.url),'utf8'),type);return true;}
   if(!['GET','POST'].includes(req.method))throw new AdaptiveError('method-not-allowed',405);
   if(req.method==='POST'&&req.headers.origin!==origin)throw new AdaptiveError('open-directly',403);
   const user=await actor(req);if(!user?.verified)throw new AdaptiveError('verified-sign-in-required',401);
   const entitled=await store.entitled(user.id);
   if(req.method==='GET'&&path==='/api/adaptive-coach/config'){send(res,200,{ready,preview,model,entitled,goals:entitled?await store.goals(user.id):[],scenarios,recorded:recordedExamples.length>0,recordedExamples});return true;}
   if(!entitled)throw new AdaptiveError('membership-required',403);
   if(req.method==='GET'&&path==='/api/adaptive-coach'){send(res,200,{turns:await store.list(user.id)});return true;}
   if(req.method==='POST'&&path==='/api/adaptive-coach'){
    if(!ready)throw new AdaptiveError('gemini-not-configured',503);const b=await adaptiveInput(req);
    if(!b||typeof b!=='object'||Array.isArray(b)||b.consent!==true)throw new AdaptiveError('ai-consent-required');
    if(Object.keys(b).some(k=>!['requestId','goalId','question','consent'].includes(k)))throw new AdaptiveError('unexpected-field');
    const result=await store.submit(user.id,b.requestId,b.goalId,b.question||'');send(res,result.duplicate?200:202,result);return true;
   }
   const match=/^\/api\/adaptive-coach\/([a-f0-9-]{36})$/.exec(path);
   if(match&&req.method==='GET'){const turn=await store.get(user.id,match[1]);if(!turn)throw new AdaptiveError('guidance-unavailable',404);send(res,200,{turn});return true;}
   throw new AdaptiveError('not-found',404);
  }catch(e){send(res,e instanceof AdaptiveError?e.status:503,{error:e instanceof AdaptiveError?e.code:'temporarily-unavailable'});return true;}
 };
}
