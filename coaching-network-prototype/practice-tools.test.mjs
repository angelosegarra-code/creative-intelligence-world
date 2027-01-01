import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openDatabase} from './db.mjs';
import {createApp} from './server.mjs';
import {scrypt} from './identity.mjs';
import {dispatchPracticeReminders} from './practice-tools.mjs';

test('private professional scheduling, booking, isolation and payment status',async t=>{
 const db=await openDatabase();await db.migrate();
 const migration=await readFile(new URL('./practice-tools.sql',import.meta.url),'utf8');
 for(const sql of migration.split(';').map(s=>s.trim()).filter(Boolean))await db.query(sql);
 const password='Fictional-testing-password-2027',salt='test-salt',hash=Buffer.from(await scrypt(password,salt,64)).toString('hex');
 for(const [id,tier] of [['one','professional'],['two','professional'],['free','directory']]){
  await db.query("INSERT INTO users(id,email,role,password_salt,password_hash) VALUES($1,$2,'coach',$3,$4)",[id,id+'@example.test',salt,hash]);
  await db.query('INSERT INTO coaching_network.memberships(owner_id,tier) VALUES($1,$2)',[id,tier]);
 }
 const server=await createApp({db,demo:false,seedData:false,practiceToolsEnabled:true,practiceRemindersEnabled:true});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(r=>server.close(r));await db.close()});
 function browser(){let cookie='',csrf='';return {async call(path,body,method=body?'POST':'GET'){const r=await fetch(origin+path,{method,headers:{Origin:origin,Cookie:cookie,...(body?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(body?{body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const type=r.headers.get('content-type');return {status:r.status,data:type?.startsWith('application/json')?await r.json():await r.text()}},async login(id){assert.equal((await this.call('/api/auth/login',{email:id+'@example.test',password})).status,200);csrf=(await this.call('/api/me')).data.csrf}}}
 const one=browser(),two=browser(),free=browser(),anon=browser();await one.login('one');await two.login('two');await free.login('free');
 assert.equal((await anon.call('/api/practice/dashboard')).status,401);
 assert.equal((await free.call('/api/practice/dashboard')).status,403);
 const d=new Date(Date.now()+86400000);d.setUTCMinutes(0,0,0);
 const slot=await one.call('/api/practice/slots',{startsAt:d.toISOString()});assert.equal(slot.status,201);
 assert.equal((await two.call('/api/practice/slots/'+slot.data.id+'/close',{})).status,404);
 assert.equal((await one.call('/api/practice/slots',{startsAt:d.toISOString()})).status,409);
 // Public booking requires an approved, published profile.
 assert.equal((await anon.call('/booking-api/one')).status,404);
 await db.query("INSERT INTO coaching_network.profiles(owner_id,slug,draft,state) VALUES('one','one','{}','approved')");
 await db.query("INSERT INTO coaching_network.published_profiles(slug,owner_id,data,published_revision) VALUES('one','one','{}',1)");
 const slots=await anon.call('/booking-api/one');assert.equal(slots.data.slots.length,1);
 assert.equal((await anon.call('/booking-api/one',{slot:slot.data.id,name:'Test Client',email:'client@example.test',consent:false})).status,400);
 const booking={slot:slot.data.id,name:'Test Client',email:'client@example.test',consent:true};
 const attempts=await Promise.all([anon.call('/booking-api/one',booking),anon.call('/booking-api/one',booking)]);
 assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
 const confirmed=attempts.find(x=>x.status===201);const calendar=await anon.call('/calendar/'+confirmed.data.calendarToken+'.ics');assert.equal(calendar.status,200);assert.match(calendar.data,/BEGIN:VALARM/);
 const mine=await one.call('/api/practice/dashboard');assert.equal(mine.data.bookings.length,1);
 assert.equal((await two.call('/api/practice/dashboard')).data.bookings.length,0);
 const id=mine.data.bookings[0].id,update={status:'completed',paymentStatus:'paid'};
 assert.equal((await two.call('/api/practice/bookings/'+id,update,'PUT')).status,404);
 assert.equal((await one.call('/api/practice/bookings/'+id,update,'PUT')).status,200);
 assert.equal((await one.call('/api/practice/dashboard')).data.bookings[0].payment_status,'paid');
 assert.equal((await one.call('/api/practice/bookings/'+id,{status:'cancelled',paymentStatus:'paid'},'PUT')).status,200);
 assert.equal((await anon.call('/booking-api/one')).data.slots.length,1);
 assert.equal((await anon.call('/practice-tools.js')).status,200);
 assert.equal((await anon.call('/book/one')).status,200);
 const soon=new Date(Math.ceil((Date.now()+60000)/1800000)*1800000);
 const soonSlot=await one.call('/api/practice/slots',{startsAt:soon.toISOString()});assert.equal(soonSlot.status,201);
 const opted=await anon.call('/booking-api/one',{slot:soonSlot.data.id,name:'Reminder Client',email:'remind@example.test',consent:true,remind:true});assert.equal(opted.status,201);
 const mails=[];const sender=async m=>{mails.push(m);return {sent:true}};
 assert.deepEqual(await dispatchPracticeReminders(db,sender),{sent:1,unconfirmed:0});
 assert.deepEqual(await dispatchPracticeReminders(db,sender),{sent:0,unconfirmed:0});
 assert.equal(mails[0].to,'remind@example.test');assert.equal(mails[0].kind,'practice-reminder');
 await db.query("UPDATE coaching_network.memberships SET suspended=true WHERE owner_id='one'");
 assert.equal((await one.call('/api/practice/dashboard')).status,403);
 assert.equal((await anon.call('/booking-api/one')).status,404);
});
