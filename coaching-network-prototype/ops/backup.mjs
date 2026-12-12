// Isolated development only. Production backup uses the reviewed operator runbook.
import {spawn} from 'node:child_process';
import {chmod,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
const [action,file]=process.argv.slice(2),connection=process.env.CI_NETWORK_DATABASE_URL;
if(!['backup','restore'].includes(action)||!file||!connection)throw Error('Usage: CI_NETWORK_DATABASE_URL=<isolated secret> node ops/backup.mjs backup|restore <private dump path>');
const u=new URL(connection),db=u.pathname.slice(1);
if(!/^ci_network_(test|pilot)[a-z0-9_]*$/.test(db))throw Error('Only explicitly isolated network databases are allowed');
if(action==='restore'&&!/^ci_network_test_restore[a-z0-9_]*$/.test(db))throw Error('Restore target must be a new empty ci_network_test_restore database');
const path=resolve(file);
if(action==='backup'){try{await stat(path);throw Error('Refusing to overwrite an existing backup')}catch(e){if(e.code!=='ENOENT')throw e}}
const env={...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGDATABASE:db,PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGSSLMODE:u.searchParams.get('sslmode')||'prefer'};
const args=action==='backup'?['--format=custom','--no-owner','--no-privileges','--file',path]:['--exit-on-error','--no-owner','--no-privileges','--dbname',db,path];
process.umask(0o077);
const child=spawn(action==='backup'?'pg_dump':'pg_restore',args,{env,stdio:['ignore','ignore','ignore']});
child.on('error',()=>{console.error('PostgreSQL backup tools are not available or could not start.');process.exitCode=1});
child.on('close',async code=>{if(code!==0){console.error('Backup or restore failed; inspect the database securely.');process.exitCode=1;return}if(action==='backup')await chmod(path,0o600);console.log(action==='backup'?'Isolated backup created. Verify a restore before relying on it.':'Isolated restore completed. Run integrity and application checks.');});
