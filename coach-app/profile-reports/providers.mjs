import {ReportError,systemPrompt,resultSchema,validateResult} from './model.mjs';

// Explicit server configuration; no key, answer, report or upstream body is logged.
export function createGeminiGenerator({apiKey,model,fetchImpl=fetch}={}){
 if(!apiKey||!model||!/^[A-Za-z0-9._-]+$/.test(model))throw new ReportError('provider-not-configured',503);
 return async answers=>{
  let response,body;
  try{
   response=await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},
    body:JSON.stringify({systemInstruction:{parts:[{text:systemPrompt}]},contents:[{role:'user',parts:[{text:JSON.stringify({reflection:answers})}]}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:resultSchema,maxOutputTokens:5000,...(/^gemini-4-/.test(model)?{thinkingConfig:{thinkingLevel:'low'}}:{})}}),signal:AbortSignal.timeout(90000),redirect:'error'
   });
   if(!response.ok)throw Error('provider');
   body=await response.json();
  }catch{throw new ReportError('provider-unavailable',503);}
  const candidate=body?.candidates?.[0];
  if(candidate?.finishReason!=='STOP')throw new ReportError('invalid-model-output',502);
  try{return {result:validateResult(JSON.parse(candidate.content.parts.filter(p=>typeof p.text==='string'&&!p.thought).map(p=>p.text).join(''))),model};}
  catch{throw new ReportError('invalid-model-output',502);}
 };
}

// Verifies an existing checkout; it never creates a price, payment or subscription.
export function createStripeReceiptVerifier({secretKey,allowedPaymentLinks=[],live=true,fetchImpl=fetch}={}){
 if(!secretKey||!allowedPaymentLinks.length||allowedPaymentLinks.some(x=>!/^plink_[A-Za-z0-9]+$/.test(x)))throw new ReportError('provider-not-configured',503);
 return async(sessionId,verifiedEmail)=>{
  if(typeof sessionId!=='string'||!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId))throw new ReportError('invalid-receipt');
  let response,session;
  try{response=await fetchImpl('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(sessionId),{headers:{Authorization:'Bearer '+secretKey},signal:AbortSignal.timeout(15000),redirect:'error'});if(!response.ok)throw Error();session=await response.json();}catch{throw new ReportError('receipt-verification-unavailable',503);}
  const email=String(session.customer_details?.email||session.customer_email||'').trim().toLowerCase();
  if(session.id!==sessionId||session.status!=='complete'||session.payment_status!=='paid'||session.mode!=='payment'||session.livemode!==live||!allowedPaymentLinks.includes(session.payment_link)||email!==verifiedEmail.trim().toLowerCase())throw new ReportError('receipt-not-eligible',403);
  return {source:'stripe',receiptId:sessionId,paymentLink:session.payment_link};
 };
}

// The existing account mailer intentionally accepts only account actions. Do not
// widen that endpoint to arbitrary recipient/content delivery. A separately
// approved notification adapter must accept a stable idempotency key.
export function createNotificationWorker({store,generate,notify,origin}){
 if(!origin||!/^https?:$/.test(new URL(origin).protocol))throw Error('Explicit origin required');
 let busy=false;
 return {
  async tick(){
   if(busy)return {busy:true};busy=true;
   try{
    let generated=false,delivered=false;
    if(generate){const job=await store.claim('generation');if(job){try{const output=await generate(job.answers);generated=await store.complete(job,output.result,output.model);}catch(e){await store.fail(job,'generation',e.code);}}}
    if(notify){const job=await store.claim('mail');if(job){try{const user=await store.recipient(job.owner_id);if(!user)throw Error();
      // Report data is never placed in the email or in a query string. Sign-in is required.
      const result=await notify({to:user.email,reportUrl:new URL('/profile-reports/#report='+job.id,origin).href,idempotencyKey:'ci-report-'+job.id});
      if(result?.sent!==true)throw Error();delivered=await store.sent(job);
     }catch{await store.fail(job,'mail','mail-unconfirmed');}}}
    return {generated,delivered};
   }finally{busy=false;}
  }
 };
}
