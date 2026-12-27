import test from 'node:test';
import assert from 'node:assert/strict';
import {checkProfileProvider} from './profile-provider-check.mjs';

test('provider check requires opt-in, uses only fictional input, and sanitizes upstream failures',async()=>{
 await assert.rejects(checkProfileProvider({}),/Explicit fictional/);
 assert.equal((await checkProfileProvider({mode:'fictional'})).code,'provider-not-configured');
 const denied=await checkProfileProvider({mode:'fictional',apiKey:'fictional-only',model:'fictional-model',fetchImpl:async()=>({ok:false,status:403})});
 assert.deepEqual(denied,{ok:false,code:'model-access-denied',httpStatus:403});
 const result=Object.fromEntries(['summary','creativePattern','strengths','growth','reflections','nextSteps'].map(k=>[k,'A fictional reflection for this provider check. Choose a small creative step that interests you.']));
 const requests=[];
 const checked=await checkProfileProvider({mode:'fictional',apiKey:'fictional-only',model:'fictional-model',fetchImpl:async(url,options)=>{
  requests.push({url,options});return requests.length===1?{ok:true,json:async()=>({supportedGenerationMethods:['generateContent']})}:{ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(result)}]}}]})};
 }});
 assert.equal(checked.ok,true);assert.equal(checked.fictional,true);assert.equal(requests.length,2);
 const input=JSON.parse(requests[1].options.body);assert.match(input.contents[0].parts[0].text,/fictional participant/);assert.doesNotMatch(JSON.stringify(checked),/fictional-only/);
});


test('generation diagnostics expose bounded status codes without upstream messages or credentials',async()=>{
 let calls=0;
 const checked=await checkProfileProvider({mode:'fictional',apiKey:'fictional-only',model:'fictional-model',fetchImpl:async()=>{
  if(++calls===1)return {ok:true,json:async()=>({supportedGenerationMethods:['generateContent']})};
  return {ok:false,status:429,clone:()=>({json:async()=>({error:{status:'RESOURCE_EXHAUSTED',message:'private information fictional-only',details:[{'@type':'type.googleapis.com/google.rpc.QuotaFailure',violations:[{quotaMetric:'free_tier_requests'}]}]}})})};
 }});
 assert.deepEqual(checked,{ok:false,code:'provider-unavailable',httpStatus:429,providerStatus:'RESOURCE_EXHAUSTED',quotaLimited:true,freeTier:true});
 assert.doesNotMatch(JSON.stringify(checked),/private|fictional-only/);
});


test('Gemini 4 reflective reports use low thinking while retaining bounded structured output',async()=>{
 let request;
 const result=Object.fromEntries(['summary','creativePattern','strengths','growth','reflections','nextSteps'].map(k=>[k,'Fictional reflection with sufficient content to validate this structured report.']));
 const checked=await checkProfileProvider({mode:'fictional',apiKey:'fictional-only',model:'gemini-4-hydrogen',fetchImpl:async(url,options)=>{
  if(!options.body)return {ok:true,json:async()=>({supportedGenerationMethods:['generateContent']})};
  request=JSON.parse(options.body);return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(result)}]}}]})};
 }});
 assert.equal(checked.ok,true);assert.deepEqual(request.generationConfig.thinkingConfig,{thinkingLevel:'low'});assert.equal(request.generationConfig.maxOutputTokens,5000);assert.equal(request.generationConfig.responseMimeType,'application/json');
});
