import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {readFile} from 'node:fs/promises';
// The production database is NEVER a fallback. PostgreSQL must be explicitly isolated.
export async function openDatabase({directory,connectionString}={}){
 let raw,embedded=!connectionString;
 if(embedded)raw=new PGlite({dataDir:directory,initialMemory:16*1024*1024});
 else {
  const u=new URL(connectionString);
  if(!/^ci_network_(test|pilot)[a-z0-9_]*$/.test(u.pathname.slice(1)))throw Error('Use an explicitly isolated ci_network_test or ci_network_pilot database');
  raw=new pg.Pool({connectionString,max:4,connectionTimeoutMillis:5000});
 }
 let queue=Promise.resolve();
 const execute=(sql,args=[])=>raw.query(sql,args);
 const db={embedded,query(sql,args=[]){const p=queue.then(()=>execute(sql,args));queue=p.catch(()=>{});return p},async transaction(work){
  const run=async()=>{const c=embedded?raw:await raw.connect();try{await c.query('BEGIN');const value=await work({query:(s,a=[])=>c.query(s,a)});await c.query('COMMIT');return value}catch(e){await c.query('ROLLBACK');throw e}finally{if(!embedded)c.release()}};
  const p=queue.then(run,run);queue=p.catch(()=>{});return p;
 },async migrate(){
  const sql=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
  if(embedded)await raw.exec(sql);else {if(process.env.NETWORK_MIGRATE_ISOLATED!=='yes')throw Error('Explicit isolated migration flag required');await raw.query(sql)}
 },async close(){await queue;await (embedded?raw.close():raw.end())}};
 return db;
}
