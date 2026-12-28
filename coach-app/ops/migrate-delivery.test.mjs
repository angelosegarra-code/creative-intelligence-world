import test from 'node:test';
import assert from 'node:assert/strict';
import {migrateDelivery} from './migrate-delivery.mjs';
test('delivery migration rejects missing or mismatched restore approval before any connection',async()=>{let connections=0;const pool={connect(){connections++;throw Error('must not connect');}};for(const config of [{},{approval:'owned-delivery-v1',backupReference:'verified-export-20261228'},{approval:'owned-delivery-v1',backupReference:'verified-export-20261228',restoreReference:'a-different-export'}])await assert.rejects(migrateDelivery(pool,config),/matching verified export/);assert.equal(connections,0);});
