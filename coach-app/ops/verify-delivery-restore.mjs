// Local-only restore rehearsal. Never connects to Render or sends customer data.
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {migrateDelivery} from './migrate-delivery.mjs';
const identifier=s=>'"'+s.replaceAll('"','""')+'"';
export async function verifyDeliveryRestore({archive,restoreBinary,port=55473}={}){
 if(!archive||!restoreBinary||!(await stat(archive)).isDirectory()||!(await stat(restoreBinary)).isFile())throw Error('Existing directory-format export and trusted pg_restore binary required');
 const directory=await mkdtemp(join(tmpdir(),'ci-private-restore-')),password=randomBytes(24).toString('hex');
 const database=new EmbeddedPostgres({databaseDir:directory,user:'ci_restore',password,port,persistent:true,autoRehydrateSymlinks:true,postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='],onLog:()=>{},onError:()=>{}});let pool,closing=false;
 try{
  await database.initialise();await database.start();await database.createDatabase('ci_restore_verification');
  await new Promise((accept,reject)=>{const child=spawn(resolve(restoreBinary),['--exit-on-error','--no-owner','--no-acl','--single-transaction','--host=127.0.0.1','--port='+port,'--username=ci_restore','--dbname=ci_restore_verification',resolve(archive)],{env:{...process.env,PGPASSWORD:password},stdio:['ignore','ignore','pipe']});let failed=false;child.stderr.on('data',()=>{failed=true;});child.once('error',()=>reject(Error('Restore client could not start')));child.once('close',code=>code===0?accept():reject(Error('Restore failed; private diagnostics were withheld. Exit '+code+(failed?' with diagnostic output':''))));});
  pool=new pg.Pool({host:'127.0.0.1',port,user:'ci_restore',password,database:'ci_restore_verification',max:2});pool.on('error',e=>{if(!closing)throw e;});
  const tables=(await pool.query("SELECT table_schema,table_name FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema,table_name")).rows;
  const fingerprint=async()=>{const out=[];for(const t of tables){const table=identifier(t.table_schema)+'.'+identifier(t.table_name);const r=(await pool.query(`SELECT count(*)::int AS rows,md5(COALESCE(string_agg(row_to_json(t)::text,E'\\n' ORDER BY row_to_json(t)::text),'')) AS fingerprint FROM ${table} t`)).rows[0];out.push({...t,...r});}return out;};
  const before=await fingerprint();assert.ok(tables.some(t=>t.table_schema==='public'&&t.table_name==='users'),'Existing account table must be restored');
  await migrateDelivery(pool,{approval:'owned-delivery-v1',backupReference:'isolated-local-restore-rehearsal',restoreReference:'isolated-local-restore-rehearsal'});
  const after=await fingerprint();assert.deepEqual(after,before,'Original restored records changed during additive delivery migration');
  // Run both migrations twice to verify the release command can be retried safely.
  await migrateDelivery(pool,{approval:'owned-delivery-v1',backupReference:'isolated-local-restore-rehearsal',restoreReference:'isolated-local-restore-rehearsal'});assert.deepEqual(await fingerprint(),before);
  const added=(await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='ci_reports' ORDER BY table_name")).rows.map(r=>r.table_name);
  assert.deepEqual(added,['adaptive_turns','entitlements','paid_receipts','reports']);
  return {restoreVerified:true,originalTables:tables.length,originalRows:before.reduce((n,t)=>n+t.rows,0),originalRecordsPreserved:true,additiveMigrationRetryVerified:true,deliveryTables:added,productionChanged:false};
 }finally{closing=true;if(pool)await pool.end();await database.stop();await rm(directory,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{console.log(JSON.stringify(await verifyDeliveryRestore({archive:process.argv[2],restoreBinary:process.argv[3]})));}catch{console.error('Local delivery restore verification did not complete. No production connection was used.');process.exitCode=1;}}
