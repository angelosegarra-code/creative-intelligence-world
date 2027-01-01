// Separate project: never paste this into the working quiz or analytics projects.
// The public verification key is not a secret. The private signing key stays on Render.
var CI_MAIL_PUBLIC_MODULUS = 'ac010a1ad2032dd8bfbecf5c35378c31e94a5a06a6d312ac76108a27bae9b6da56ccc2a438b548d917426fd54520c71730d7e65b46d429b6595340a1b9650462d940eff25d6fc013b126516744b5b3590cd0ca8f8455c35a08b2d49c113da60affb9503823104e5015f59057709a086e3dbd8f7a272dbbc374d6f761a975a026ee75b6fc3ef1ecb29bf54c7f9d90aef602df88464519cb65b960229a7029b9038a91723e0d28a7774afa3f4bcc2317c861535de813048a8cec9c3689f8e059944778f6d4d77293e21461d6fc9e8ceb9b16baf3b157d83b15e01894e0dd7375473e265434784f1bafe7bbf0adb9dbc3714c58c08f0c11a53dbad313620daa1281';
var CI_STUDIO_ORIGIN = 'https://ci-world-coach-studio.onrender.com';

function doGet() { return ciReply_({ok:true,service:'CI World account mail',ready:/^[a-f0-9]{512}$/.test(CI_MAIL_PUBLIC_MODULUS)}); }
function ciCanonical_(b) { return [b.version,b.id,b.issuedAt,b.to,b.kind,b.token].join('\n'); }
function ciHex_(bytes) { return bytes.map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join(''); }
function ciEqual_(a,b) { if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;var x=0;for(var i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0; }
// RSA-2048 / RSASSA-PKCS1-v1_5 / SHA-256. Strict fixed-width encoding.
function ciVerifySignature_(message,signature) {
 var n=BigInt('0x'+CI_MAIL_PUBLIC_MODULUS),v=BigInt('0x'+signature);if(v>=n)return false;
 var exponent=BigInt(65537),out=BigInt(1);while(exponent>BigInt(0)){if(exponent%BigInt(2)===BigInt(1))out=(out*v)%n;v=(v*v)%n;exponent=exponent/BigInt(2);}
 var digest=ciHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,message,Utilities.Charset.UTF_8));
 var expected='0001'+'ff'.repeat(202)+'00'+'3031300d060960864801650304020105000420'+digest;
 return ciEqual_(out.toString(16).padStart(512,'0'),expected);
}
function ciReply_(b) { return ContentService.createTextOutput(JSON.stringify(b)).setMimeType(ContentService.MimeType.JSON); }
function ciTemplate_(b) {
 if(b.kind==='practice-reminder')return {subject:'Your coaching session reminder',body:'Creative Intelligence World\n\nYour coaching session is coming up within the next hour. Check your calendar for the time or contact your coach if your plans have changed.\n\nYou requested this reminder when booking.'};
 var definitions={
  verify:['Verify your Creative Intelligence World email','/network/account','verify','Verify your email to finish creating your account. This link expires in 30 minutes.'],
  recovery:['Reset your Creative Intelligence World password','/network/reset','token','You requested a password reset. This link expires in 30 minutes and can be used once. Resetting signs out existing sessions.'],
  'coach-invite':['Your Creative Intelligence coaching invitation','/','coachInvite','A coach has invited you to connect in Coach Studio. Sign in or create your own participant account, then review and accept this invitation. It expires in 24 hours.'],
  'advisor-invite':['Your CI World advisor invitation','/','advisorInvite','You have been invited to join an institutional workspace as an advisor. Sign in with this email, then review and accept. This invitation expires in 24 hours.'],
  'participant-invite':['Your CI World learning invitation','/','participantInvite','You have been invited to a learning workspace. Sign in with this email, then review and accept. Your consent is required; you can revoke participation. This invitation expires in 24 hours.'],
  'report-ready':['Your Creative Intelligence Profile is ready','/profile-reports/','report','Your profile is saved in your CI World account. Sign in with this email to read it. You can return to it even if email delivery is interrupted.']
 };
 if(!Object.prototype.hasOwnProperty.call(definitions,b.kind))throw Error('Invalid kind');var d=definitions[b.kind];
 var token=b.token;
 if(b.kind==='report-ready'){if(!/^[a-f0-9]{32}0{16}$/.test(token))throw Error('Invalid report');var id=token.slice(0,32);token=[id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join('-');}
 return {subject:d[0],body:'Creative Intelligence World\nOne step at a time.\n\n'+d[3]+'\n\n'+CI_STUDIO_ORIGIN+d[1]+'#'+d[2]+'='+token+'\n\nIf you did not expect this email, you can ignore it. Do not share this link.\n\nCI World will never ask for your password by email.'};
}
function doPost(e) {
 var lock=null,locked=false;
 try {
  if(!e||!e.postData||e.postData.contents.length>4000)return ciReply_({ok:false,status:'rejected'});
  var b=JSON.parse(e.postData.contents),now=Date.now(),props=PropertiesService.getScriptProperties();
  if(!/^[a-f0-9]{512}$/.test(CI_MAIL_PUBLIC_MODULUS)||b.version!==1||!/^[a-f0-9]{32}$/.test(b.id)||!Number.isSafeInteger(b.issuedAt)||Math.abs(now-b.issuedAt)>300000||typeof b.to!=='string'||b.to.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(b.to)||!/^[a-f0-9]{48}$/.test(b.token)||!/^[a-f0-9]{512}$/.test(b.signature))return ciReply_({ok:false,status:'rejected'});
  if(!ciVerifySignature_(ciCanonical_(b),b.signature))return ciReply_({ok:false,status:'rejected'});
  var message=ciTemplate_(b); // Fixed templates and fixed destination origin only.
  lock=LockService.getScriptLock();locked=lock.tryLock(5000);if(!locked)return ciReply_({ok:false,status:'busy'});
  var all=props.getProperties();Object.keys(all).forEach(function(k){if(k.indexOf('mailreq:')===0&&Number(all[k].split(':')[0])<now-86400000)props.deleteProperty(k);});
  var key='mailreq:'+b.id,old=props.getProperty(key);
  if(old)return ciReply_({ok:old.slice(-5)===':sent',status:old.slice(-5)===':sent'?'duplicate':'unknown'});
  var windowStart=Number(props.getProperty('mail_window_start')||0),count=Number(props.getProperty('mail_window_count')||0);
  if(windowStart<now-86400000){windowStart=now;count=0;props.setProperty('mail_window_start',String(now));}
  if(count>=40||MailApp.getRemainingDailyQuota()<=20)return ciReply_({ok:false,status:'quota'});
  // Mark before sending. An ambiguous send is never automatically retried with this id.
  props.setProperty(key,now+':sending');props.setProperty('mail_window_count',String(count+1));
  MailApp.sendEmail({to:b.to,subject:message.subject,body:message.body,name:'Creative Intelligence World'});
  props.setProperty(key,now+':sent');return ciReply_({ok:true,status:'sent'});
 } catch(ignore) { return ciReply_({ok:false,status:'unconfirmed'}); }
 finally { if(locked)lock.releaseLock(); }
}
function authorizeAccountMail() { return MailApp.getRemainingDailyQuota(); }

