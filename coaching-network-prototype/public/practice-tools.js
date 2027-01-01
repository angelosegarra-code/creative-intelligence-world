'use strict';
const base=document.documentElement.dataset.networkBase||'', $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const date=v=>new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
let csrf='';
async function api(path,body,method=body?'POST':'GET'){
 const r=await fetch(base+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d;
}
const message=t=>{$('status').textContent=t};
async function refresh(){
 const data=await api('/api/practice/dashboard');$('slots').replaceChildren();$('bookings').replaceChildren();$('booking-link').replaceChildren();
 if(data.slug){const a=el('a','Open your public booking page');a.href=base+'/book/'+encodeURIComponent(data.slug);$('booking-link').append(a)}else $('booking-link').textContent='Publish an approved profile to share your booking page.';
 for(const s of data.slots){if(s.state!=='open'||+new Date(s.starts_at)<=Date.now())continue;const li=el('li',date(s.starts_at)+' '),b=el('button','Close time');b.type='button';b.onclick=async()=>{try{await api('/api/practice/slots/'+s.id+'/close',{});await refresh();message('Time closed.')}catch(e){message(e.message)}};li.append(b);$('slots').append(li)}
 if(!$('slots').children.length)$('slots').append(el('li','No open times yet.'));
 for(const b of data.bookings){
  const card=el('div');card.className='booking';card.append(el('strong',b.client_name),el('p',b.client_email+' · '+date(b.starts_at)));
  const label=el('label','Session status'),status=el('select');for(const v of ['booked','completed','cancelled']){const o=el('option',v);o.value=v;status.append(o)}status.value=b.status;if(b.status==='cancelled')status.disabled=true;label.append(status);
  const pl=el('label','Payment status'),pay=el('select');for(const v of ['unrecorded','unpaid','paid','refunded']){const o=el('option',v);o.value=v;pay.append(o)}pay.value=b.payment_status;pl.append(pay);
  const save=el('button','Save status');save.onclick=async()=>{try{await api('/api/practice/bookings/'+b.id,{status:status.value,paymentStatus:pay.value},'PUT');await refresh();message('Booking updated.')}catch(e){message(e.message)}};
  card.append(label,pl,save);$('bookings').append(card);
 }
 if(!$('bookings').children.length)$('bookings').append(el('p','No bookings yet.'));
}
$('slot-form').onsubmit=async e=>{e.preventDefault();try{const d=new Date($('start').value);if(!Number.isFinite(+d))throw Error('Choose a valid time');await api('/api/practice/slots',{startsAt:d.toISOString()});$('slot-form').reset();await refresh();message('Available time added.')}catch(err){message(err.message)}};
(async()=>{try{const me=await api('/api/me');csrf=me.csrf;await refresh();$('tools').hidden=false;message('')}catch(e){$('signin').hidden=!!csrf;message(e.message)}})();
