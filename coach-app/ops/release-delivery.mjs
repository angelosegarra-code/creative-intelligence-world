// Temporary explicit release entry point for existing infrastructure. No new service,
// credentials or network exposure. Ordinary ecosystem startup does not migrate.
import {probeDelivery} from './probe-delivery.mjs';
import {once} from 'node:events';
import {createPostgresPool} from '../postgres-store.mjs';
import {migrateDelivery} from './migrate-delivery.mjs';
import {startEcosystemFromEnvironment} from '../ecosystem-server.mjs';
const pool=createPostgresPool();
try{console.log('CI_DELIVERY_MIGRATION '+JSON.stringify(await migrateDelivery(pool,{approval:process.env.CI_DELIVERY_RELEASE_APPROVED,backupReference:process.env.CI_DELIVERY_BACKUP_REFERENCE,restoreReference:process.env.CI_DELIVERY_RESTORE_VERIFIED})));}catch{console.error('CI_DELIVERY_MIGRATION_FAILED');process.exitCode=1;}finally{await pool.end();}
if(!process.exitCode){const server=await startEcosystemFromEnvironment();if(!server.listening)await once(server,'listening');
 if(process.env.CI_DELIVERY_PROBE_ID){const probePool=createPostgresPool();void probeDelivery({pool:probePool,probeId:process.env.CI_DELIVERY_PROBE_ID,origin:process.env.CI_ECOSYSTEM_ORIGIN,port:Number(process.env.PORT||3100)}).then(result=>console.log('CI_DELIVERY_PROBE '+JSON.stringify(result))).catch(()=>console.error('CI_DELIVERY_PROBE_UNCONFIRMED')).finally(()=>probePool.end());}
}
