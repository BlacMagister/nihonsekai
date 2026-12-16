import test from 'node:test';
import assert from 'node:assert/strict';
import {createRecoveryKey,validateRecoveryKey,sealArchive,openArchive} from '../public/admin-recovery-key.mjs';
import {roster,validateRoster} from '../public/admin-backup.mjs';
const fixture=roster([{email:'synthetic@example.invalid',name:'Test',best:30,banned:false,expiresAt:1700000000}]);
test('passwordless encrypted archive roundtrip and portable key',async()=>{
 const key=await createRecoveryKey(),portable=await validateRecoveryKey(JSON.parse(JSON.stringify(key)));
 const archive=await sealArchive(fixture,key);
 assert.ok(!archive.includes('synthetic@example.invalid'));assert.ok(!archive.includes(key.key));
 assert.deepEqual(validateRoster(await openArchive(JSON.parse(archive),portable)),fixture);
 assert.notEqual(await sealArchive(fixture,key),archive);
 await assert.rejects(openArchive(JSON.parse(archive),await createRecoveryKey()));
 const changed=JSON.parse(archive);changed.data=(changed.data[0]==='A'?'B':'A')+changed.data.slice(1);
 await assert.rejects(openArchive(changed,key));await assert.rejects(validateRecoveryKey({...key,id:'0'.repeat(64)}));
});
