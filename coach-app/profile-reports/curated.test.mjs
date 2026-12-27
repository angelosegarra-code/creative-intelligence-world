import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {generateCuratedReport,CURATED_MODEL} from './curated.mjs';
import {questions,validateResult} from './model.mjs';
import {createReportPreview,fictionalAnswers} from './preview.mjs';
import {createOwnedReportService} from './service.mjs';

test('curated guidance reflects the supplied landscape and goal without assigning a type',async()=>{
 const first=await generateCuratedReport(fictionalAnswers);
 assert.equal(first.model,CURATED_MODEL);assert.deepEqual(validateResult(first.result),first.result);
 const combined=Object.values(first.result).join('\n');
 for(const [key] of questions.filter(([key])=>key!=='name'))assert.ok(combined.includes(fictionalAnswers[key]),key);
 const changed=await generateCuratedReport({...fictionalAnswers,goal:'Prepare for a fictional team discussion.',cubeColor:'Green and silver.'});
 assert.notEqual(changed.result.summary,first.result.summary);assert.match(changed.result.creativePattern,/Green and silver/);
 assert.match(first.result.nextSteps,/RETURN AND REVIEW/);assert.match(first.result.reflections,/repeat.*smaller.*different.*pause/);
 assert.doesNotMatch(combined,/you are (a |an )?(Dreamer|Observer|Alchemist|Visionary)|your score/i);
});

test('curated output accepts maximum permitted input and rejects missing or extra answers',async()=>{
 const maximum=Object.fromEntries(questions.map(([key,,max])=>[key,'x'.repeat(max)]));
 validateResult((await generateCuratedReport(maximum)).result);
 await assert.rejects(generateCuratedReport({...fictionalAnswers,goal:''}),{code:'check-goal'});
 await assert.rejects(generateCuratedReport({...fictionalAnswers,recipient:'stranger@example.test'}),{code:'unexpected-answer-field'});
});

test('owned service defaults to curated generation without an API key; Gemini requires explicit selection',()=>{
 const service=createOwnedReportService({pool:{},origin:'https://ci.example'});assert.equal(service.method,'curated');
 assert.throws(()=>createOwnedReportService({pool:{},origin:'https://ci.example',method:'gemini'}),{code:'provider-not-configured'});
 assert.throws(()=>createOwnedReportService({pool:{},origin:'https://ci.example',method:'unknown'}),/Unknown report method/);
});

test('preview returns a response-based report, isolates visitors and handles duplicate submissions',async()=>{
 let handler;const server=http.createServer((req,res)=>handler(req,res));server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;handler=createReportPreview({origin});
 try{
  const config=await fetch(origin+'/api/profile-reports/config'),cookie=config.headers.get('set-cookie').split(';')[0];assert.equal((await config.json()).method,'curated');
  const key=randomUUID(),body={requestId:key,answers:fictionalAnswers,consent:true};
  const post=(b=body)=>fetch(origin+'/api/profile-reports',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(b)});
  const pair=await Promise.all([post(),post()]);const results=await Promise.all(pair.map(r=>r.json()));assert.equal(results[0].id,results[1].id);
  const path='/api/profile-reports/'+results[0].id;
  const report=(await (await fetch(origin+path,{headers:{Cookie:cookie}})).json()).report;
  assert.equal(report.status,'ready');assert.equal(report.model,CURATED_MODEL);assert.match(report.result.summary,/Make room for painting/);assert.equal(report.mailStatus,'not-sent');
  assert.equal((await fetch(origin+path)).status,404);
  assert.equal((await post({...body,answers:{...fictionalAnswers,goal:'Changed direction.'}})).status,409);
  const second=await post({...body,requestId:randomUUID(),answers:{...fictionalAnswers,goal:'A different fictional goal.'}});assert.equal(second.status,202);
  const another=(await (await fetch(origin+'/api/profile-reports/'+(await second.json()).id,{headers:{Cookie:cookie}})).json()).report;assert.match(another.result.summary,/different fictional goal/);
  assert.equal((await post({...body,requestId:randomUUID()})).status,429);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
