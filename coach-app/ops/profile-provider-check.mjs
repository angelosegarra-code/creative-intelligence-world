// Explicit operator-only build check. Fixed fictional input; no database, mail or Stripe access.
import {fileURLToPath} from 'node:url';
import {createGeminiGenerator} from '../profile-reports/providers.mjs';
import {fictionalAnswers} from '../profile-reports/preview.mjs';
export async function checkProfileProvider({mode,apiKey,model,fetchImpl=fetch}={}){
 if(mode!=='fictional')throw Error('Explicit fictional provider check required');
 if(!apiKey||!model||!/^[A-Za-z0-9._-]+$/.test(model))return {ok:false,code:'provider-not-configured'};
 let response;
 try{response=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/'+model,{headers:{'x-goog-api-key':apiKey},signal:AbortSignal.timeout(15000),redirect:'error'});}catch{return {ok:false,code:'model-check-unavailable'};}
 if(!response.ok)return {ok:false,code:'model-access-denied',httpStatus:response.status};
 const description=await response.json();if(!description.supportedGenerationMethods?.includes('generateContent'))return {ok:false,code:'generation-not-supported'};
 try{
  const output=await createGeminiGenerator({apiKey,model,fetchImpl})(structuredClone(fictionalAnswers));
  return {ok:true,fictional:true,model:output.model,result:output.result};
 }catch(e){return {ok:false,code:e.code||'generation-unavailable'};}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const result=await checkProfileProvider({mode:process.env.CI_PROFILE_PROVIDER_CHECK,apiKey:process.env.GEMINI_API_KEY,model:process.env.CI_REPORT_MODEL});
 // Only fixed fictional output and bounded diagnostic codes; never upstream errors or secrets.
 console.log('CI_FICTIONAL_PROVIDER_CHECK '+JSON.stringify(result));
 if(!result.ok)process.exitCode=1;
}
