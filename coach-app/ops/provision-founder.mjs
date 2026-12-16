// Operator-only. Never called by the web application or ordinary startup.
import {createPostgresPool,withTransaction} from '../postgres-store.mjs';
import {fileURLToPath} from 'node:url';
export async function provisionFounder(pool,{email,approved=false}={}){
if(!email||!approved)throw Error('Explicit founder identity and reviewer approval required');
return withTransaction(pool,async c=>{
 const a=(await c.query('SELECT u.id,u.role,s.verified_at FROM users u JOIN coaching_network.account_security s ON s.owner_id=u.id WHERE u.email=$1 FOR UPDATE OF u,s',[email.trim().toLowerCase()])).rows[0];
 if(!a||a.role!=='coach'||!a.verified_at)throw Error('Founder must first create and verify their own professional account');
 await c.query('INSERT INTO coaching_network.memberships(owner_id,reviewer) VALUES($1,true) ON CONFLICT(owner_id) DO UPDATE SET reviewer=true',[a.id]);
 await c.query("INSERT INTO coaching_network.review_events(actor_id,owner_id,revision,action,note) VALUES($1,$1,0,'founder_reviewer_provisioned','Explicit owner-approved operator action; verified email required')",[a.id]);
});}
if(process.argv[1]===fileURLToPath(import.meta.url)){
const pool=createPostgresPool();try{await provisionFounder(pool,{email:process.env.CI_FOUNDER_EMAIL,approved:process.argv[2]==='--grant-verified-founder-reviewer'});console.log('Verified founder reviewer access provisioned; no client permissions changed.')}finally{await pool.end()}}
