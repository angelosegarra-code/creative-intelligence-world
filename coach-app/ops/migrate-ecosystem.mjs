// Additive, transaction-protected migration; no automatic migration during ordinary startup.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createPostgresPool,withTransaction} from '../postgres-store.mjs';
export async function migrateEcosystem(pool,{backupReference,testOnly=false}={}){
 if(!testOnly&&(typeof backupReference!=='string'||backupReference.trim().length<8))throw Error('A verified Render export or backup reference is required');
 if(testOnly){const host=new URL(pool.options.connectionString).hostname;if(!['127.0.0.1','localhost','[::1]'].includes(host))throw Error('Test migration must use loopback storage')}
 const core=await readFile(new URL('../db/postgres-schema.sql',import.meta.url),'utf8');
 const org=await readFile(new URL('../db/organizations.sql',import.meta.url),'utf8');
 const network=await readFile(new URL('../../coaching-network-prototype/schema.sql',import.meta.url),'utf8');
 return withTransaction(pool,async client=>{
  await client.query('SELECT pg_advisory_xact_lock(184320947, 1)');
  const existing=await client.query("SELECT to_regclass('public.users') AS users");
  if(existing.rows[0].users)await client.query('LOCK TABLE users IN SHARE MODE');
  const before=existing.rows[0].users?Number((await client.query('SELECT count(*) AS count FROM users')).rows[0].count):0;
  await client.query(core);await client.query(org);
  // Existing identity tables are owned by Studio. This migration creates only network tables.
  const additive=network.replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'').replace(/^CREATE TABLE IF NOT EXISTS users\(.*$/m,'').replace(/^CREATE TABLE IF NOT EXISTS sessions\(.*$/m,'');
  await client.query(additive);
  const after=Number((await client.query('SELECT count(*) AS count FROM users')).rows[0].count);
  if(before!==after)throw Error('Account count changed during schema migration');
  return {ok:true,existingAccountsPreserved:true};
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const pool=createPostgresPool();try{await migrateEcosystem(pool,{backupReference:process.env.CI_ECOSYSTEM_BACKUP_REFERENCE});console.log('Ecosystem schema verified; existing accounts preserved.')}finally{await pool.end()}
}
