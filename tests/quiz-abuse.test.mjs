import test from 'node:test';
import assert from 'node:assert/strict';
import {recentStarts,tooFast,secondsRequired,START_LIMIT} from '../src/quiz-abuse.mjs';
test('rate window expires and rejects invalid timestamps',()=>{assert.equal(START_LIMIT,30);assert.deepEqual(recentStarts([1,40,41,99,100,101,'99'],100),[41,99,100]);});
test('speed threshold leaves headroom and preserves legacy attempts',()=>{assert.equal(secondsRequired(1),0);const a={startedAt:100,correct:Array(100).fill(0)};assert.ok(tooFast(a,110));assert.ok(!tooFast(a,170));assert.ok(!tooFast({correct:[1]},100));});
