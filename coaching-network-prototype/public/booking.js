'use strict';
const base=document.documentElement.dataset.networkBase||'',slug=location.pathname.split('/').filter(Boolean).at(-1),$=id=>document.getElementById(id);
const message=t=>{$('status').textContent=t};
async function load(){
 const r=await fetch(base+'/booking-api/'+encodeURIComponent(slug),{credentials:'omit'}),d=await r.json();if(!r.ok)throw Error(d.error||'Booking unavailable');
 $('reminder-choice').hidden=!d.remindersAvailable;
 $('slot').replaceChildren();for(const s of d.slots){const o=document.createElement('option');o.value=s.id;o.textContent=new Date(s.starts_at).toLocaleString(undefined,{dateStyle:'full',timeStyle:'short'});$('slot').append(o)}
 $('book-form').querySelector('button').disabled=!d.slots.length;if(!d.slots.length)message('No times are available right now.');
}
$('book-form').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;
 try{const r=await fetch(base+'/booking-api/'+encodeURIComponent(slug),{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot:$('slot').value,name:$('name').value,email:$('email').value,consent:$('consent').checked,remind:$('remind').checked})});const d=await r.json();if(!r.ok)throw Error(d.error||'Booking failed');$('book-form').hidden=true;message('Your time is reserved. Add it to your calendar for a reminder.');const a=document.createElement('a');a.href=base+'/calendar/'+d.calendarToken+'.ics';a.textContent='Add to calendar';$('status').after(a)}catch(err){message(err.message);try{await load()}catch{} } 
};
load().catch(e=>{message(e.message);$('book-form').hidden=true});
