import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import Stripe from 'stripe';
import {openDatabase} from '../coaching-network-prototype/db.mjs';
import {createPracticeBilling} from './practice-billing.mjs';
test('practice subscription lifecycle, signatures, replay and tier isolation',async t=>{
 const db=await openDatabase();await db.migrate();t.after(()=>db.close());
 const sql=await readFile(new URL('./db/practice-billing.sql',import.meta.url),'utf8');
 for(const s of sql.split(';').map(x=>x.trim()).filter(Boolean))await db.query(s);
 for(const [id,tier] of [['one','directory'],['two','partner']]){
  await db.query("INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,'coach','salt','hash')",[id,id+'@example.test']);
  await db.query('INSERT INTO coaching_network.memberships(owner_id,tier) VALUES($1,$2)',[id,tier]);
 }
 await db.query('CREATE TABLE coaching_network.account_security(owner_id text PRIMARY KEY,verified_at timestamptz)');
 for(const id of ['one','two'])await db.query('INSERT INTO coaching_network.account_security VALUES($1,now())',[id]);
 const real=new Stripe('sk_test_fictional'),secret='whsec_fictional',subs=new Map(),keys=[],customers=[];
 const fake={webhooks:real.webhooks,prices:{retrieve:async id=>({id,livemode:false,active:true,currency:'usd',unit_amount:1900,recurring:{interval:'month',interval_count:1}})},
  customers:{create:async(p,o)=>{customers.push(o.idempotencyKey);return {id:'cus_'+p.metadata.ci_practice_owner}}},
  checkout:{sessions:{create:async(p,o)=>{keys.push(o.idempotencyKey);return {id:'cs_'+p.customer,url:'https://checkout.stripe.com/test',livemode:false,expires_at:Math.floor(Date.now()/1000)+3600}}}},
  billingPortal:{sessions:{create:async()=>({url:'https://billing.stripe.com/test'})}},subscriptions:{retrieve:async id=>subs.get(id)}};
 const billing=createPracticeBilling({db,origin:'https://example.test',key:'sk_test_fictional',priceId:'price_test',webhookSecret:secret,stripeClient:fake,testOwnerIds:['one','two']});
 const a={id:'one',email:'one@example.test',role:'coach'},b={id:'two',email:'two@example.test',role:'coach'};
 await billing.verifyPrice();assert.equal((await billing.status(a)).active,false);
 const [c1,c2]=await Promise.all([billing.checkout(a),billing.checkout(a)]);assert.equal(c1.url,c2.url);assert.equal(new Set(keys).size,1);assert.equal(customers.length,1);
 assert.match((await billing.portal(a)).url,/billing.stripe.com/);
 let i=0;
 async function event(id,status,type='customer.subscription.updated'){
  const obj={id,customer:'cus_'+(id==='sub_one'?'one':'two'),livemode:false,status,metadata:{ci_practice_owner:id==='sub_one'?'one':'two'},items:{data:[{price:{id:'price_test'}}]}};subs.set(id,obj);
  const raw=JSON.stringify({id:'evt_'+(++i),type,livemode:false,data:{object:obj}}),sig=real.webhooks.generateTestHeaderString({payload:raw,secret});
  await billing.webhook(Buffer.from(raw),sig);await billing.webhook(Buffer.from(raw),sig);
 }
 await assert.rejects(billing.webhook(Buffer.from('{}'),'bad'),/signature/);
 await event('sub_one','active');assert.equal((await billing.status(a)).active,true);
 assert.equal((await db.query("SELECT tier FROM coaching_network.memberships WHERE owner_id='one'")).rows[0].tier,'professional');
 await assert.rejects(billing.checkout(a),/existing subscription/);
 await event('sub_one','canceled','customer.subscription.deleted');
 assert.equal((await db.query("SELECT tier FROM coaching_network.memberships WHERE owner_id='one'")).rows[0].tier,'directory');
 await billing.checkout(b);await event('sub_two','active');await event('sub_two','canceled','customer.subscription.deleted');
 assert.equal((await db.query("SELECT tier FROM coaching_network.memberships WHERE owner_id='two'")).rows[0].tier,'partner','preserve existing partner access');
 await assert.rejects(billing.checkout({...a,role:'client'}),/coach account/);
});

test('practice billing accepts restricted keys only in the explicitly selected mode',()=>{
 const make=(key,mode='test')=>createPracticeBilling({db:{},origin:'https://example.test',key,mode,priceId:'price_fixture',webhookSecret:'whsec_fixture',stripeClient:{}});
 assert.equal(make('rk_test_fictional').mode,'test');
 assert.equal(make('sk_test_fictional').mode,'test');
 assert.equal(make('rk_live_fictional','live').mode,'live');
 for(const key of ['rk_live_fictional','sk_live_fictional','pk_test_fictional','invalid'])assert.throws(()=>make(key),/matching Stripe billing configuration/);
 assert.throws(()=>make('rk_test_fictional','live'),/matching Stripe billing configuration/);
});

test('sandbox access fails closed without exposing account data or creating billing sessions',async()=>{
 let calls=0;
 const db={query:async()=>{calls++;return {rows:[]}}};
 const actor={id:'ordinary-coach',role:'coach'};
 const billing=createPracticeBilling({db,origin:'https://example.test',key:'rk_test_fixture',priceId:'price_fixture',webhookSecret:'whsec_fixture',stripeClient:{}});
 assert.deepEqual(await billing.status(actor),{status:'unavailable',active:false,mode:'test',available:false});
 await assert.rejects(billing.checkout(actor),e=>e.status===403);
 await assert.rejects(billing.portal(actor),e=>e.status===403);
 assert.equal(calls,0);
 const live=createPracticeBilling({db,origin:'https://example.test',key:'rk_live_fixture',mode:'live',priceId:'price_fixture',webhookSecret:'whsec_fixture',stripeClient:{}});
 assert.deepEqual(await live.status(actor),{status:'none',active:false,mode:'live',available:true});
 assert.equal(calls,1);
});
test('sandbox webhook cannot grant a non-designated account practice access',async()=>{
 const real=new Stripe('sk_test_fictional'),secret='whsec_fixture';let reads=0,grants=0;
 const db={transaction:work=>work({query:async sql=>{
  if(sql.startsWith('INSERT INTO coaching_network.practice_billing_events'))return {rows:[{event_id:'evt_other'}]};
  if(sql.startsWith('SELECT * FROM coaching_network.practice_billing'))return {rows:[{owner_id:'ordinary-coach',customer_id:'cus_other'}]};
  grants++;return {rows:[]};
 }})};
 const billing=createPracticeBilling({db,origin:'https://example.test',key:'rk_test_fixture',priceId:'price_fixture',webhookSecret:secret,testOwnerIds:['fixture-coach'],stripeClient:{webhooks:real.webhooks,subscriptions:{retrieve:async()=>{reads++;}}}});
 const payload=JSON.stringify({id:'evt_other',type:'customer.subscription.created',livemode:false,data:{object:{id:'sub_other',customer:'cus_other'}}});
 await billing.webhook(Buffer.from(payload),real.webhooks.generateTestHeaderString({payload,secret}));
 assert.equal(reads,0);assert.equal(grants,0);
});
