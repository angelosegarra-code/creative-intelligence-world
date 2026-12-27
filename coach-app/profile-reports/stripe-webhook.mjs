import Stripe from 'stripe';
import {ReportError} from './model.mjs';

export function createStripeWebhookHandler({store,secretKey,signingSecret,allowedPaymentLinks=[],live=true}={}){
 if(!store||!secretKey||!signingSecret||!allowedPaymentLinks.length)throw Error('Stripe webhook configuration required');
 const stripeClient=new Stripe(secretKey,{maxNetworkRetries:1,timeout:15000});
 const reply=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
 return async(req,res)=>{
  if(new URL(req.url,'https://ci.invalid').pathname!=='/api/profile-reports/stripe-webhook')return false;
  if(req.method!=='POST'){reply(res,405,{error:'method-not-allowed'});return true;}
  if(req.headers['content-type']?.split(';')[0]!=='application/json'){reply(res,415,{error:'json-required'});return true;}
  let event;
  try{
   if(Number(req.headers['content-length'])>262144){reply(res,413,{error:'event-too-large'});return true;}
   let size=0,parts=[];for await(const part of req){size+=part.length;if(size>262144){reply(res,413,{error:'event-too-large'});return true;}parts.push(part);}
   // Official SDK verifies the original bytes and timestamp before parsing.
   event=stripeClient.webhooks.constructEvent(Buffer.concat(parts),req.headers['stripe-signature'],signingSecret,300);
  }catch{reply(res,400,{error:'invalid-stripe-event'});return true;}
  // This service accepts events from its own account, never Connect accounts.
  if(event.account||event.livemode!==live||!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
   reply(res,200,{received:true});return true;
  }
  const session=event.data?.object;
  if(session?.object!=='checkout.session'||session.livemode!==live||session.mode!=='payment'||session.status!=='complete'||session.payment_status!=='paid'||!allowedPaymentLinks.includes(session.payment_link)){
   reply(res,200,{received:true});return true;
  }
  try{
   await store.recordPayment({receiptId:session.id,email:session.customer_details?.email||session.customer_email,paymentLink:session.payment_link});
   // Only acknowledge after durable storage; database failures trigger Stripe retry.
   reply(res,200,{received:true});
  }catch(e){reply(res,e instanceof ReportError?e.status:503,{error:'payment-recording-unavailable'});}
  return true;
 };
}
