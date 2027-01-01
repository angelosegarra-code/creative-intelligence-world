import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import Stripe from 'stripe';
import {createPostgresPool} from './postgres-store.mjs';
import {migrateEcosystem} from './ops/migrate-ecosystem.mjs';
import {migrateAccountSecurity} from './ops/migrate-account-security.mjs';
import {migratePractice} from './ops/migrate-practice.mjs';
import {networkStore} from './ecosystem-server.mjs';
import {practiceTools,dispatchPracticeReminders} from '../coaching-network-prototype/practice-tools.mjs';
import {createPracticeBilling} from './practice-billing.mjs';
const url=process.env.CI_ECOSYSTEM_TEST_DATABASE_URL;
test('PostgreSQL practice tools and subscription entitlement isolation',{skip:!url,timeout:60000},async()=>{
 assert.equal(new URL(url).hostname,'127.0.0.1');assert.match(new URL(url).pathname,/ci_network_test/);
 const pool=createPostgresPool({connectionString:url}),db=networkStore(pool),nonce=randomBytes(10).toString('hex');
 try{
  await migrateEcosystem(pool,{testOnly:true});await migrateAccountSecurity(pool,{testOnly:true});
  await assert.rejects(migratePractice(pool,{backupReference:'test-backup',expectedDatabase:'wrong_database',testOnly:true}),/does not match/);
  await migratePractice(pool,{backupReference:'test-backup',expectedDatabase:new URL(url).pathname.slice(1),testOnly:true});
  const id='coach_'+nonce,other='other_'+nonce;
  for(const owner of [id,other]){
   await pool.query("INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,'coach','salt','hash')",[owner,owner+'@example.test']);
   await pool.query("INSERT INTO coaching_network.memberships(owner_id) VALUES($1)",[owner]);
   await pool.query("INSERT INTO coaching_network.account_security(owner_id,verified_at) VALUES($1,now())",[owner]);
  }
  const stripe=new Stripe('sk_test_fictional'),secret='whsec_fictional';
  const sub={id:'sub_'+nonce,customer:'cus_'+nonce,livemode:false,status:'active',metadata:{ci_practice_owner:id},items:{data:[{price:{id:'price_test'}}]}};
  const fake={webhooks:stripe.webhooks,prices:{retrieve:async()=>({livemode:false,active:true,currency:'usd',unit_amount:1900,recurring:{interval:'month',interval_count:1}})},customers:{create:async()=>({id:sub.customer})},checkout:{sessions:{create:async()=>({id:'cs_'+nonce,url:'https://checkout.stripe.com/test',livemode:false,expires_at:Math.floor(Date.now()/1000)+3600})}},subscriptions:{retrieve:async()=>sub}};
  const bill=createPracticeBilling({db,origin:'https://example.test',key:'sk_test_fictional',priceId:'price_test',webhookSecret:secret,stripeClient:fake});
  const actor={id,email:id+'@example.test',role:'coach',tier:'directory'};
  await bill.checkout(actor);
  const raw=JSON.stringify({id:'evt_'+nonce,type:'customer.subscription.updated',livemode:false,data:{object:sub}});
  const sig=stripe.webhooks.generateTestHeaderString({payload:raw,secret});await bill.webhook(Buffer.from(raw),sig);
  const tools=practiceTools(db),professional={...actor,tier:'professional'};
  const slug='coach-'+nonce;
  await pool.query("INSERT INTO coaching_network.profiles(owner_id,slug,draft,state) VALUES($1,$2,'{}','approved')",[id,slug]);
  await pool.query("INSERT INTO coaching_network.published_profiles(slug,owner_id,data,published_revision) VALUES($1,$2,'{}',1)",[slug,id]);
  const start=new Date(Math.ceil((Date.now()+60000)/1800000)*1800000).toISOString();
  const slot=await tools.addSlot(professional,{startsAt:start});
  const attempts=await Promise.allSettled([1,2].map(()=>tools.book(slug,{slot:slot.id,name:'Fictional Client',email:'client@example.test',consent:true,remind:true},{remindersEnabled:true})));
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  await assert.rejects(tools.dashboard({id:other,role:'coach',tier:'directory'}),/not enabled/);
  const sent=[];await dispatchPracticeReminders(db,async m=>{sent.push(m)});assert.equal(sent.filter(x=>x.to==='client@example.test').length,1);
  sub.status='canceled';const cancel=JSON.stringify({id:'evt_cancel_'+nonce,type:'customer.subscription.deleted',livemode:false,data:{object:sub}});
  await bill.webhook(Buffer.from(cancel),stripe.webhooks.generateTestHeaderString({payload:cancel,secret}));
  assert.equal((await pool.query('SELECT tier FROM coaching_network.memberships WHERE owner_id=$1',[id])).rows[0].tier,'directory');
 }finally{await pool.end()}
});
