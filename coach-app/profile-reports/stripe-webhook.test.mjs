import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import Stripe from 'stripe';
import {createStripeWebhookHandler} from './stripe-webhook.mjs';
import {createOwnedReportService} from './service.mjs';

test('signed Stripe payment notifications validate bytes and persist before acknowledgement',async()=>{
 const key='test-only-not-a-credential',secret='local-fictional-signing-secret',sdk=new Stripe(key);
 let saved=[],fail=false;
 const handler=createStripeWebhookHandler({store:{async recordPayment(receipt){if(fail)throw Error('db');saved.push(receipt);}},signingSecret:secret,allowedPaymentLinks:['plink_approved']});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res)){res.writeHead(404);res.end();}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}/api/profile-reports/stripe-webhook`;
 const session={object:'checkout.session',id:'cs_live_fictional123456789',livemode:true,status:'complete',payment_status:'paid',mode:'payment',payment_link:'plink_approved',customer_details:{email:'fictional@practice.example'}};
 const event={id:'evt_fictional',object:'event',livemode:true,type:'checkout.session.completed',data:{object:session}};
 const post=(value,{signature,timestamp,body}={})=>{const payload=JSON.stringify(value);return fetch(url,{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':signature||sdk.webhooks.generateTestHeaderString({payload,secret,timestamp})},body:body??payload});};
 try{
  assert.equal((await post(event,{signature:'invalid'})).status,400);assert.equal(saved.length,0);
  assert.equal((await post(event,{body:JSON.stringify({...event,id:'evt_tampered'})})).status,400);
  assert.equal((await post(event,{timestamp:Math.floor(Date.now()/1000)-601})).status,400);
  for(const change of [{payment_status:'unpaid'},{livemode:false},{payment_link:'plink_other'},{mode:'subscription'}])assert.equal((await post({...event,data:{object:{...session,...change}}})).status,200);
  assert.equal((await post({...event,account:'acct_other'})).status,200);
  assert.equal((await post({...event,type:'checkout.session.async_payment_failed'})).status,200);assert.equal(saved.length,0);
  fail=true;assert.equal((await post(event)).status,503);assert.equal(saved.length,0);
  fail=false;assert.equal((await post(event)).status,200);assert.deepEqual(saved[0],{receiptId:session.id,email:'fictional@practice.example',paymentLink:'plink_approved'});
  assert.equal((await post({...event,id:'evt_later',type:'checkout.session.async_payment_succeeded'})).status,200);
  assert.equal((await fetch(url)).status,405);
  assert.equal((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:'x'.repeat(262145)})).status,413);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('Stripe receipt activation requires a configured signed webhook',()=>{
 assert.throws(()=>createOwnedReportService({pool:{},stripeKey:'local-test-only'}),/Signed Stripe webhook required/);
});

test('webhook-only payment activation needs no Stripe API credential',()=>{const service=createOwnedReportService({pool:{},origin:'https://ci.example',stripeWebhookSecret:'fictional-local-signature',paymentLinks:['plink_approved']});assert.equal(typeof service.stripeWebhookHandler,'function');assert.equal(service.verifyReceipt,null);});
