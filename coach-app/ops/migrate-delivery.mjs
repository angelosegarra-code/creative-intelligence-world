// Explicit release operation, never run by the ordinary application entry point.
import {readFile} from 'node:fs/promises';
import {createPostgresPool} from '../postgres-store.mjs';
import {pathToFileURL} from 'node:url';
const quote=s=>'"'+s.replaceAll('"','""')+'"';
export async function migrateDelivery(pool,{approval,backupReference,restoreReference}={}){
 if(approval!=='owned-delivery-v1'||typeof backupReference!=='string'||backupReference.length<16||restoreReference!==backupReference)throw Error('Explicit release approval and matching verified export reference required');
 const sql=await Promise.all(['../profile-reports/schema.sql','../adaptive-coach/schema.sql'].map(f=>readFile(new URL(f,import.meta.url),'utf8'))),c=await pool.connect();
 try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='15s'");await c.query('SELECT pg_advisory_xact_lock(184320947,11)');
  const core=(await c.query("SELECT to_regclass('public.users') AS users,to_regclass('public.journey_goals') AS goals,to_regclass('coaching_network.account_security') AS security")).rows[0];if(!core.users||!core.goals||!core.security)throw Error('Existing verified ecosystem schema required');
  const tables=(await c.query("SELECT table_schema,table_name FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema,table_name")).rows;
  const names=tables.map(t=>quote(t.table_schema)+'.'+quote(t.table_name));if(names.length)await c.query('LOCK TABLE '+names.join(',')+' IN SHARE MODE');
  const snapshot=async()=>{const data=[];for(const name of names)data.push((await c.query(`SELECT count(*)::int AS rows,md5(COALESCE(string_agg(row_to_json(t)::text,E'\\n' ORDER BY row_to_json(t)::text),'')) AS fingerprint FROM ${name} t`)).rows[0]);return JSON.stringify(data);};
  const before=await snapshot();for(const part of sql)await c.query(part);if(await snapshot()!==before)throw Error('Original records changed; rolling back delivery migration');
  const check=(await c.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='ci_reports' AND table_name IN ('entitlements','reports','paid_receipts','adaptive_turns')")).rows[0];if(check.n!==4)throw Error('Incomplete delivery schema');await c.query('COMMIT');return {ready:true,originalTables:tables.length,originalRecordsPreserved:true};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const pool=createPostgresPool();try{console.log('CI_DELIVERY_MIGRATION '+JSON.stringify(await migrateDelivery(pool,{approval:process.env.CI_DELIVERY_RELEASE_APPROVED,backupReference:process.env.CI_DELIVERY_BACKUP_REFERENCE,restoreReference:process.env.CI_DELIVERY_RESTORE_VERIFIED})));}catch{console.error('CI_DELIVERY_MIGRATION_FAILED');process.exitCode=1;}finally{await pool.end();}}
