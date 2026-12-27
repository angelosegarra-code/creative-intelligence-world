import {readFile} from 'node:fs/promises';
import {identity,email,password,scrypt,token,Failure} from '../../coaching-network-prototype/identity.mjs';
import {createPostgresJourney} from '../postgres-journey.mjs';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
const send=(res,status,body,type='application/json; charset=utf-8')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(body):body);};
async function input(req){if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new Failure(415,'JSON required');let n=0,parts=[];for await(const p of req){n+=p.length;if(n>16000)throw new Failure(413,'Submission too large');parts.push(p);}try{const b=JSON.parse(Buffer.concat(parts).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{throw new Failure(400,'Check your submission');}}
export function createIndividualHandler({adapter,db,origin,accountSecurity,sendAccountMail,actor,reportStore,adaptiveAvailable=false}={}){
 if(!adapter||!db||!accountSecurity||!sendAccountMail||!actor||!reportStore)throw Error('Verified identity, account mail and individual access required');
 const auth=identity(db,{demo:false,accountSecurity,mail:(to,t)=>sendAccountMail({to,kind:'recovery',token:t})}),secure=new URL(origin).protocol==='https:';
 const audit=(a,event,kind,rid)=>adapter.run('INSERT INTO audit_events(id,actor_id,event_type,resource_type,resource_id) VALUES(?,?,?,?,?)',token(),a,event,kind,rid);
 const journey=createPostgresJourney({db:adapter,q:adapter.q,all:adapter.all,run:adapter.run,hex:token,active:async()=>false,audit,input,reply:send});
 return async(req,res)=>{
  const path=new URL(req.url,origin).pathname;
  if(path==='/individual'){if(req.method==='GET'){res.writeHead(303,{...headers,Location:'/individual/'});res.end();}else send(res,405,{error:'method-not-allowed'});return true;}if(!path.startsWith('/individual/')&&!path.startsWith('/api/individual'))return false;
  try{
   const assets={'/individual/':['index.html','text/html; charset=utf-8'],'/individual/client.js':['client.js','text/javascript; charset=utf-8'],'/individual/style.css':['style.css','text/css; charset=utf-8']};
   if(req.method==='GET'&&assets[path]){const [file,type]=assets[path];send(res,200,await readFile(new URL(file,import.meta.url),'utf8'),type);return true;}
   if(!['GET','POST'].includes(req.method))throw new Failure(405,'Method not allowed');
   if(req.method==='POST'&&req.headers.origin!==origin)throw new Failure(403,'Open this workspace directly');
   if(path==='/api/individual/account'&&req.method==='GET'){
    const user=await actor(req);if(!user?.verified){send(res,200,{signedIn:false});return true;}
    await reportStore.claimPayments(user.id,user.email);send(res,200,{signedIn:true,email:user.email,entitled:await reportStore.entitled(user.id),adaptiveAvailable});return true;
   }
   const authMatch=/^\/api\/individual\/(register|login|logout|recover|reset|verify|resend-verification)$/.exec(path);
   if(authMatch&&req.method==='POST'){
    const action=authMatch[1],b=await input(req),peer=req.socket.remoteAddress||'unknown';
    await auth.limit('individual:'+peer+':'+action,action==='recover'?5:20);
    if(action==='register'){
     const e=email(b.email);password(b.password);if(b.consent!==true||b.adult!==true)throw new Failure(400,'Confirm you are 18 or older and accept private account storage');
     if(Object.keys(b).some(k=>!['email','password','consent','adult'].includes(k)))throw new Failure(400,'Unexpected account field');
     await auth.limit('individual-register:'+e,3);const id=token(),salt=token(),hash=Buffer.from(await scrypt(b.password,salt,64)).toString('hex');
     let created=false;
     try{await db.transaction(async c=>{await c.query("INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,'client',$3,$4)",[id,e,salt,hash]);await accountSecurity.recordRegistration(c,id);});created=true;}catch(e){if(e.code!=='23505')throw e;}
     if(created)try{await accountSecurity.requestVerification({id,email:e});}catch{}
     send(res,202,{message:'Check your email to verify your account. Already registered? Sign in or request recovery. If no message arrives, request verification again below.'});return true;
    }
    if(action==='login'){const r=await auth.login(b);res.setHeader('Set-Cookie',auth.cookie(r.token,secure));send(res,200,{ok:true});return true;}
    if(action==='logout'){await auth.logout(req);res.setHeader('Set-Cookie',auth.cookie('',secure));send(res,200,{ok:true});return true;}
    if(action==='recover'){await auth.limit('individual-recover:'+email(b.email),3);await auth.recover(b);send(res,200,{message:'If this account exists, recovery instructions have been sent.'});return true;}
    if(action==='reset'){await auth.reset(b);send(res,200,{message:'Password updated. Sign in with your new password.'});return true;}
    if(action==='verify'){if(!await accountSecurity.verify(b.token))throw new Failure(400,'Verification link expired or already used');send(res,200,{message:'Email verified. Sign in to continue.'});return true;}
    if(action==='resend-verification'){await auth.limit('individual-verify:'+email(b.email),3);try{await accountSecurity.resend(b.email);}catch{}send(res,200,{message:'If verification is needed, check your email for instructions.'});return true;}
   }
   if(path==='/api/individual/journey'||path.startsWith('/api/individual/journey/')){
    const user=await actor(req);if(!user?.verified)throw new Failure(401,'Sign in with your verified account');if(!await reportStore.entitled(user.id))throw new Failure(403,'Your individual access is not connected yet');
    // Scope a paid member to their OWN individual records. Never alter their real role,
    // Studio permissions, coach relationships or organizational access.
    const translated=path.replace('/api/individual/journey','/api/journey');
    if(!/^\/api\/journey(?:\/goals(?:\/[a-f0-9]{48}(?:\/(?:revision|explorations|challenges|experiments|reflections|learning))?)?)?$/.test(translated))throw new Failure(404,'Page unavailable');
    await journey.route(req,res,translated,req.method,{id:user.id,role:'client'});return true;
   }
   throw new Failure(404,'Page unavailable');
  }catch(e){send(res,e instanceof Failure?e.status:503,{error:e instanceof Failure?e.message:'The workspace is temporarily unavailable. Please try again.'});return true;}
 };
}
