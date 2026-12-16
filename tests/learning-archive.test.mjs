import test from 'node:test';import assert from 'node:assert/strict';
import {validateLearningArchive,LEARNING_FORMAT,fetchLearningArchive} from '../public/learning-archive.mjs';
import {createRecoveryKey,sealArchive,openArchive} from '../public/admin-recovery-key.mjs';
const customer={email:'a@example.invalid',name:'Test',best:70,banned:false,expiresAt:null,username:'test_user',points:1234,pointsAt:1,scoreAt:2,progress:'{"hard":["kanji:1"],"legacy":true}'};
test('learning archive retains all requested fields and can be decrypted',async()=>{
 const full=await fetchLearningArchive(async()=>Response.json({archiveVersion:1,pointsEnabled:true,customers:[customer],nextCursor:null}));
 assert.equal(full.format,LEARNING_FORMAT);assert.deepEqual(full.customers,[customer]);
 const key=await createRecoveryKey(),sealed=await sealArchive(full,key);assert.deepEqual(validateLearningArchive(await openArchive(JSON.parse(sealed),key)),full);
 assert.throws(()=>validateLearningArchive({...full,customers:[customer,customer]}));
 assert.throws(()=>validateLearningArchive({...full,customers:[{...customer,sid:'excluded'}]}));
});
