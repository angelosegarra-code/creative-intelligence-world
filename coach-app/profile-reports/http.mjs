import {readFile} from 'node:fs/promises';
import {ReportError} from './model.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const send=(res,status,body,type='application/json; charset=utf-8')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(body):body);};
async function input(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new ReportError('json-required',415);
 if(Number(req.headers['content-length'])>16000)throw new ReportError('submission-too-large',413);
 let size=0,parts=[];for await(const part of req){size+=part.length;if(size>16000)throw new ReportError('submission-too-large',413);parts.push(part);}
 try{return JSON.parse(Buffer.concat(parts).toString());}catch{throw new ReportError('invalid-json');}
}
export function createReportHandler({store,actor,origin,verifyReceipt=null,ready=false,preview=false,method='curated',adaptiveAvailable=false}={}){
 if(!store||!actor||!origin)throw Error('Explicit report store, identity resolver and origin required');
 return async(req,res)=>{
  const path=new URL(req.url,origin).pathname;
  if(path==='/profile-reports'){if(req.method==='GET'){res.writeHead(303,{...headers,Location:'/profile-reports/'});res.end();}else send(res,405,{error:'method-not-allowed'});return true;}
  if(!path.startsWith('/profile-reports/')&&!path.startsWith('/api/profile-reports'))return false;
  try{
   const assets={'/profile-reports/':['index.html','text/html; charset=utf-8'],'/profile-reports/client.js':['client.js','text/javascript; charset=utf-8'],'/profile-reports/style.css':['style.css','text/css; charset=utf-8']};
   if(req.method==='GET'&&assets[path]){const [file,type]=assets[path];send(res,200,await readFile(new URL('./'+file,import.meta.url),'utf8'),type);return true;}
   if(!['GET','POST'].includes(req.method)){send(res,405,{error:'method-not-allowed'});return true;}
   if(req.method==='POST'&&req.headers.origin!==origin)throw new ReportError('open-this-page-directly',403);
   const owner=await actor(req);
   if(!owner||owner.verified!==true)throw new ReportError('verified-sign-in-required',401);
   if(path==='/api/profile-reports/config'&&req.method==='GET'){if(store.claimPayments&&owner.email)await store.claimPayments(owner.id,owner.email);send(res,200,{ready,preview,method,adaptiveAvailable,entitled:await store.entitled(owner.id),receiptEnabled:!!verifyReceipt});return true;}
   if(path==='/api/profile-reports/claim'&&req.method==='POST'){
    if(!ready||!verifyReceipt)throw new ReportError('receipt-claim-not-enabled',503);
    const b=await input(req),receipt=await verifyReceipt(b.sessionId,owner.email);await store.recordPayment({receiptId:receipt.receiptId,email:owner.email,paymentLink:receipt.paymentLink});await store.claimPayments(owner.id,owner.email);send(res,200,{ok:true});return true;
   }
   if(path==='/api/profile-reports'&&req.method==='GET'){send(res,200,{reports:await store.list(owner.id)});return true;}
   if(path==='/api/profile-reports'&&req.method==='POST'){
    if(!ready)throw new ReportError('report-generation-not-enabled',503);
    const b=await input(req);if(!b||typeof b!=='object'||b.consent!==true)throw new ReportError('reflection-consent-required');
    const result=await store.submit(owner.id,b.requestId,b.answers);send(res,result.duplicate?200:202,result);return true;
   }
   const match=/^\/api\/profile-reports\/([a-f0-9-]{36})$/.exec(path);
   if(match&&req.method==='GET'){const report=await store.get(owner.id,match[1]);if(!report)throw new ReportError('report-unavailable',404);send(res,200,{report});return true;}
   throw new ReportError('not-found',404);
  }catch(e){send(res,e instanceof ReportError?e.status:503,{error:e instanceof ReportError?e.code:'temporarily-unavailable'});return true;}
 };
}
