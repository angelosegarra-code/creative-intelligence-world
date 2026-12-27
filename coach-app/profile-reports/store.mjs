import {randomUUID,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {ReportError,PROMPT_VERSION,validateAnswers,validateResult} from './model.mjs';
export async function installReportSchema(pool,{testOnly=false,backupReference}={}){
 if(!testOnly&&!backupReference)throw Error('Verified backup reference required');
 if(testOnly){const {rows}=await pool.query('SELECT current_database() AS name,host(inet_server_addr()) AS host');if(!/^ci_reports_test$/.test(rows[0].name)||!['127.0.0.1','::1'].includes(rows[0].host))throw Error('Use isolated local report test database');}
 const client=await pool.connect();try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(184320947,9)');await client.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
const isUuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export function createReportStore(pool,{now=Date.now}={}){
 const query=(sql,args=[])=>pool.query(sql,args);
 const one=async(sql,args)=>(await query(sql,args)).rows[0]||null;
 return {
  async entitled(owner){return !!await one('SELECT 1 FROM ci_reports.entitlements WHERE owner_id=$1',[owner]);},
  async grant(owner,{source,receiptId=null}){
   if(!['stripe','existing-lifetime','pilot'].includes(source)||source==='stripe'&&!receiptId)throw Error('Verified entitlement source required');
   // Trusted server provisioning only: this method is never exposed as a grant API.
   const client=await pool.connect();try{await client.query('BEGIN');if(receiptId){const used=(await client.query('SELECT owner_id FROM ci_reports.entitlements WHERE receipt_id=$1',[receiptId])).rows[0];if(used&&used.owner_id!==owner)throw new ReportError('receipt-already-claimed',409);}
    await client.query('INSERT INTO ci_reports.entitlements(owner_id,source,receipt_id) VALUES($1,$2,$3) ON CONFLICT(owner_id) DO NOTHING',[owner,source,receiptId]);await client.query('COMMIT');
   }catch(e){await client.query('ROLLBACK');if(e.code==='23505')throw new ReportError('receipt-already-claimed',409);throw e;}finally{client.release();}
  },
  async recordPayment({receiptId,email,paymentLink}){
   if(!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(receiptId)||typeof email!=='string'||email.length>254||!email.includes('@')||!/^plink_[A-Za-z0-9]+$/.test(paymentLink))throw new ReportError('invalid-receipt');
   const normalized=email.trim().toLowerCase();
   const result=await query(`INSERT INTO ci_reports.paid_receipts(receipt_id,purchaser_email,payment_link) VALUES($1,$2,$3)
    ON CONFLICT(receipt_id) DO UPDATE SET receipt_id=EXCLUDED.receipt_id
    WHERE ci_reports.paid_receipts.purchaser_email=EXCLUDED.purchaser_email AND ci_reports.paid_receipts.payment_link=EXCLUDED.payment_link RETURNING receipt_id`,[receiptId,normalized,paymentLink]);
   if(!result.rowCount)throw new ReportError('receipt-conflict',409);
  },
  // Called only with the signed-in actor's verified email, never a request-body email.
  async claimPayments(owner,email){
   const client=await pool.connect();try{await client.query('BEGIN');
    const rows=(await client.query('SELECT receipt_id,owner_id FROM ci_reports.paid_receipts WHERE purchaser_email=$1 ORDER BY receipt_id FOR UPDATE',[email.trim().toLowerCase()])).rows;
    for(const r of rows){
     if(r.owner_id&&r.owner_id!==owner)throw new ReportError('receipt-already-claimed',409);
     const prior=(await client.query('SELECT owner_id FROM ci_reports.entitlements WHERE receipt_id=$1',[r.receipt_id])).rows[0];
     if(prior&&prior.owner_id!==owner)throw new ReportError('receipt-already-claimed',409);
     await client.query('UPDATE ci_reports.paid_receipts SET owner_id=$1 WHERE receipt_id=$2',[owner,r.receipt_id]);
     await client.query("INSERT INTO ci_reports.entitlements(owner_id,source,receipt_id) VALUES($1,'stripe',$2) ON CONFLICT(owner_id) DO NOTHING",[owner,r.receipt_id]);
    }
    await client.query('COMMIT');return rows.length;
   }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  },
  async submit(owner,requestId,input){
   if(!isUuid(requestId))throw new ReportError('invalid-request-id');
   const answers=validateAnswers(input),inputHash=createHash('sha256').update(JSON.stringify(answers)).digest('hex');
   const client=await pool.connect();try{
    await client.query('BEGIN');
    const entitlement=(await client.query('SELECT owner_id FROM ci_reports.entitlements WHERE owner_id=$1 FOR UPDATE',[owner])).rows[0];
    if(!entitlement)throw new ReportError('membership-required',403);
    const existing=(await client.query('SELECT id,input_hash FROM ci_reports.reports WHERE owner_id=$1 AND request_id=$2',[owner,requestId])).rows[0];
    if(existing){if(existing.input_hash!==inputHash)throw new ReportError('submission-key-already-used',409);await client.query('COMMIT');return {id:existing.id,duplicate:true};}
    const count=(await client.query("SELECT count(*)::int AS total FROM ci_reports.reports WHERE owner_id=$1 AND created_at > CURRENT_TIMESTAMP-INTERVAL '1 day'",[owner])).rows[0].total;
    if(count>=2)throw new ReportError('daily-report-limit',429);
    const id=randomUUID();await client.query('INSERT INTO ci_reports.reports(id,owner_id,request_id,input_hash,answers,available_at,prompt_version) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,owner,requestId,inputHash,answers,now(),PROMPT_VERSION]);
    await client.query('COMMIT');return {id,duplicate:false};
   }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  },
  async list(owner){return (await query('SELECT id,status,mail_status AS "mailStatus",created_at AS "createdAt" FROM ci_reports.reports WHERE owner_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50',[owner])).rows;},
  async get(owner,id){if(!isUuid(id))return null;return one('SELECT id,status,result,model,prompt_version AS "promptVersion",mail_status AS "mailStatus",created_at AS "createdAt" FROM ci_reports.reports WHERE id=$1 AND owner_id=$2',[id,owner]);},
  async claim(kind){
   const mail=kind==='mail',state=mail?'mail_status':'status',attempts=mail?'mail_attempts':'attempts',available=mail?'mail_available_at':'available_at',lease=mail?'mail_lease_id':'lease_id',until=mail?'mail_lease_until':'lease_until';
   const running=mail?'sending':'generating',id=randomUUID(),time=now();
   // Exhausted abandoned leases become visible for support instead of staying stuck forever.
   await query(`UPDATE ci_reports.reports SET ${state}='needs-attention',${lease}=NULL,${until}=NULL WHERE ${state}=$1 AND ${until}<$2 AND ${attempts}>=5`,[running,time]);
   return one(`WITH candidate AS (SELECT id FROM ci_reports.reports WHERE ${attempts}<5 AND (${state}='queued' AND ${available}<=$1 OR ${state}=$2 AND ${until}<$1) ${mail?"AND status='ready'":''} ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE ci_reports.reports r SET ${state}=$2,${attempts}=${attempts}+1,${lease}=$3,${until}=$1+180000 FROM candidate c WHERE r.id=c.id RETURNING r.*`,[time,running,id]);
  },
  async complete(job,result,model){
   const clean=validateResult(result);
   const changed=await query("UPDATE ci_reports.reports SET result=$1,model=$2,status='ready',mail_status='queued',mail_available_at=$3,lease_id=NULL,lease_until=NULL,error_code=NULL WHERE id=$4 AND lease_id=$5 AND status='generating' AND lease_until>=$3",[clean,model,now(),job.id,job.lease_id]);return changed.rowCount===1;
  },
  async sent(job){const time=now();return (await query("UPDATE ci_reports.reports SET mail_status='sent',mail_lease_id=NULL,mail_lease_until=NULL,mail_error_code=NULL WHERE id=$1 AND mail_lease_id=$2 AND mail_status='sending' AND mail_lease_until>=$3",[job.id,job.mail_lease_id,time])).rowCount===1;},
  async fail(job,kind,code){
   const mail=kind==='mail',state=mail?'mail_status':'status',attempts=mail?job.mail_attempts:job.attempts,lease=mail?'mail_lease_id':'lease_id',until=mail?'mail_lease_until':'lease_until',available=mail?'mail_available_at':'available_at',error=mail?'mail_error_code':'error_code';
   const safeCode=['provider-unavailable','invalid-model-output','mail-unconfirmed','provider-not-configured'].includes(code)?code:'provider-unavailable';
   return (await query(`UPDATE ci_reports.reports SET ${state}=$1,${available}=$2,${error}=$3,${lease}=NULL,${until}=NULL WHERE id=$4 AND ${lease}=$5`,[attempts>=5?'needs-attention':'queued',now()+Math.min(3600000,30000*2**(attempts-1)),safeCode,job.id,mail?job.mail_lease_id:job.lease_id])).rowCount===1;
  },
  async recipient(owner){return one('SELECT email FROM public.users WHERE id=$1',[owner]);},
  async health(){return one("SELECT count(*) FILTER(WHERE status='needs-attention')::int AS generation,count(*) FILTER(WHERE mail_status='needs-attention')::int AS delivery FROM ci_reports.reports");}
 };
}
