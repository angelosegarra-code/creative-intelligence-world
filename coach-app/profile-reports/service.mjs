import {createStripeWebhookHandler} from './stripe-webhook.mjs';
import {createReportStore} from './store.mjs';
import {createGeminiGenerator,createStripeReceiptVerifier,createNotificationWorker} from './providers.mjs';
import {generateCuratedReport} from './curated.mjs';
export function createOwnedReportService({pool,origin,method='curated',apiKey,model,sendAccountMail=null,stripeKey=null,stripeWebhookSecret=null,paymentLinks=[],live=true,onWorkerError=()=>{},fetchImpl=fetch}={}){
 if(stripeKey&&!stripeWebhookSecret)throw Error('Signed Stripe webhook required before payment activation');
 const store=createReportStore(pool);
 if(!['curated','gemini'].includes(method))throw Error('Unknown report method');
 const generate=method==='curated'?generateCuratedReport:createGeminiGenerator({apiKey,model,fetchImpl});
 const notify=sendAccountMail?async({to,reportUrl,idempotencyKey})=>{
  const url=new URL(reportUrl),id=new URLSearchParams(url.hash.slice(1)).get('report');
  if(url.origin!==new URL(origin).origin||url.pathname!=='/profile-reports/'||!id||idempotencyKey!=='ci-report-'+id)throw Error('Invalid report notification');
  const compact=id.replaceAll('-','');if(!/^[a-f0-9]{32}$/.test(compact))throw Error('Invalid report id');
  return sendAccountMail({to,kind:'report-ready',token:compact+'0'.repeat(16)});
 }:null;
 const worker=createNotificationWorker({store,generate,notify,origin});
 let timer=null,stopping=false,running=null;
 return {store,method,ready:true,stripeWebhookHandler:stripeKey?createStripeWebhookHandler({store,secretKey:stripeKey,signingSecret:stripeWebhookSecret,allowedPaymentLinks:paymentLinks,live}):null,verifyReceipt:stripeKey?createStripeReceiptVerifier({secretKey:stripeKey,allowedPaymentLinks:paymentLinks,live,fetchImpl}):null,
  start(){if(timer)return;stopping=false;const tick=()=>{if(stopping||running)return;running=worker.tick().catch(()=>onWorkerError('report-worker-unavailable')).finally(()=>{running=null;});};timer=setInterval(tick,5000);timer.unref();tick();},
  async stop(){stopping=true;clearInterval(timer);timer=null;if(running)await running;},worker
 };
}
