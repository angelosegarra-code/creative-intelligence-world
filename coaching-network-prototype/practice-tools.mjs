import {fail,token,email} from './identity.mjs';
const eligible = a => a && a.role === 'coach' && !a.suspended && ['professional','partner'].includes(a.tier);
const cleanName = v => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 100 && !/[\u0000-\u001f<>]/.test(v) ? v.trim() : fail(400,'Enter a name of 2–100 characters');
const iso = v => {
 if(typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v))fail(400,'Use a UTC date and time');
 const d=new Date(v); if(!Number.isFinite(+d) || +d<=Date.now() || +d>Date.now()+180*86400000 || d.getUTCMinutes()%30 || d.getUTCSeconds() || d.getUTCMilliseconds())fail(400,'Choose a future half-hour slot within 180 days');
 return d.toISOString();
};
export function practiceTools(db,{publicNetwork=false}={}){
 const requireCoach=a=>{if(!eligible(a))fail(403,'Professional practice access is not enabled for this account')};
 const ownerFor=async slug=>{
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>80)fail(404,'Practice not found');
  const consent=publicNetwork?" AND EXISTS(SELECT 1 FROM coaching_network.review_events e WHERE e.owner_id=p.owner_id AND e.actor_id=p.owner_id AND e.action='submit_public' AND e.revision=p.published_revision)":"";
  const r=await db.query("SELECT p.owner_id FROM coaching_network.published_profiles p JOIN coaching_network.memberships m ON m.owner_id=p.owner_id JOIN users u ON u.id=p.owner_id WHERE p.slug=$1 AND m.tier IN ('professional','partner') AND NOT m.suspended AND u.role='coach'"+consent,[slug]);
  return r.rows[0]?.owner_id || fail(404,'Practice booking is not available');
 };
 return {
  async publicSlots(slug){const owner=await ownerFor(slug);return (await db.query("SELECT id,starts_at FROM coaching_network.practice_slots WHERE owner_id=$1 AND state='open' AND starts_at>now() ORDER BY starts_at LIMIT 100",[owner])).rows},
  async book(slug,b,{remindersEnabled=false}={}){
   const owner=await ownerFor(slug),name=cleanName(b.name),address=email(b.email);
   if(b.remind===true&&!remindersEnabled)fail(400,'Email reminders are not available');
   if(b.consent!==true || typeof b.slot!=='string' || !/^[a-f0-9]{48}$/.test(b.slot))fail(400,'Select a slot and consent to sharing your contact details');
   const id=token();
   await db.transaction(async c=>{
    const r=await c.query("UPDATE coaching_network.practice_slots SET state='booked' WHERE id=$1 AND owner_id=$2 AND state='open' AND starts_at>now() RETURNING id",[b.slot,owner]);
    if(!r.rows.length)fail(409,'That time is no longer available. Choose another.');
    await c.query('INSERT INTO coaching_network.practice_bookings(id,owner_id,slot_id,client_name,client_email,reminder_state) VALUES($1,$2,$3,$4,$5,$6)',[id,owner,b.slot,name,address,b.remind===true?'pending':'none']);
   });return {ok:true,calendarToken:id};
  },
  async calendar(id){
   if(!/^[a-f0-9]{48}$/.test(id))fail(404,'Calendar event not found');
   const r=await db.query("SELECT s.starts_at FROM coaching_network.practice_bookings b JOIN coaching_network.practice_slots s ON s.id=b.slot_id JOIN coaching_network.memberships m ON m.owner_id=b.owner_id WHERE b.id=$1 AND b.status='booked' AND NOT m.suspended AND m.tier IN ('professional','partner')",[id]);
   if(!r.rows.length)fail(404,'Calendar event not found');
   const start=new Date(r.rows[0].starts_at),stamp=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
   return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Creative Intelligence World//Practice Booking//EN','BEGIN:VEVENT','UID:'+id+'@creativeintelligence.world','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(start),'DTEND:'+stamp(new Date(+start+1800000)),'SUMMARY:Coaching session','BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY','DESCRIPTION:Coaching session reminder','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
  },
  async dashboard(a){requireCoach(a);const slots=(await db.query("SELECT id,starts_at,state FROM coaching_network.practice_slots WHERE owner_id=$1 ORDER BY starts_at DESC LIMIT 200",[a.id])).rows;
   const bookings=(await db.query("SELECT b.id,b.client_name,b.client_email,b.status,b.payment_status,s.starts_at FROM coaching_network.practice_bookings b JOIN coaching_network.practice_slots s ON s.id=b.slot_id WHERE b.owner_id=$1 ORDER BY s.starts_at DESC LIMIT 500",[a.id])).rows;
   const profile=(await db.query('SELECT slug FROM coaching_network.published_profiles WHERE owner_id=$1',[a.id])).rows[0];
   return {slots,bookings,slug:profile?.slug||null};
  },
  async addSlot(a,b){requireCoach(a);const starts=iso(b.startsAt);const id=token();const r=await db.query("INSERT INTO coaching_network.practice_slots(id,owner_id,starts_at) VALUES($1,$2,$3) ON CONFLICT(owner_id,starts_at) DO UPDATE SET state='open' WHERE coaching_network.practice_slots.state='closed' RETURNING id",[id,a.id,starts]);if(!r.rows.length)fail(409,'This time already exists');return {id:r.rows[0].id}},
  async closeSlot(a,id){requireCoach(a);const r=await db.query("UPDATE coaching_network.practice_slots SET state='closed' WHERE id=$1 AND owner_id=$2 AND state='open' RETURNING id",[id,a.id]);if(!r.rows.length)fail(404,'Open slot not found');return {ok:true}},
  async updateBooking(a,id,b){requireCoach(a);
   if(!['booked','completed','cancelled'].includes(b.status)||!['unrecorded','unpaid','paid','refunded'].includes(b.paymentStatus))fail(400,'Invalid booking status');
   await db.transaction(async c=>{
    const r=await c.query('SELECT slot_id,status FROM coaching_network.practice_bookings WHERE id=$1 AND owner_id=$2 FOR UPDATE',[id,a.id]);if(!r.rows.length)fail(404,'Booking not found');
    const old=r.rows[0];if(old.status==='cancelled' && b.status!=='cancelled')fail(409,'A cancelled booking cannot be reopened');
    await c.query('UPDATE coaching_network.practice_bookings SET status=$1,payment_status=$2 WHERE id=$3 AND owner_id=$4',[b.status,b.paymentStatus,id,a.id]);
    if(b.status==='cancelled' && old.status!=='cancelled')await c.query("UPDATE coaching_network.practice_slots SET state='open' WHERE id=$1 AND owner_id=$2 AND state='booked'",[old.slot_id,a.id]);
   });return {ok:true};
  }
 };
}

// Only run with an explicitly configured, approved mail relay. A claimed send is
// never retried automatically after an ambiguous response.
export async function dispatchPracticeReminders(db,send){
 if(typeof send!=='function')throw Error('Approved reminder sender required');
 const due=(await db.query("SELECT b.id,b.client_email FROM coaching_network.practice_bookings b JOIN coaching_network.practice_slots s ON s.id=b.slot_id JOIN coaching_network.memberships m ON m.owner_id=b.owner_id WHERE b.status='booked' AND b.reminder_state='pending' AND NOT m.suspended AND m.tier IN ('professional','partner') AND s.starts_at>now() AND s.starts_at<=now()+interval '1 hour' ORDER BY s.starts_at LIMIT 25")).rows;
 let sent=0,unconfirmed=0;
 for(const b of due){
  const claim=await db.query("UPDATE coaching_network.practice_bookings SET reminder_state='sending' WHERE id=$1 AND status='booked' AND reminder_state='pending' RETURNING id",[b.id]);
  if(!claim.rows.length)continue;
  try{await send({to:b.client_email,kind:'practice-reminder',token:b.id});await db.query("UPDATE coaching_network.practice_bookings SET reminder_state='sent' WHERE id=$1",[b.id]);sent++}
  catch{await db.query("UPDATE coaching_network.practice_bookings SET reminder_state='unconfirmed' WHERE id=$1",[b.id]);unconfirmed++}
 }
 return {sent,unconfirmed};
}
