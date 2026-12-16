import test from 'node:test';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const sharp=createRequire(new URL('../coaching-network-prototype/package.json',import.meta.url))('sharp');
import {createPostgresPool} from './postgres-store.mjs';
import {createPostgresAdapter} from './postgres-adapter.mjs';
import {createEcosystemServer} from './ecosystem-server.mjs';
import {migrateEcosystem} from './ops/migrate-ecosystem.mjs';
const url=process.env.CI_ECOSYSTEM_TEST_DATABASE_URL;
const password='Fictional-simulation-password-2026!';

test('shared ecosystem: 3 individuals, 5 categories, 10 coaching clients, institutional admin, 2 advisors, 6 participants and restart persistence',{skip:!url,timeout:60000},async t=>{
 const parsed=new URL(url);assert.equal(parsed.hostname,'127.0.0.1');assert.match(parsed.pathname,/ci_network_test/);
 let pool=createPostgresPool({connectionString:url}),adapter=createPostgresAdapter(pool),server;
 await migrateEcosystem(pool,{testOnly:true});
 const origin='http://127.0.0.1:55881';
 async function start(){server=await createEcosystemServer({adapter,origin,publicAccess:true});await new Promise(resolve=>server.listen(55881,'127.0.0.1',resolve))}
 await start();t.after(async()=>{if(server?.listening)await new Promise(r=>server.close(r));});
 function session(){let cookie='',csrf='';return {async call(path,body,method=body?'POST':'GET',extra={}){const r=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,...(body?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...extra},...(body?{body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const type=r.headers.get('content-type')||'';const data=type.includes('application/json')?await r.json():type.startsWith('image/')?Buffer.from(await r.arrayBuffer()):await r.text();if(path==='/network/api/me'&&r.status===200)csrf=data.csrf;return {status:r.status,data,headers:r.headers}},async login(email,network=false){const path=network?'/network/api/auth/login':'/api/login';assert.equal((await this.call(path,{email,password})).status,200);if(network)await this.call('/network/api/me')},get cookie(){return cookie}}}
 const nonce=Date.now().toString(36);
 const check=async(s,path,body,status=200,method)=>{const r=await s.call(path,body,method);assert.equal(r.status,status,`${path}: ${JSON.stringify(r.data)}`);return r.data};
 async function account(prefix,role='client'){const s=session(),email=prefix+'-'+nonce+'@example.test';await check(s,'/api/register',{email,password,role},201);await s.login(email);return {s,email,...await check(s,'/api/me')}}
 async function journey(a,label){await check(a.s,'/api/journey/profile',{primary:'observer',secondary:'dreamer',summary:'Fictional profile summary'},201);const {id}=await check(a.s,'/api/journey/goals',{title:label,motivation:'A fictional learning goal',uncertainty:'Which step to try'},201);const path='/api/journey/goals/'+id;await check(a.s,path+'/explorations',{perspective:'dreamer',note:'Try another perspective'},201);const challenge=await check(a.s,path+'/challenges',{text:'Try a ten-minute learning experiment'},201);const experiment=await check(a.s,path+'/experiments',{challengeId:challenge.id,possibility:'A new perspective',action:'Try a small action',notice:'What changes'},201);const reflection=await check(a.s,path+'/reflections',{experimentId:experiment.id,text:'Fictional private reflection'},201);await check(a.s,path+'/learning',{reflectionId:reflection.id,changed:'A new understanding',nextMove:'Repeat and reflect'},201);assert.equal((await check(a.s,path)).learning.length,1);return id}
 const individuals=[];for(let i=0;i<3;i++){const a=await account('individual-'+i);a.goal=await journey(a,'Independent goal '+i);individuals.push(a)}
 await check(individuals[1].s,'/api/journey/goals/'+individuals[0].goal,undefined,403);
 const admin=await account('institution-admin','coach');
 // A separate, explicitly assigned reviewer in isolated storage; never an automatically seeded role.
 await pool.query('INSERT INTO coaching_network.memberships(owner_id,reviewer,studio_eligible) VALUES($1,true,true)',[admin.id]);await check(admin.s,'/network/api/me');
 const categories=['Physical development','Personal development','Spiritual development','Creative development','Professional development'];
 const coaches=[];let photoId;
 for(const [i,specialty] of categories.entries()){
  const s=session(),email='coach-'+i+'-'+nonce+'@example.test';const registered=await check(s,'/network/api/auth/register',{email,password,consent:true},201);await s.login(email,true);const me=await check(s,'/network/api/me');assert.equal(me.id,registered.id);
  assert.equal((await check(s,'/api/me')).id,registered.id,'Shared cookie signs into Studio identity');
  await check(s,'/api/clients',undefined,403); // No paid/eligible entitlement assumed from directory signup.
  await pool.query('UPDATE coaching_network.memberships SET studio_eligible=true WHERE owner_id=$1',[registered.id]);
  const profile={name:'Fictional '+specialty,slug:'fictional-'+i+'-'+nonce,specialty,headline:'A fictional practice',bio:'Simulation only',location:'Jakarta',languages:'English, Indonesian',approach:'Reflective',credentials:'Fictional qualification',services:'Fictional coaching',philosophy:'Participant agency',contact:'https://example.com/inquiry',website:'https://example.com'};
  if(i===0){const png=await sharp({create:{width:12,height:12,channels:3,background:'blue'}}).png().toBuffer();const upload=await check(s,'/network/api/me/photo',{type:'image/png',base64:png.toString('base64')},201);photoId=upload.id;profile.photoId=photoId;await check(session(),'/network/photos/'+photoId,undefined,404)}
  await check(s,'/network/api/me/profile',{profile,revision:0},200,'PUT');await check(s,'/network/api/me/submit',{revision:1});await check(s,'/network/api/admin/profiles',undefined,403);await check(admin.s,'/network/api/admin/review',{owner:registered.id,revision:1,action:'approve',note:'Fictional simulation only'});
  const page=await check(session(),'/network/coaches/'+profile.slug);assert.match(page,/Fictional/);assert.match(page,/\/network\/network.css/);
  const dir=await check(session(),'/network/api/directory?specialty='+encodeURIComponent(specialty));assert.equal(dir.profiles.length,1);
  coaches.push({s,email,id:registered.id,profile});
 }
 assert.equal((await check(session(),'/network/photos/'+photoId)).length>0,true);
 const clients=[];
 for(const [i,coach] of coaches.entries())for(let k=0;k<2;k++){
  const a=await account('client-'+i+'-'+k);const invite=await check(coach.s,'/api/invitations',{email:a.email},201);await check(a.s,'/api/invitations/accept',{token:invite.invitationToken});a.goal=await journey(a,'Coach-supported goal '+i+'-'+k);const path='/api/journey/goals/'+a.goal;await check(coach.s,path,undefined,403);await check(a.s,'/api/journey/shares',{coachId:coach.id,goalId:a.goal,scope:'goal',shared:true});await check(coach.s,path);await check(coach.s,path+'/challenges',{text:'Fictional coach-assigned next step'},201);await check(coaches[(i+1)%5].s,path,undefined,403);clients.push(a);
 }
 const org=await check(admin.s,'/api/organizations',{name:'Fictional Integration Institution'},201);const advisors=[];
 for(let i=0;i<2;i++){const a=await account('advisor-'+i,'coach');const invite=await check(admin.s,'/api/organizations/'+org.id+'/invitations',{email:a.email},201);await check(a.s,'/api/organizations/invitations/accept',{token:invite.invitationToken});advisors.push(a)}
 const participants=[];
 for(let i=0;i<6;i++){
  const a=await account('participant-'+i);const advisor=advisors[i%2];const invite=await check(advisor.s,'/api/organizations/'+org.id+'/participants/invitations',{email:a.email},201);await check(a.s,'/api/organization-participants/invitations/accept',{token:invite.invitationToken});await check(a.s,'/api/organization-participants/invitations/accept',{token:invite.invitationToken},403);a.goal=await journey(a,'Institutional personal goal '+i);
  const path='/api/organization-learning/'+org.id;const note=await check(a.s,path+'/notes',{perspective:'observer',goal:'Fictional institution goal '+i,nextAction:'Try a learning step'},201);await check(a.s,path+'/notes/'+note.id+'/reflection',{reflection:'Private participant reflection '+i});await check(a.s,path+'/notes/'+note.id+'/share',{});await check(advisor.s,path+'/notes/'+note.id+'/feedback',{question:'What did your experiment reveal?'},201);await check(advisors[(i+1)%2].s,path+'/notes/'+note.id+'/feedback',{question:'Unauthorized'},404);assert.equal((await check(a.s,path+'/notes/'+note.id+'/feedback')).feedback.length,1);participants.push(a);
 }
 const overview=await check(admin.s,'/api/organizations/'+org.id+'/overview');assert.equal(overview.summary.professionalAccounts,2);assert.equal(overview.summary.activeParticipantEnrollments,6);assert.equal(JSON.stringify(overview).includes('@'),false);
 const shared=await check(advisors[0].s,'/api/organization-learning/'+org.id+'/shared');assert.equal(shared.notes.length,3);assert.equal(JSON.stringify(shared).includes('Private participant reflection'),false);assert.equal((await check(admin.s,'/api/organization-learning/'+org.id+'/shared')).notes.length,0);
 await check(advisors[0].s,'/api/organizations/'+org.id+'/overview',undefined,403);
 // Check the existing 3-advisor/15-participant pilot limits without creating extra live users.
 const fixture=async(role)=>{const id=randomBytes(24).toString('hex');await pool.query('INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,$3,$4,$5)',[id,id+'@fixture.example',role,'fixture','fixture']);return id};
 const third=await fixture('coach');await pool.query("INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'professional')",[org.id,third]);
 const extraAdvisor=await account('extra-advisor','coach');const extraInvite=await check(admin.s,'/api/organizations/'+org.id+'/invitations',{email:extraAdvisor.email},201);await check(extraAdvisor.s,'/api/organizations/invitations/accept',{token:extraInvite.invitationToken},409);
 for(let i=0;i<9;i++){const id=await fixture('client');await pool.query('INSERT INTO organization_participants(organization_id,participant_id,professional_id) VALUES($1,$2,$3)',[org.id,id,advisors[0].id])}
 const extraParticipant=await account('extra-participant');const extraEnrollment=await check(advisors[0].s,'/api/organizations/'+org.id+'/participants/invitations',{email:extraParticipant.email},201);await check(extraParticipant.s,'/api/organization-participants/invitations/accept',{token:extraEnrollment.invitationToken},409);
 const html=await check(session(),'/network/account');assert.match(html,/data-network-base="\/network"/);assert.match(html,/\/network\/network.js/);assert.match(html,/id="demo-list"/);assert.equal(html.includes('reviewer@network.example'),false);assert.equal(html.includes('Explore-possibilities-2026!'),false);const config=await check(session(),'/network/api/config');assert.equal(config.demo,false);assert.equal(config.sharedStudioLoginActive,true);assert.deepEqual(config.demoAccounts,[]);
 await check(session(),'/demo-invites',undefined,404);const forged=await session().call('/api/login',{email:admin.email,password},'POST',{Origin:'https://attacker.example'});assert.equal(forged.status,403);
 await new Promise(r=>server.close(r));server=null;pool=createPostgresPool({connectionString:url});adapter=createPostgresAdapter(pool);await start();
 assert.equal((await check(session(),'/network/api/directory')).profiles.length,5);await check(individuals[0].s,'/api/journey/goals/'+individuals[0].goal);const returning=session();await returning.login(coaches[0].email);assert.equal((await check(returning,'/api/me')).id,coaches[0].id);await check(returning,'/network/api/me');await check(returning,'/network/api/me/profile');
 // The private deployment gate covers the mounted network as well as Studio.
 await new Promise(r=>server.close(r));server=null;
 const priorRender=process.env.RENDER,priorUser=process.env.STAGING_ACCESS_USER,priorPassword=process.env.STAGING_ACCESS_PASSWORD;
 try{process.env.RENDER='true';process.env.STAGING_ACCESS_USER='isolated-review';process.env.STAGING_ACCESS_PASSWORD='Private-isolated-staging-only-2026!';pool=createPostgresPool({connectionString:url});adapter=createPostgresAdapter(pool);server=await createEcosystemServer({adapter,origin,publicAccess:false});await new Promise(resolve=>server.listen(55881,'127.0.0.1',resolve));
  assert.equal((await session().call('/network/account')).status,401);
  assert.equal((await session().call('/network/api/auth/register',{email:'must-not-register@example.test',password,consent:true})).status,401);
  const allowed=await session().call('/network/account',undefined,'GET',{Authorization:'Basic '+Buffer.from(process.env.STAGING_ACCESS_USER+':'+process.env.STAGING_ACCESS_PASSWORD).toString('base64')});assert.equal(allowed.status,200);
 }finally{for(const [key,value] of Object.entries({RENDER:priorRender,STAGING_ACCESS_USER:priorUser,STAGING_ACCESS_PASSWORD:priorPassword})){if(value===undefined)delete process.env[key];else process.env[key]=value}}
 console.log('SIMULATION: 3 individuals, 5 coaches, 10 coaching clients, 1 institutional administrator, 2 advisors, 6 participants; shared sign-in, photos, publication, privacy and application restart verified.');
});
