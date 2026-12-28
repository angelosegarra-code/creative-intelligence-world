import {randomBytes,createHash} from 'node:crypto';
const sha=t=>createHash('sha256').update(t).digest('hex');
export function createAccountSecurity({db,mail,now=Date.now}){
 if(!mail)throw Error('Verified account email delivery must be configured');
 return {
  async recordRegistration(c,id){await c.query('INSERT INTO coaching_network.account_security(owner_id) VALUES($1) ON CONFLICT DO NOTHING',[id])},
  async mayLogin(id){const a=(await db.query('SELECT verification_required,verified_at FROM coaching_network.account_security WHERE owner_id=$1',[id])).rows[0];return !a||!a.verification_required||!!a.verified_at},
  async requestVerification({id,email}){
   const token=randomBytes(24).toString('hex');
   const r=await db.query(`UPDATE coaching_network.account_security SET token_hash=$2,token_expires_at=$3,last_requested_at=$4 WHERE owner_id=$1 AND verified_at IS NULL AND (last_requested_at IS NULL OR last_requested_at<$5) RETURNING owner_id`,[id,sha(token),now()+1800000,now(),now()-60000]);
   if(r.rows.length)await mail({to:email,kind:'verify',token});
   return {ok:true,message:'If verification is needed, an email has been sent. Please check your inbox.'};
  },
  async resend(email){const a=(await db.query('SELECT id,email FROM users WHERE email=$1',[String(email||'').trim().toLowerCase()])).rows[0];if(a){await db.query('INSERT INTO coaching_network.account_security(owner_id,verification_required) VALUES($1,false) ON CONFLICT(owner_id) DO NOTHING',[a.id]);return this.requestVerification(a)}return {ok:true,message:'If verification is needed, an email has been sent. Please check your inbox.'}},
  async verify(token){
   if(!/^[a-f0-9]{48}$/.test(token||''))return false;
   const r=await db.query('UPDATE coaching_network.account_security SET verified_at=CURRENT_TIMESTAMP,token_hash=NULL,token_expires_at=NULL WHERE token_hash=$1 AND token_expires_at>$2 AND verified_at IS NULL RETURNING owner_id',[sha(token),now()]);return !!r.rows.length;
  }
 };
}

