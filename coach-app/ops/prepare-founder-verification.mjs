// For an existing founder account only. Does not grant permissions or change its password.
import {createPostgresPool} from '../postgres-store.mjs';
import {networkStore} from '../ecosystem-server.mjs';
import {createAccountSecurity} from '../account-security.mjs';
import {createAccountMailer} from '../account-mail.mjs';
if(!process.env.CI_FOUNDER_EMAIL||process.argv[2]!=='--send-founder-verification')throw Error('Explicit founder identity required');
const pool=createPostgresPool();try{
 const a=(await pool.query("SELECT id,email FROM users WHERE email=$1 AND role='coach'",[process.env.CI_FOUNDER_EMAIL.trim().toLowerCase()])).rows[0];
 if(!a)throw Error('Founder must first register their own professional account');
 const mail=createAccountMailer();if(!mail)throw Error('Account mail is not configured');
 await pool.query('INSERT INTO coaching_network.account_security(owner_id,verification_required) VALUES($1,false) ON CONFLICT DO NOTHING',[a.id]);
 await createAccountSecurity({db:networkStore(pool),mail}).requestVerification(a);console.log('Founder verification request processed; no privileges changed.');
}finally{await pool.end()}
