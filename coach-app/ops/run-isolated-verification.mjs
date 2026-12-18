import EmbeddedPostgres from 'embedded-postgres';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Client} from 'pg';
const base=fileURLToPath(new URL('../',import.meta.url));
const directory=await mkdtemp(join(tmpdir(),'ci-ecosystem-pg-'));
const testPassword=randomBytes(24).toString("hex");
const server=new EmbeddedPostgres({databaseDir:directory,user:'ci_test',password:testPassword,port:55439,persistent:true,autoRehydrateSymlinks:true,postgresFlags:["-c","unix_socket_directories="],onLog:()=>{},onError:m=>console.error(String(m))});
try{
 await server.initialise();await server.start();await server.createDatabase('ci_network_test_integration');
 const client=server.getPgClient();await client.connect();console.log((await client.query('SELECT version()')).rows[0].version);await client.end();
 const url='postgresql://ci_test:'+testPassword+'@127.0.0.1:55439/ci_network_test_integration';
 const env={...process.env,CI_ORGANIZATION_TEST_DATABASE_URL:url,CI_COACH_TEST_POSTGRES_URL:url,CI_ECOSYSTEM_TEST_DATABASE_URL:url};
 const child=spawn(process.execPath,['--test','--test-concurrency=1'],{cwd:base,env,stdio:'inherit'});const [code]=await once(child,'close');process.exitCode=code;

}finally{await server.stop();await rm(directory,{recursive:true,force:true})}
