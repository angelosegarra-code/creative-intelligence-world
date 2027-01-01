import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {canonicalMail,createAccountMailer,mailPayload} from './account-mail.mjs';

test('signed account mail relay rejects forgery, stale requests, extra recipients, replay and exhausted quota',async()=>{
 const pair=generateKeyPairSync('rsa',{modulusLength:2048}),data=new Map(),sent=[];let quota=80;
 const props={getProperty:k=>data.get(k),setProperty:(k,v)=>data.set(k,v),deleteProperty:k=>data.delete(k),getProperties:()=>Object.fromEntries(data)};
 const scope={PropertiesService:{getScriptProperties:()=>props},Utilities:{Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(alg,s)=>[...createHash(alg).update(s).digest()]},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:b=>sent.push(b)}};
 vm.createContext(scope);vm.runInContext(await readFile(new URL('../apps-script/account-mail/Code.gs',import.meta.url),'utf8'),scope);scope.CI_MAIL_PUBLIC_MODULUS=Buffer.from(pair.publicKey.export({format:'jwk'}).n,'base64url').toString('hex');
 const send=b=>scope.doPost({postData:{contents:JSON.stringify(b)}});
 const payload=mailPayload({to:'owner@example.test',kind:'verify',token:'b'.repeat(48)});const signed={...payload,signature:sign('sha256',Buffer.from(canonicalMail(payload)),pair.privateKey).toString('hex')};
 assert.equal(send({...signed,signature:'0'.repeat(512)}).ok,false);assert.equal(send({...signed,to:'a@example.test,b@example.test'}).ok,false);assert.equal(send({...signed,issuedAt:1}).ok,false);assert.equal(sent.length,0);
 assert.equal(send(signed).status,'sent');assert.equal(send(signed).status,'duplicate');assert.equal(sent.length,1);assert.match(sent[0].body,/https:\/\/ci-world-coach-studio.onrender.com\/network\/account#verify=/);
 const report=mailPayload({to:'owner@example.test',kind:'report-ready',token:'0123456789abcdef0123456789abcdef'+'0'.repeat(16)},{id:'0123456789abcdef0123456789abcdef'});report.signature=sign('sha256',Buffer.from(canonicalMail(report)),pair.privateKey).toString('hex');assert.equal(send(report).status,'sent');assert.equal(send(report).status,'duplicate');assert.match(sent[1].body,/\/profile-reports\/#report=01234567-89ab-cdef-0123-456789abcdef/);assert.doesNotMatch(sent[1].body,/strengths|answers|reflections/);sent.splice(1);
 const reminder=mailPayload({to:'client@example.test',kind:'practice-reminder',token:'d'.repeat(48)},{id:'d'.repeat(32)});
 reminder.signature=sign('sha256',Buffer.from(canonicalMail(reminder)),pair.privateKey).toString('hex');
 assert.equal(send(reminder).status,'sent');assert.equal(send(reminder).status,'duplicate');assert.match(sent.at(-1).body,/coming up within the next hour/);
 quota=20;const next=mailPayload({to:'owner@example.test',kind:'recovery',token:'c'.repeat(48)});next.signature=sign('sha256',Buffer.from(canonicalMail(next)),pair.privateKey).toString('hex');assert.equal(send(next).status,'quota');assert.equal(sent.length,2);
});
test('mail transport fails closed and never accepts another endpoint or delivery failure',async()=>{
 const pair=generateKeyPairSync('rsa',{modulusLength:2048}),privateKey=pair.privateKey.export({type:'pkcs8',format:'pem'});assert.equal(createAccountMailer({}),null);assert.throws(()=>createAccountMailer({url:'https://attacker.example',privateKey}));
 const config={url:'https://script.google.com/macros/s/test_deployment/exec',privateKey};
 await assert.rejects(createAccountMailer({...config,fetchImpl:async()=>({ok:true,json:async()=>({ok:false,status:'quota'})})})({to:'a@example.test',kind:'recovery',token:'a'.repeat(48)}),/could not be confirmed/);
 const messages=[];const mail=createAccountMailer({...config,fetchImpl:async(url,args)=>{messages.push(JSON.parse(args.body));return {ok:true,json:async()=>({ok:true,status:'sent'})}}});await mail({to:'A@EXAMPLE.TEST',kind:'coach-invite',token:'d'.repeat(48)});assert.equal(messages[0].to,'a@example.test');assert.equal(verify('sha256',Buffer.from(canonicalMail(messages[0])),pair.publicKey,Buffer.from(messages[0].signature,'hex')),true);
 const notification={to:'a@example.test',kind:'report-ready',token:'1'.repeat(32)+'0'.repeat(16)};await mail(notification);await mail(notification);assert.equal(messages[1].id,messages[2].id);await assert.rejects(mail({...notification,token:'b'.repeat(48)}),/Invalid report/);
});

