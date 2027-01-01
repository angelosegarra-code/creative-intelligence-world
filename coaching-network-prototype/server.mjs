import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {openDatabase} from './db.mjs';
import {identity,Failure,fail,sha} from './identity.mjs';
import {profiles} from './profiles.mjs';
import {seed,demoAccounts} from './seed.mjs';
import {profilePage} from './views.mjs';
import {pilotInformation} from './pilot-information.mjs';
import {publicInformation} from './public-information.mjs';
import {practiceTools} from './practice-tools.mjs';
import {createReportPreview} from '../coach-app/profile-reports/preview.mjs';
import {createAdaptivePreview} from '../coach-app/adaptive-coach/preview.mjs';
const root=new URL('./',import.meta.url);
export async function createApp({db,demo=true,mail=null,origin,secure=false,seedData=true,basePath='',sharedStudioLogin=false,accountSecurity=null,publicNetwork=false,individualAvailable=false,practiceToolsEnabled=false,practiceRemindersEnabled=false,practiceBilling=null}={}){
 if(publicNetwork&&(demo||!accountSecurity||!mail||!sharedStudioLogin))throw Error('Public registration requires verified production identity and recovery');
 if(seedData&&demo)await seed(db);
 const auth=identity(db,{demo,mail,accountSecurity,publicNetwork}),repo=profiles(db,{publicNetwork}),tools=practiceTools(db,{publicNetwork});
 // Fictional review route only; the production shared service uses authenticated PostgreSQL reports.
 const adaptivePreview=demo?createAdaptivePreview({origin:origin||(secure?'https://ci-world-coaching-network-dev.onrender.com':'http://localhost:3030'),secure,apiKey:process.env.CI_ADAPTIVE_PREVIEW==='fictional'?process.env.GEMINI_API_KEY:undefined,model:process.env.CI_ADAPTIVE_MODEL}):null;
 const reportPreview=demo?createReportPreview({origin:origin||(secure?'https://ci-world-coaching-network-dev.onrender.com':'http://localhost:3030'),secure}):null;
 const send=(res,status,data,type='application/json; charset=utf-8',extra={})=>{if((type.startsWith('text/html')||type.startsWith('text/javascript'))&&Buffer.isBuffer(data))data=data.toString('utf8');if(!demo&&typeof data==='string'&&type.startsWith('text/html'))data=data.replace(/(<section[^>]+id="demo-accounts"[^>]*>)[\s\S]*?<\/section>/,'$1<div id="demo-list"></div></section>').replaceAll('Create a test account','Create a professional account').replaceAll('create a test account','create a professional account').replaceAll('I understand this is a fictional-data preview and have read the','I have read the').replaceAll('Coaching Network · Development preview','Coaching Network').replaceAll('CI World Development','Creative Intelligence World').replaceAll('One identity architecture using Coach Studio’s account contract. The hosted development preview is isolated; your existing Studio password is not used here.','Use one professional account for your directory page and eligible Coach Studio access. Existing Studio credentials work on this shared service.').replaceAll('your-name@practice.example','your-name@practice.com');if(!demo&&typeof data==='string'&&type.startsWith('text/javascript'))data=data.replaceAll('art@practice.example','').replaceAll('Explore-possibilities-2026!','');if(!demo&&typeof data==='string'&&type.startsWith('text/html'))data=publicNetwork?publicInformation(pilotInformation(data)):pilotInformation(data);if(basePath&&typeof data==='string'&&type.startsWith('text/html'))data=data.replace(/(href|src|action)="\/(?!\/)/g,'$1="'+basePath+'/').replace('<html lang="en"','<html lang="en" data-network-base="'+basePath+'"');res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",...(secure?{'Strict-Transport-Security':'max-age=31536000'}:{}),...extra});res.end(type.startsWith('application/json')?JSON.stringify(data):data)};
 async function input(req,max=1500000){if(Number(req.headers['content-length'])>max)fail(413,'Upload is too large');let size=0,buf=[];for await(const chunk of req){size+=chunk.length;if(size>max)fail(413,'Upload is too large');buf.push(chunk)}try{return JSON.parse(Buffer.concat(buf).toString()||'{}')}catch{fail(400,'Invalid JSON')}}
 const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://network.invalid'),p=u.pathname,m=req.method;
 if(reportPreview&&await reportPreview(req,res))return;
 if(adaptivePreview&&await adaptivePreview.handle(req,res))return;
 if(!['GET','POST','PUT'].includes(m))return send(res,405,{error:'Method not allowed'});
 if(m==='GET'&&p==='/health'){await db.query('SELECT 1');return send(res,200,{ok:true,mode:demo?'fictional-preview':'isolated-pilot',storage:db.embedded?'embedded-development':'isolated-postgres'})}
 const actor=await auth.actor(req);
 if(m!=='GET'){
  const expected=origin||'http://'+req.headers.host;
  if(req.headers.origin!==expected)fail(403,'Open this page directly to submit changes');
  if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'JSON required');
  if(!p.startsWith('/api/auth/')&&actor&&req.headers['x-csrf-token']!==auth.csrf(auth.sid(req)))fail(403,'Security token expired. Sign in again.');
 }
 if(m==='GET'&&p==='/api/config')return send(res,200,{demo,storage:db.embedded?'development-only':'isolated-postgres',recoveryAvailable:!!mail,subscriptionsActive:false,sharedStudioLoginActive:sharedStudioLogin,emailVerificationRequired:!!accountSecurity,publicNetwork,individualAvailable,demoAccounts:demo?demoAccounts.map(a=>({email:a.email,name:a.name})):[]});
 if(p.startsWith('/api/auth/')&&m==='POST'){
  const b=await input(req,20000),peer=secure?(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim():req.socket.remoteAddress;
  if(p==='/api/auth/logout'){if(!actor||req.headers['x-csrf-token']!==auth.csrf(auth.sid(req)))fail(403,'Security token required');await auth.logout(req);return send(res,200,{ok:true},undefined,{'Set-Cookie':auth.cookie('',secure)})}
  await auth.limit(peer+':'+p,p.endsWith('recover')?5:20);
  if(p==='/api/auth/register'){if(publicNetwork){await auth.limit('register:'+String(b.email||'').trim().toLowerCase(),3);await auth.limit('network-public-registration',20)}if(publicNetwork){try{await auth.register(b)}catch(e){if(e.code!=='23505')throw e}return send(res,201,{ok:true,verificationRequired:true,message:'Check your email for verification instructions. If you already have an account, sign in or request recovery. If no message arrives, contact CI World.'})}const a=await auth.register(b);return send(res,201,{ok:true,id:a.id,verificationRequired:a.verificationRequired,verificationEmailSent:a.verificationEmailSent})}
  if(p==='/api/auth/login'){await auth.limit('account:'+String(b.email).toLowerCase(),12);const s=await auth.login(b);return send(res,200,{ok:true},undefined,{'Set-Cookie':auth.cookie(s.token,secure)})}
  if(p==='/api/auth/verify'){if(!accountSecurity)fail(503,'Email verification is not configured');if(!await accountSecurity.verify(b.token))fail(400,'Verification link expired or already used');return send(res,200,{ok:true,message:'Email verified. You can sign in.'})}
  if(p==='/api/auth/resend-verification'){if(!accountSecurity)fail(503,'Email verification is not configured');await auth.limit('verify:'+String(b.email).toLowerCase(),3);if(publicNetwork){if(await auth.networkMember(String(b.email||'').trim().toLowerCase()))try{await accountSecurity.resend(b.email)}catch{}return send(res,200,{ok:true,message:'If verification is needed, check your email for instructions or contact CI World.'})}return send(res,200,await accountSecurity.resend(b.email))}
  if(p==='/api/auth/recover'){if(b.email)await auth.limit('recover:'+String(b.email).toLowerCase(),3);if(publicNetwork){try{await auth.recover(b)}catch(e){if(e instanceof Failure)throw e}return send(res,200,{ok:true,message:'If a professional account exists, check your email for recovery instructions or contact CI World.'})}return send(res,200,await auth.recover(b))}
  if(p==='/api/auth/reset')return send(res,200,await auth.reset(b));
  fail(404,'Not found');
 }
 if(practiceToolsEnabled && m==='GET' && /^\/calendar\/[a-f0-9]{48}\.ics$/.test(p)){
  return send(res,200,await tools.calendar(p.split('/')[2].slice(0,-4)),'text/calendar; charset=utf-8',{'Content-Disposition':'attachment; filename="coaching-session.ics"'});
 }
 if(practiceToolsEnabled && /^\/book\/[a-z0-9-]+$/.test(p) && m==='GET'){
  await tools.publicSlots(p.split('/')[2]);return send(res,200,await readFile(new URL('booking.html',root)),'text/html; charset=utf-8');
 }
 if(practiceToolsEnabled && /^\/booking-api\/[a-z0-9-]+$/.test(p)){
  const slug=p.split('/')[2];
  if(m==='GET')return send(res,200,{slots:await tools.publicSlots(slug),remindersAvailable:practiceRemindersEnabled});
  if(m==='POST'){
   const peer=secure?(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim():req.socket.remoteAddress;
   await auth.limit('practice-book:'+peer,20);
   return send(res,201,await tools.book(slug,await input(req,5000),{remindersEnabled:practiceRemindersEnabled}));
  }
 }
 if(m==='GET'&&p==='/api/directory')return send(res,200,{profiles:await repo.directory(Object.fromEntries(u.searchParams))});
 if(m==='GET'&&/^\/coaches\/[a-z0-9-]+$/.test(p)){const f=await repo.publicProfile(p.split('/')[2]);if(!f)fail(404,'This profile is not published');let bookingAvailable=false;if(practiceToolsEnabled)try{await tools.publicSlots(f.slug);bookingAvailable=true}catch{}return send(res,200,profilePage(f,{bookingAvailable}),'text/html; charset=utf-8')}
 if(m==='GET'&&/^\/photos\/[a-f0-9]{48}$/.test(p)){const b=await repo.readPhoto(p.split('/')[2],actor);if(!b)fail(404,'Photograph not available');return send(res,200,Buffer.from(b),'image/jpeg')}
 if(p.startsWith('/api/')){
  if(!actor)fail(401,'Sign in required');
  if(m==='GET'&&p==='/api/me')return send(res,200,{...actor,csrf:auth.csrf(auth.sid(req)),membership:{tier:actor.tier||'directory',billingActive:practiceBilling&&actor.role==='coach'&&!actor.suspended?(await practiceBilling.status(actor)).active:false,studioEligible:!!actor.studio_eligible,lifetimePreserved:!!actor.lifetime_preserved}});
  if(m==='POST'&&p==='/api/me/enroll'){if(publicNetwork)fail(403,'Contact CI World about connecting an existing Studio account');if(actor.role!=='coach')fail(403,'Professional account required');await db.query('INSERT INTO coaching_network.memberships(owner_id,studio_eligible) VALUES($1,true) ON CONFLICT(owner_id) DO NOTHING',[actor.id]);return send(res,200,{ok:true})}
  if(publicNetwork&&!actor.tier)fail(403,'A professional network membership is required. Contact CI World about your existing account.');
  if(practiceBilling && p.startsWith('/api/practice-billing/')){
   if(m==='GET'&&p==='/api/practice-billing/status')return send(res,200,await practiceBilling.status(actor));
   if(m==='POST'&&p==='/api/practice-billing/checkout')return send(res,200,await practiceBilling.checkout(actor));
   if(m==='POST'&&p==='/api/practice-billing/portal')return send(res,200,await practiceBilling.portal(actor));
   fail(404,'Billing action not found');
  }
  if(practiceToolsEnabled && p.startsWith('/api/practice/')){
   if(m==='GET'&&p==='/api/practice/dashboard')return send(res,200,await tools.dashboard(actor));
   if(m==='POST'&&p==='/api/practice/slots')return send(res,201,await tools.addSlot(actor,await input(req,2000)));
   if(m==='POST'&&/^\/api\/practice\/slots\/[a-f0-9]{48}\/close$/.test(p))return send(res,200,await tools.closeSlot(actor,p.split('/')[4]));
   if(m==='PUT'&&/^\/api\/practice\/bookings\/[a-f0-9]{48}$/.test(p))return send(res,200,await tools.updateBooking(actor,p.split('/')[4],await input(req,2000)));
   fail(404,'Practice tool not found');
  }
  if(m==='GET'&&p==='/api/me/profile')return send(res,200,{profile:await repo.get(actor)});
  if(m==='PUT'&&p==='/api/me/profile'){const b=await input(req,25000);return send(res,200,{profile:await repo.save(actor,b.profile,b.revision)})}
  if(m==='POST'&&p==='/api/me/submit'){const b=await input(req,1000);return send(res,200,await repo.submit(actor,b.revision,b.publicationConsent))}
  if(m==='POST'&&p==='/api/me/unpublish')return send(res,200,await repo.unpublish(actor));
  if(m==='POST'&&p==='/api/me/photo'){
   const b=await input(req);if(!['image/jpeg','image/png','image/webp'].includes(b.type)||typeof b.base64!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))fail(400,'Choose a JPEG, PNG or WebP');const bytes=Buffer.from(b.base64,'base64');if(bytes.length>1048576)fail(413,'Use a photograph under 1 MB');let out;try{const s=sharp(bytes,{limitInputPixels:16000000,animated:false});const meta=await s.metadata();if(!['jpeg','png','webp'].includes(meta.format)||meta.pages>1)fail(400,'Invalid photograph');out=await s.rotate().resize(720,720,{fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer()}catch{fail(400,'This photograph could not be decoded')}return send(res,201,await repo.photo(actor,out));
  }
  if(m==='POST'&&p==='/api/feedback')return send(res,201,await repo.feedback(actor,await input(req,15000)));
  if(m==='GET'&&p==='/api/admin/profiles')return send(res,200,{profiles:await repo.reviewQueue(actor)});
  if(m==='GET'&&p==='/api/admin/audit')return send(res,200,{events:await repo.audit(actor)});
  if(m==='GET'&&p==='/api/admin/feedback')return send(res,200,{feedback:await repo.feedbackList(actor)});
  if(m==='POST'&&p==='/api/admin/review'){const b=await input(req,5000);return send(res,200,await repo.review(actor,b.owner,b.revision,b.action,b.note??''))}
  fail(404,'Not found');
 }
 if(m==='GET'){
  if(practiceBilling && p==='/practice-membership')return send(res,200,await readFile(new URL('practice-membership.html',root)),'text/html; charset=utf-8');
  if(practiceBilling && p==='/practice-membership.js')return send(res,200,await readFile(new URL('public/practice-membership.js',root)),'text/javascript');
  const extraAssets=practiceToolsEnabled?{'/practice-tools':'practice-tools.html','/practice-tools.js':'public/practice-tools.js','/booking.js':'public/booking.js','/practice-tools.css':'public/practice-tools.css'}:{};
  if(extraAssets[p])return send(res,200,await readFile(new URL(extraAssets[p],root)),p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'text/html; charset=utf-8');
  const assets={'/':'app.html','/index.html':'app.html','/dashboard':'app.html','/admin':'app.html','/account':'app.html','/onboarding':'app.html','/privacy':'app.html','/reset':'app.html','/network.css':'public/network.css','/network.js':'public/network.js','/robots.txt':'public/robots.txt'};
  if(assets[p]){let asset=await readFile(new URL(assets[p],root));if(practiceToolsEnabled&&assets[p]==='app.html')asset=asset.toString().replace('<h1>Professional dashboard</h1>','<h1>Professional dashboard</h1><p><a class="button" href="/practice-tools">Open practice tools</a></p>'+ (practiceBilling?'<p><a href="/practice-membership">Professional membership and billing</a></p>':''));return send(res,200,asset,p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':p.endsWith('.txt')?'text/plain':'text/html; charset=utf-8');}
  if(['/images/angelo-segarra.jpg','/images/paintings/emergence-original.jpg'].includes(p))return send(res,200,await readFile(new URL('..'+p,root)),'image/jpeg');
 }
 fail(404,'Not found');
 }catch(e){const status=e instanceof Failure?e.status:e.code==='23505'?409:500;send(res,status,{error:status===500?'Could not complete this request. Please try again.':status===409&&!(e instanceof Failure)?'This address or account is already in use.':e.message});if(status===500)console.error('Network request failed:',e.code||e.name)}});
 if(adaptivePreview){server.once('listening',()=>adaptivePreview.start());server.on('close',()=>void adaptivePreview.stop());}
 server.requestTimeout=20000;server.headersTimeout=15000;
 return server;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 // Lazy baseline Wasm compilation keeps this fictional preview within the Free plan.
 if(process.env.RENDER&&!process.execArgv.includes('--liftoff-only')){
  process.execve(process.execPath,[process.execPath,'--max-old-space-size=128','--wasm-lazy-compilation','--liftoff-only','--no-wasm-tier-up',fileURLToPath(import.meta.url)],process.env);
 }

 if(process.env.RENDER&&process.env.NETWORK_MODE!=='demo')throw Error('Hosted service is fictional demonstration only until durable storage and identity rollout approved');
 const db=await openDatabase({directory:process.env.NETWORK_DATA_DIR,connectionString:process.env.CI_NETWORK_DATABASE_URL});await db.migrate();
 const demo=process.env.NETWORK_MODE!=='pilot';const server=await createApp({db,demo,origin:process.env.NETWORK_ORIGIN,secure:!!process.env.RENDER});
 server.listen(Number(process.env.PORT||3030),'0.0.0.0',()=>console.log('Coaching Network ready on port '+server.address().port));
 process.on('SIGTERM',()=>{server.close(async()=>{await db.close();process.exit(0)})});
}


