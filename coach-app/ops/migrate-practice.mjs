import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createPostgresPool,withTransaction} from '../postgres-store.mjs';
export async function migratePractice(pool,{backupReference,expectedDatabase,testOnly=false}={}){
 if(typeof backupReference!=='string'||backupReference.trim().length<8||!expectedDatabase)throw Error('Verified backup reference and exact database name required');
 if(testOnly&&!['127.0.0.1','localhost','[::1]'].includes(new URL(pool.options.connectionString).hostname))throw Error('Test migration must use loopback');
 const files=['../../coaching-network-prototype/practice-tools.sql','../db/practice-billing.sql'];
 const scripts=await Promise.all(files.map(f=>readFile(new URL(f,import.meta.url),'utf8')));
 return withTransaction(pool,async c=>{
  const name=(await c.query('SELECT current_database() AS name')).rows[0].name;
  if(name!==expectedDatabase)throw Error('Database name does not match approved target');
  await c.query('SELECT pg_advisory_xact_lock(184320947, 4)');
  const ready=(await c.query("SELECT to_regclass('coaching_network.memberships') AS memberships,to_regclass('coaching_network.account_security') AS security")).rows[0];
  if(!ready.memberships||!ready.security)throw Error('Existing verified ecosystem schema required');
  for(const sql of scripts)await c.query(sql.replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,''));
  return {ok:true,database:name};
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const pool=createPostgresPool();try{await migratePractice(pool,{backupReference:process.env.CI_PRACTICE_BACKUP_REFERENCE,expectedDatabase:process.env.CI_PRACTICE_DB_NAME});console.log('Practice schema migrated on verified target.')}finally{await pool.end()}
}
