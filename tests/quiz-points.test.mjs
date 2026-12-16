import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pointsReady,awardQuizPoints,quizPointsTotal,resetQuizPoints} from '../src/quiz-points.mjs';
import {handleQuiz} from '../src/learning-routes.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const email='student@example.invalid',sid='synthetic-session';
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+read('schema.sql'));
 db.prepare('INSERT INTO users(email,name,sid,best,banned,at) VALUES(?,?,?,?,?,?)').run(email,'Student',sid,600,0,12);
 db.prepare('INSERT INTO progress(email,data) VALUES(?,?)').run(email,'{"preserve":true}');
 const wrap=(q,...v)=>({first:async()=>db.prepare(q).get(...v),run:async()=>({meta:db.prepare(q).run(...v)})});
 return {db,sql:wrap};
}
test('activation gate, additive migration, repeated attempts and duplicate receipts',async()=>{
 const {db,sql}=fixture();try{
 assert.equal(await pointsReady(sql),false);
 const original=db.prepare('SELECT * FROM users').get();
 db.exec(read('migrations/001_quiz_points.sql'));db.exec(read('migrations/001_quiz_points.sql'));
 assert.equal(await pointsReady(sql),true);
 assert.deepEqual(db.prepare('SELECT * FROM users').get(),original);
 assert.equal(await quizPointsTotal(sql,email),600);
 const award=(id,score=100,session=sid)=>awardQuizPoints({sql,email,sid:session,isAdmin:false,id,score,total:100});
 assert.equal((await award('attempt-a')).pointsTotal,700);
 assert.equal((await award('attempt-b')).pointsTotal,800);
 assert.equal((await award('attempt-a',99)).pointsTotal,800);
 assert.equal(await award('attempt-c',100,'invalid'),null);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM quiz_point_receipts').get().n,2);
 assert.equal(db.prepare('SELECT best FROM users').get().best,600);
 assert.equal(db.prepare('SELECT data FROM progress').get().data,'{"preserve":true}');
 assert.equal(db.prepare('SELECT sid FROM users').get().sid,sid);
 const fake={prepare:q=>({bind:(...v)=>()=>db.prepare(q).run(...v)}),batch:async ops=>{db.exec('BEGIN');try{for(const op of ops)op();db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}};
 await resetQuizPoints(fake,email);
 assert.equal(await quizPointsTotal(sql,email),0);
 assert.equal((await award('attempt-a')).pointsTotal,0);
 assert.equal((await award('attempt-d')).pointsTotal,100);
 }finally{db.close();}
});
test('committed receipt survives failed Durable Object cache write and retry',async()=>{
 const {db,sql}=fixture();try{
 db.exec(read('migrations/001_quiz_points.sql'));
 const data=new Map();let fail=false,clock=100;
 const storage={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>{if(fail)throw Error('synthetic failure');if(typeof k==='object'){for(const [key,val] of Object.entries(k))data.set(key,structuredClone(val));}else data.set(k,structuredClone(v));}};
 const call=(action,body,pointsEnabled=true)=>handleQuiz({storage,action,email,sid,body,sql,reply:(d,status=200)=>Response.json(d,{status}),now:clock,pointsEnabled});
 const start=await (await call('/quiz-start',{ids:[1,2,3],mode:'meaning'})).json();
 const answers=data.get('quiz:attempts:v1')[0].correct.slice();clock=102;fail=true;
 await assert.rejects(call('/quiz-finish',{attempt:start.attempt,answers}));
 assert.equal(await quizPointsTotal(sql,email),603);
 fail=false;const replay=await (await call('/quiz-finish',{attempt:start.attempt,answers})).json();
 assert.equal(replay.pointsTotal,603);assert.equal(replay.pointsEarned,3);
 assert.equal(data.get('study:daily:v1')[0].quizzes,1);
 await call('/quiz-finish',{attempt:start.attempt,answers});assert.equal(data.get('study:daily:v1')[0].quizzes,1);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM quiz_point_receipts').get().n,1);
 }finally{db.close();}
});
