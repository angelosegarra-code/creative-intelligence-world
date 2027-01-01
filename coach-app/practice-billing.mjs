import Stripe from 'stripe';
import {fail} from '../coaching-network-prototype/identity.mjs';
const active=s=>s==='active';
export function createPracticeBilling({db,origin,key,priceId,webhookSecret,mode='test',stripeClient=null,testOwnerIds=[]}){
 if(!['test','live'].includes(mode)||!['sk_'+mode+'_','rk_'+mode+'_'].some(prefix=>key?.startsWith(prefix))||!priceId?.startsWith('price_')||!webhookSecret?.startsWith('whsec_'))throw Error('Explicit matching Stripe billing configuration required');
 const testOwners=new Set(testOwnerIds.filter(id=>typeof id==='string'&&id));
 const testAvailable=actor=>mode!=='test'||testOwners.has(actor?.id);
 const stripe=stripeClient||new Stripe(key),base=origin.replace(/\/$/,'')+'/network/practice-membership';
 async function verifyPrice(){
  const p=await stripe.prices.retrieve(priceId);
  if(p.livemode!==(mode==='live')||!p.active||p.currency!=='usd'||p.unit_amount!==1900||p.recurring?.interval!=='month'||p.recurring?.interval_count!==1)throw Error('Expected active USD 19 monthly price in matching mode');
 }
 async function status(actor){
  if(actor?.role!=='coach'||actor.suspended)fail(403,'Active coach account required');
  if(!testAvailable(actor))return {status:'unavailable',active:false,mode,available:false};
  const b=(await db.query('SELECT subscription_status FROM coaching_network.practice_billing WHERE owner_id=$1',[actor.id])).rows[0];
  return {status:b?.subscription_status||'none',active:active(b?.subscription_status),mode,available:true};
 }
 async function requireVerified(actor){
  if(actor?.role!=='coach'||actor.suspended)fail(403,'Active coach account required');
  if(!testAvailable(actor))fail(403,'Sandbox billing is limited to designated test accounts');
  const v=(await db.query('SELECT verified_at FROM coaching_network.account_security WHERE owner_id=$1',[actor.id])).rows[0];
  if(!v?.verified_at)fail(403,'Verify your email before managing billing');
 }
 async function checkout(actor){
  await requireVerified(actor);
  await verifyPrice();
  const reservation=await db.transaction(async c=>{
   await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['practice-billing:'+actor.id]);
   let row=(await c.query('SELECT * FROM coaching_network.practice_billing WHERE owner_id=$1 FOR UPDATE',[actor.id])).rows[0];
   if(!row&&['professional','partner'].includes(actor.tier))fail(409,'Your account already has practice access');
   if(!row){
    const customer=await stripe.customers.create({email:actor.email,metadata:{ci_practice_owner:actor.id}},{idempotencyKey:'ci-practice-customer-'+actor.id});
    await c.query('INSERT INTO coaching_network.practice_billing(owner_id,customer_id) VALUES($1,$2)',[actor.id,customer.id]);
    row={customer_id:customer.id,subscription_status:'none',checkout_generation:0};
   }
   if(['active','trialing','past_due','unpaid','incomplete','paused'].includes(row.subscription_status))fail(409,'Manage your existing subscription instead');
   if(row.checkout_url&&Number(row.checkout_expires)>Date.now()/1000)return {url:row.checkout_url};
   let generation=Number(row.checkout_generation||0);
   if(row.subscription_id){generation++;await c.query("UPDATE coaching_network.practice_billing SET subscription_id=NULL,subscription_status='none',checkout_id=NULL,checkout_url=NULL,checkout_expires=NULL,checkout_generation=$1 WHERE owner_id=$2",[generation,actor.id]);row.checkout_id=null}
   if(row.checkout_id){generation++;await c.query('UPDATE coaching_network.practice_billing SET checkout_id=NULL,checkout_url=NULL,checkout_expires=NULL,checkout_generation=$1 WHERE owner_id=$2',[generation,actor.id])}
   return {customer:row.customer_id,generation};
  });
  if(reservation.url)return reservation;
  const session=await stripe.checkout.sessions.create({mode:'subscription',integration_identifier:'ci_practice_subscription_mktvrsqa',customer:reservation.customer,line_items:[{price:priceId,quantity:1}],success_url:base+'?checkout=success',cancel_url:base+'?checkout=cancelled',client_reference_id:actor.id,subscription_data:{metadata:{ci_practice_owner:actor.id}}},{idempotencyKey:'ci-practice-checkout-'+actor.id+'-'+reservation.generation});
  if(!session.url||session.livemode!==(mode==='live'))throw Error('Unexpected checkout mode');
  await db.query('UPDATE coaching_network.practice_billing SET checkout_id=$1,checkout_url=$2,checkout_expires=$3,updated_at=now() WHERE owner_id=$4 AND checkout_generation=$5 AND subscription_id IS NULL',[session.id,session.url,session.expires_at,actor.id,reservation.generation]);
  return {url:session.url};
 }
 async function portal(actor){
  await requireVerified(actor);
  const row=(await db.query('SELECT customer_id FROM coaching_network.practice_billing WHERE owner_id=$1',[actor.id])).rows[0];
  if(!row)fail(404,'No subscription account found');
  const session=await stripe.billingPortal.sessions.create({customer:row.customer_id,return_url:base});
  return {url:session.url};
 }
 async function webhook(raw,signature){
  let event;try{event=stripe.webhooks.constructEvent(raw,signature,webhookSecret)}catch{fail(400,'Invalid webhook signature')}
  if(event.livemode!==(mode==='live'))fail(400,'Wrong Stripe mode');
  if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','customer.subscription.paused','customer.subscription.resumed'].includes(event.type))return {received:true};
  const id=event.data.object.id;
  await db.transaction(async c=>{
   const seen=await c.query('INSERT INTO coaching_network.practice_billing_events(event_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING event_id',[event.id]);
   if(!seen.rows.length)return;
   // Fetch current state under a customer lock, so older events cannot overwrite newer state.
   const customer=typeof event.data.object.customer==='string'?event.data.object.customer:event.data.object.customer?.id;
   const row=(await c.query('SELECT * FROM coaching_network.practice_billing WHERE customer_id=$1 FOR UPDATE',[customer])).rows[0];
   if(!row||!testAvailable({id:row.owner_id}))return;
   const sub=await stripe.subscriptions.retrieve(id);
   const subCustomer=typeof sub.customer==='string'?sub.customer:sub.customer?.id;
   if(sub.livemode!==(mode==='live')||subCustomer!==row.customer_id||sub.metadata?.ci_practice_owner!==row.owner_id||!sub.items?.data?.some(i=>i.price?.id===priceId))throw Error('Subscription does not match practice billing');
   if(!row.subscription_id && ['canceled','incomplete_expired'].includes(sub.status))return;
   // Ignore a stale event for a previously replaced subscription.
   if(row.subscription_id&&row.subscription_id!==id&&row.subscription_status==='active')return;
   const wasGranted=row.granted_tier;
   let granted=wasGranted;
   if(active(sub.status)){
    const r=await c.query("UPDATE coaching_network.memberships SET tier='professional' WHERE owner_id=$1 AND tier='directory' RETURNING owner_id",[row.owner_id]);
    granted=wasGranted||!!r.rows.length;
   }else if(wasGranted){
    await c.query("UPDATE coaching_network.memberships SET tier='directory' WHERE owner_id=$1 AND tier='professional'",[row.owner_id]);granted=false;
   }
   await c.query('UPDATE coaching_network.practice_billing SET subscription_id=$1,subscription_status=$2,granted_tier=$3,checkout_id=NULL,checkout_url=NULL,checkout_expires=NULL,updated_at=now() WHERE owner_id=$4',[id,sub.status,granted,row.owner_id]);
  });
  return {received:true};
 }
 return {verifyPrice,status,checkout,portal,webhook,mode};
}
export async function handlePracticeWebhook(req,res,billing){
 if(req.method!=='POST')return false;
 let size=0;const chunks=[];
 try{
  for await(const chunk of req){size+=chunk.length;if(size>1048576)fail(413,'Webhook too large');chunks.push(chunk)}
  const result=await billing.webhook(Buffer.concat(chunks),req.headers['stripe-signature']);
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
 }catch(e){res.writeHead(e.status||503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.status?'Invalid webhook':'Webhook processing failed'}))}
 return true;
}
