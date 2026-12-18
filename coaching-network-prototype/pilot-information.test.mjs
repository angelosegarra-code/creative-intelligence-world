import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from './db.mjs';
import {createApp} from './server.mjs';

test('pilot onboarding states real storage, manual privacy requests and access limits; demo wording stays isolated',async()=>{
 for(const demo of [false,true]){
  const db=await openDatabase();await db.migrate();const server=await createApp({db,demo,seedData:false,basePath:'/network'});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try{
   const origin='http://127.0.0.1:'+server.address().port;
   const response=await fetch(origin+'/privacy');assert.equal(response.status,200);const html=await response.text();
   const privacy=html.match(/<section id="privacy-view"[^>]*>([\s\S]*?)<\/section>/)[1],onboarding=html.match(/<section id="onboarding-view"[^>]*>([\s\S]*?)<\/section>/)[1];
   if(!demo){assert.match(privacy,/not cleared when the application restarts/);assert.match(privacy,/handled manually/);assert.match(privacy,/Render in Oregon/);assert.match(privacy,/does not delete account or audit records/);assert.doesNotMatch(privacy,/fictional email addresses ending in/);assert.match(onboarding,/five to ten coaches/);assert.match(onboarding,/General public registration remains closed/);assert.match(onboarding,/does not automatically grant Coach Studio access/);assert.match(onboarding,/href="\/network\/privacy"/);assert.match(onboarding,/href="\/network\/account"/);assert.doesNotMatch(html,/reviewer@network\.example/);}
   else {assert.match(privacy,/fictional email addresses ending in/);assert.match(privacy,/resets on deployment/);assert.doesNotMatch(privacy,/Private pilot privacy information/);}
   assert.match(response.headers.get('content-security-policy'),/default-src 'self'/);assert.match(response.headers.get('x-robots-tag'),/noindex/);
  }finally{await new Promise(r=>server.close(r));await db.close();}
 }
});
