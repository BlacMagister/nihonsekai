import test from 'node:test';
import assert from 'node:assert/strict';
import {studyDay,addStudy,recentStudy} from '../src/study-activity.mjs';
test('WIB day boundary and retained rolling statistics',()=>{
 assert.equal(studyDay(61200),1);assert.equal(studyDay(61199),0);
 let r=addStudy([],61200,3,4);r=addStudy(r,61201,7,10);assert.deepEqual(r,[{day:1,quizzes:2,answers:14,correct:10}]);
 assert.deepEqual(recentStudy(r,61200+30*86400),[]);
});
