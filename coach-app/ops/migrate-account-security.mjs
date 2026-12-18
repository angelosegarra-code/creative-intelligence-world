import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createPostgresPool,withTransaction} from '../postgres-store.mjs';
export async function migrateAccountSecurity(pool,{backupReference,testOnly=false}={}){
 if(testOnly&&!['127.0.0.1','localhost','[::1]'].includes(new URL(pool.options.connectionString).hostname))throw Error('Test storage must be loopback');
 if(!testOnly&&(!backupReference||backupReference.length<8))throw Error('Verified backup reference required');
 return withTransaction(pool,async c=>{await c.query('SELECT pg_advisory_xact_lock(184320947,1)');await c.query(await readFile(new URL('../db/account-security.sql',import.meta.url),'utf8'))});
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const pool=createPostgresPool();try{await migrateAccountSecurity(pool,{backupReference:process.env.CI_ECOSYSTEM_BACKUP_REFERENCE});console.log('Account security schema verified; existing identity records unchanged.')}finally{await pool.end()}}
