import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateRelease} from './release-gate.mjs';
const sha='a'.repeat(40),names=['Studio CI','Validate and build content','Browser E2E'];
const runs=names.map((name,i)=>({name,id:i+1,head_sha:sha,head_branch:'main',status:'completed',conclusion:'success'}));
test('exact main release gate fails closed',()=>{
 assert.equal(evaluateRelease(sha,sha,runs).checks.length,3);
 assert.throws(()=>evaluateRelease(sha,'b'.repeat(40),runs),/main/);
 assert.throws(()=>evaluateRelease(sha,sha,runs.slice(0,2)),/Browser E2E/);
 assert.throws(()=>evaluateRelease(sha,sha,[...runs,{...runs[0],id:99,status:'in_progress',conclusion:null}]),/Studio CI/);
 assert.throws(()=>evaluateRelease(sha,sha,runs.map(r=>({...r,head_branch:'feature/v10-kian-studio'}))),/Studio CI/);
 assert.throws(()=>evaluateRelease(sha,sha,runs.map(r=>({...r,head_sha:'b'.repeat(40)}))),/Studio CI/);
});
