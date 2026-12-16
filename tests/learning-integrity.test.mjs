import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProgress,mergeStoredProgress,revision,buildQuiz,publicQuestions,gradeQuiz,activeRanking,adminPage,liveAttempts,findAttempt} from '../src/learning-integrity.mjs';
import {quizData} from '../src/quiz-data.mjs';
const blank=()=>({box:{},streak:0,day:0,best:0,hard:[]});
test('accepts only valid bounded progress snapshots',()=>{
  assert.equal(validateProgress({...blank(),box:{'1':[5,20000]},hard:['kanji:613','verb:102']}),true);
  for(const value of [null,[],{}, {...blank(),best:101},{...blank(),day:-1},{...blank(),streak:2.1},{...blank(),box:{'614':[1,2]}},{...blank(),box:{'1':[6,2]}},{...blank(),box:{'1':[1]}},{...blank(),box:JSON.parse('{"__proto__":[1,2]}')},{...blank(),hard:['kanji:0']},{...blank(),hard:['verb:103']},{...blank(),hard:['kanji:1','kanji:1']},{...blank(),unexpected:true}])assert.equal(validateProgress(value),false);
});
test('preserves unknown legacy fields and refuses corrupt storage',()=>{const raw=JSON.stringify({legacy:{keep:true},...blank()});assert.deepEqual(JSON.parse(mergeStoredProgress(raw,{...blank(),best:50})),{legacy:{keep:true},...blank(),best:50});assert.throws(()=>mergeStoredProgress('null',blank()));assert.throws(()=>mergeStoredProgress('{',blank()));});
test('revision is deterministic and changes with state',async()=>{assert.equal(await revision('one'),await revision('one'));assert.notEqual(await revision('one'),await revision('two'));});
test('quiz validates IDs and modes and server grades all answers',()=>{
 for(const args of [[[1,1],'meaning'],[[614],'meaning'],[[1.1],'meaning'],[[],'meaning'],[[1],'bogus']])assert.equal(buildQuiz(...args,quizData),null);
 for(const mode of ['meaning','kanji']){
  const q=buildQuiz([1,2,3,613],mode,quizData,()=>0.25);assert.equal(q.length,4);assert.equal(new Set(q.map(x=>x.id)).size,4);
  for(const question of q){assert.equal(new Set(question.options).size,4);const card=quizData.find(k=>k.id===question.id);assert.equal(question.options[question.correct],card[mode==='meaning'?'meaning':'kanji']);}
  assert.equal(gradeQuiz(q,q.map(x=>x.correct)),4);assert.equal(gradeQuiz(q,q.map(x=>(x.correct+1)%x.options.length)),0);
  for(const a of [[0],[9,9,9,9],[0,0,0,'0'],{score:4},null])assert.equal(gradeQuiz(q,a),null);
  assert.ok(publicQuestions(q).every(x=>!Object.hasOwn(x,'correct')));
 }
});
test('attempts are session-bound and expire',()=>{const a=[{id:'x',sid:'a',expiresAt:100},{id:'y',sid:'b',expiresAt:200}];assert.equal(liveAttempts(a,100).length,1);assert.equal(findAttempt(a,'b','x'),undefined);assert.equal(findAttempt(a,'a','x').id,'x');});
test('expired members removed, active and unlimited members retained',()=>{
 const rows=[{email:'expired',best:613,name:'X'},{email:'active',best:30,name:'Y'},{email:'unlimited',best:29,name:'Z'}];const settings=[{email:'expired',until:100},{email:'active',until:101,username:'active'},{email:'unlimited',until:null}];assert.deepEqual(activeRanking(rows,settings,100),[{name:'@active',best:30},{name:'Z',best:29}]);
});
test('pagination can retrieve all 1,025 synthetic members',()=>{const rows=Array.from({length:1025},(_,i)=>({email:`member${String(i).padStart(4,'0')}@example.invalid`}));let cursor='',count=0;const seen=new Set();while(true){const {page,nextCursor}=adminPage(rows.filter(x=>x.email>cursor).slice(0,61));page.forEach(x=>seen.add(x.email));count+=page.length;if(nextCursor===null)break;assert.ok(nextCursor>cursor);cursor=nextCursor;}assert.equal(count,1025);assert.equal(seen.size,1025);});
