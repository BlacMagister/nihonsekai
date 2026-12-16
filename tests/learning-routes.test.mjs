import test from 'node:test';
import assert from 'node:assert/strict';
import {handleQuiz,handleProgress} from '../src/learning-routes.mjs';
const reply=(data,status=200,headers)=>Response.json(data,{status,headers});
const blank=()=>({box:{},streak:0,day:0,best:0,hard:[]});
const email='synthetic-a@example.invalid',other='synthetic-b@example.invalid';
function memoryDB(){
 const progress=new Map(),scores=new Map([[email,10]]);let writes=0,conflict=false;
 const sql=(q,...args)=>({
  async first(){assert.match(q,/^SELECT data FROM progress/);return progress.has(args[0])?{data:progress.get(args[0])}:null;},
  async run(){
    if(q.startsWith('UPDATE users')){scores.set(args[1],Math.max(scores.get(args[1])??0,args[0]));writes++;return{meta:{changes:1}};}
    if(conflict){conflict=false;return {meta:{changes:0}};}
    if(q.startsWith('UPDATE progress')){if(progress.get(args[1])!==args[2])return{meta:{changes:0}};progress.set(args[1],args[0]);}
    else if(q.startsWith('INSERT OR IGNORE')){if(progress.has(args[0]))return{meta:{changes:0}};progress.set(args[0],args[1]);}else throw Error('Unexpected SQL');
    writes++;return{meta:{changes:1}};
  }
 });return {progress,scores,sql,get writes(){return writes;},conflictNext(){conflict=true;}};
}
function memoryStorage(){const m=new Map();return {async get(k){return structuredClone(m.get(k));},async put(k,v){if(typeof k==='object'){for(const [key,val] of Object.entries(k))m.set(key,structuredClone(val));}else m.set(k,structuredClone(v));}};}
const callProgress=(db,user,body,headers)=>handleProgress({req:new Request('https://example.invalid/api/progress',{method:body===undefined?'GET':'POST',headers}),body,user:{email:user},sql:db.sql,reply});
const tags=r=>({'If-Match':r.headers.get('ETag'),'X-NS-Account':r.headers.get('X-NS-Account')});
test('progress rejects invalid, missing, stale, and cross-account writes; retains old keys',async()=>{
 const db=memoryDB();db.progress.set(email,JSON.stringify({...blank(),legacy:'preserve'}));const get=await callProgress(db,email);assert.equal(get.status,200);assert.match(get.headers.get('Cache-Control'),/no-store/);
 assert.equal((await callProgress(db,email,{...blank(),best:200},tags(get))).status,400);assert.equal(db.writes,0);
 assert.equal((await callProgress(db,email,blank(),{})).status,412);assert.equal((await callProgress(db,other,blank(),tags(get))).status,412);assert.equal(db.writes,0);
 const next={...blank(),best:50,hard:['kanji:1']};const post=await callProgress(db,email,next,tags(get));assert.equal(post.status,200);assert.equal(JSON.parse(db.progress.get(email)).legacy,'preserve');assert.notEqual(post.headers.get('ETag'),get.headers.get('ETag'));
 assert.equal((await callProgress(db,email,blank(),tags(get))).status,412);assert.deepEqual(JSON.parse(db.progress.get(email)).hard,['kanji:1']);
 db.conflictNext();assert.equal((await callProgress(db,email,{...next,best:51},tags(post))).status,409);assert.equal(JSON.parse(db.progress.get(email)).best,50);
});
test('new progress is inserted only for the authenticated account',async()=>{const db=memoryDB();const get=await callProgress(db,email);const res=await callProgress(db,email,{...blank(),hard:['verb:1']},tags(get));assert.equal(res.status,200);assert.equal(db.progress.size,1);assert.deepEqual(JSON.parse(db.progress.get(email)).hard,['verb:1']);assert.equal((await callProgress(db,email,blank(),tags(get))).status,412);});
test('corrupt legacy progress is not overwritten',async()=>{const db=memoryDB();db.progress.set(email,'not-json');const get=await callProgress(db,email);assert.equal((await callProgress(db,email,blank(),tags(get))).status,409);assert.equal(db.progress.get(email),'not-json');});
test('quiz finish validates transcript, binds session, preserves existing high score and is idempotent',async()=>{
 const db=memoryDB(),storage=memoryStorage();const request=(action,body,sid='synthetic-session',now=100)=>handleQuiz({storage,action,email,sid,body,sql:db.sql,reply,now});
 const start=await request('/quiz-start',{ids:[1,2,3],mode:'meaning'});assert.equal(start.status,200);const {attempt,questions}=await start.json();assert.equal(questions.length,3);assert.ok(questions.every(q=>!Object.hasOwn(q,'correct')));
 assert.equal((await request('/quiz-finish',{attempt,score:613})).status,400);assert.equal((await request('/quiz-finish',{attempt,answers:[0,0,0]},'different-session')).status,409);assert.equal(db.writes,0);
 const submitted=await request('/quiz-finish',{attempt,answers:[0,0,0]});assert.equal(submitted.status,200);const result=await submitted.json();assert.ok(result.score>=0&&result.score<=3);assert.equal(db.scores.get(email),10);assert.equal(db.writes,1);
 const replay=await request('/quiz-finish',{attempt,answers:[1,1,1]});assert.deepEqual(await replay.json(),result);assert.equal(db.writes,1);
 assert.equal((await request('/quiz-finish',{attempt,answers:[0,0,0]},'synthetic-session',100+86400)).status,409);
});
test('eight full-length quiz attempts fit in a compact storage registry',async()=>{
 const db=memoryDB(),m=new Map(),sizes=[];const storage={async get(k){return structuredClone(m.get(k));},async put(k,v){sizes.push(new TextEncoder().encode(JSON.stringify(v)).length);m.set(k,structuredClone(v));}};
 for(let i=0;i<9;i++){const r=await handleQuiz({storage,action:'/quiz-start',email,sid:'synthetic',body:{ids:Array.from({length:613},(_,j)=>j+1),mode:'meaning'},sql:db.sql,reply,now:100+i});assert.equal(r.status,200);}
 assert.ok(Math.max(...sizes)<65536);assert.equal(m.get('quiz:attempts:v1').length,8);
});
