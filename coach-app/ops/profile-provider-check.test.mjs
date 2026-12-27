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
