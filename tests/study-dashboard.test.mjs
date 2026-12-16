import test from 'node:test';import assert from 'node:assert/strict';import {model} from '../public/js/study.mjs';
test('study dashboard uses server counts and derived level; no fabricated past activity',()=>{
 const data={day:100,best:80,points:1001,days:[{day:99,quizzes:1,answers:10,correct:8},{day:100,quizzes:3,answers:40,correct:31}]};
 const m=model(data,{known:100,hard:2});assert.equal(m.level,5);assert.equal(m.levelProgress,1);assert.equal(m.streak,2);assert.equal(m.total.correct,39);assert.equal(m.week.length,7);assert.equal(m.week[0].correct,0);assert.equal(m.missions[0].value,31);assert.equal(m.stamps.filter(s=>s.earned).length,3);
 const empty=model({day:100,best:0,points:null,days:[]});assert.equal(empty.level,null);assert.equal(empty.known,null);assert.equal(empty.streak,0);assert.throws(()=>model({...data,days:[...data.days,data.days[0]]}));
});