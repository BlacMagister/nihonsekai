import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import {quizData} from '../src/quiz-data.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('uploaded navigation and learning data are preserved; quiz data matches browser source',()=>{
 const html=read('public/index.html');const match=html.match(/const kanjiData = (\[[\s\S]*?\n\]);/);assert.ok(match);const data=vm.runInNewContext('('+match[1]+')');assert.equal(data.length,613);assert.deepEqual(JSON.parse(JSON.stringify(data.map(({id,kanji,meaning})=>({id,kanji,meaning})))),quizData);
 for(const anchor of ['nsHeadMotion','nsStamp','menu-hard-count','view-kana','view-latihan','view-review','view-account','/api/quiz/'])assert.ok(html.includes(anchor),anchor);
 assert.ok(!html.includes('kanji-flashcard-hard-cards-v1'));assert.ok(!html.includes("localStorage.setItem(HARD_CARDS_STORAGE_KEY"));
});
test('client uses version and account binding for progress and keeps scoped drafts',()=>{const pro=read('public/pro.js');assert.match(pro,/If-Match/);assert.match(pro,/X-NS-Account/);assert.match(pro,/ns-progress-v2:/);assert.match(pro,/recoverConflict/);assert.ok(!pro.includes('kanji-flashcard-hard-cards-v1'));});
