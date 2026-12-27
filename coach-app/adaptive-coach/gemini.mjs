import {AdaptiveError,responseSchema,validateGuidance,adaptiveInstruction} from './model.mjs';
// Current Gemini Interactions REST contract: stateless requests, explicit schema,
// low thinking. Only final model-output text is read; no thought steps are saved.
export function createAdaptiveGemini({apiKey,model,fetchImpl=fetch,timeoutMs=60000}={}){
 if(!apiKey||!model||!/^gemini-[a-zA-Z0-9._-]+$/.test(model))throw new AdaptiveError('gemini-not-configured',503);
 return async context=>{
  let response,body;
  try{
   response=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/interactions',{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey,'Api-Revision':'2026-05-20'},body:JSON.stringify({model,input:JSON.stringify(context),system_instruction:adaptiveInstruction,store:false,background:false,generation_config:{thinking_level:'low',max_output_tokens:3000},response_format:{type:'text',mime_type:'application/json',schema:responseSchema}}),signal:AbortSignal.timeout(Math.max(100,Math.min(timeoutMs,60000))),redirect:'error'});
   if(!response.ok){const error=new AdaptiveError('gemini-unavailable',503);error.httpStatus=response.status;throw error;}
   // Bound the response before parsing; never return upstream errors or thoughts.
   const raw=await response.text();if(raw.length>100000)throw new AdaptiveError('invalid-guidance',502);body=JSON.parse(raw);
  }catch(e){if(e instanceof AdaptiveError)throw e;const error=new AdaptiveError('gemini-unavailable',503);error.transport=['TimeoutError','AbortError'].includes(e?.name)?'timeout':'transport';throw error;}
  if(body.status!=='completed')throw new AdaptiveError('guidance-incomplete',502);
  try{
   const final=(body.steps||[]).filter(s=>s.type==='model_output').flatMap(s=>s.content||[]).filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join('');
   return {model,result:validateGuidance(JSON.parse(final))};
  }catch{throw new AdaptiveError('invalid-guidance',502);}
 };
}
