import {createAdaptiveGemini} from './gemini.mjs';
import {createAdaptiveStore} from './store.mjs';
export function createAdaptiveWorker({store,generate,onError=()=>{}}){
 let busy=false;return {async tick(){if(busy)return {busy:true};busy=true;try{const job=await store.claim();if(!job)return {generated:false};try{return {generated:await store.complete(job,await generate(job.context))};}catch(e){onError(e);await store.fail(job,e.code);return {generated:false};}}finally{busy=false;}}};
}
export function createAdaptiveService({pool,apiKey,model,fetchImpl=fetch,store=createAdaptiveStore(pool)}={}){
 const generate=createAdaptiveGemini({apiKey,model,fetchImpl}),worker=createAdaptiveWorker({store,generate,onError:e=>console.error('CI_ADAPTIVE_PROVIDER '+JSON.stringify({code:['gemini-unavailable','invalid-guidance','guidance-incomplete'].includes(e.code)?e.code:'generation-failed',...(Number.isInteger(e.httpStatus)?{httpStatus:e.httpStatus}:{}),...(['timeout','transport'].includes(e.transport)?{transport:e.transport}:{})}))});
 let timer,running,stopping=false;
 return {store,ready:true,model,worker,start(){if(timer)return;stopping=false;const tick=()=>{if(stopping||running)return;running=worker.tick().catch(()=>{}).finally(()=>running=null);};timer=setInterval(tick,3000);timer.unref();tick();},async stop(){stopping=true;clearInterval(timer);timer=null;if(running)await running;}};
}
