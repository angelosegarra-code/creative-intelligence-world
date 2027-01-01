'use strict';
const base=document.documentElement.dataset.networkBase||'', $=id=>document.getElementById(id);
let csrf='';
async function api(path,body){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{})},...(body?{body:'{}'}:{})});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d}
const message=s=>{$('status').textContent=s};
async function openBilling(path){try{$('checkout').disabled=true;$('portal').disabled=true;const d=await api('/api/practice-billing/'+path,true);const u=new URL(d.url);if(u.protocol!=='https:'||!['checkout.stripe.com','billing.stripe.com'].includes(u.hostname))throw Error('Unexpected billing address');location.assign(u.href)}catch(e){message(e.message);$('checkout').disabled=false;$('portal').disabled=false}}
$('checkout').onclick=()=>openBilling('checkout');$('portal').onclick=()=>openBilling('portal');
(async()=>{try{const me=await api('/api/me');csrf=me.csrf;const s=await api('/api/practice-billing/status');if(['professional','partner'].includes(me.membership?.tier)&&s.status==='none'){message('Your account already has practice access.');return}message(s.active?'Professional subscription active.':s.status==='none'?'No subscription yet.':'Subscription status: '+s.status);$('checkout').hidden=s.status!=='none'&&!['canceled','incomplete_expired'].includes(s.status);$('portal').hidden=s.status==='none'}catch(e){$('signin').hidden=false;message(e.message)}})();
