import {createPrivateKey,sign,randomBytes} from 'node:crypto';

export const mailKinds=new Set(['verify','recovery','coach-invite','advisor-invite','participant-invite','report-ready','practice-reminder']);
export function mailPayload(message,{now=Date.now,id=randomBytes(16).toString('hex')}={}){
 const to=String(message.to||'').trim().toLowerCase(),kind=message.kind,token=message.token;
 if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)||to.length>254||!mailKinds.has(kind)||!/^[a-f0-9]{48}$/.test(token||''))throw Error('Invalid account email');
 return {version:1,id,issuedAt:now(),to,kind,token};
}
export const canonicalMail=b=>[b.version,b.id,b.issuedAt,b.to,b.kind,b.token].join('\n');
export function createAccountMailer({url=process.env.CI_ACCOUNT_MAIL_URL,privateKey=process.env.CI_ACCOUNT_MAIL_PRIVATE_KEY,fetchImpl=fetch}={}){
 if(!url&&!privateKey)return null;
 if(!url||!privateKey)throw Error('Account mail relay configuration is incomplete');
 const key=createPrivateKey(privateKey);if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength!==2048)throw Error('Use the approved 2048-bit account-mail signing key');
 const endpoint=new URL(url);
 if(endpoint.protocol!=='https:'||endpoint.hostname!=='script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint.pathname)||endpoint.search||endpoint.hash)throw Error('Use the approved Google Apps Script mail deployment');
 return async message=>{
  if(message.kind==='report-ready'&&!/^[a-f0-9]{32}0{16}$/.test(message.token||''))throw Error('Invalid report notification');
  const payload=mailPayload(message,['report-ready','practice-reminder'].includes(message.kind)?{id:message.token.slice(0,32)}:{});payload.signature=sign('sha256',Buffer.from(canonicalMail(payload)),key).toString('hex');
  let response,body;try{response=await fetchImpl(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(60000),redirect:'follow'});body=await response.json()}catch{throw Error('Account email delivery could not be confirmed. Please try again later.')}
  if(!response.ok||body?.ok!==true||!['sent','duplicate'].includes(body.status))throw Error('Account email delivery could not be confirmed. Please try again later.');
  return {sent:true};
 };
}

