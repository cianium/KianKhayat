import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initPublicationJobs} from './publication-jobs.mjs';
import {publishNext,recoverNext,rehearseRelease} from './publication-worker.mjs';
function fixture(t,fail=''){
 const db=new DatabaseSync(':memory:');
 db.exec('PRAGMA foreign_keys=ON; CREATE TABLE portfolio_releases(id INTEGER PRIMARY KEY,digest TEXT NOT NULL)');
 const digest='a'.repeat(64),sha='b'.repeat(40);
 db.prepare('INSERT INTO portfolio_releases VALUES(?,?)').run(1,digest);
 const q=initPublicationJobs(db,{get:id=>db.prepare('SELECT * FROM portfolio_releases WHERE id=?').get(id)});
 t.after(()=>db.close());
 const job=q.enqueue(1,digest,sha,'owner'),calls=[];
 const call=name=>{calls.push(name);if(name===fail)throw Error('private credential must never leak')};
 const adapter={
  preflight:async()=>call('preflight'),backup:async()=>call('backup'),
  export:async()=>{call('export');return 'bundle'},
  build:async(j,b)=>{assert.equal(b,'bundle');call('build');return 'build'},
  package:async(j,b)=>{assert.equal(b,'build');call('package');return 'package'},
  stage:async(j,p,l)=>{assert.equal(p,'package');call('stage:'+l);return {previous:'dpl_old'+l,candidate:'dpl_new'+l}},
  verify:async(j,b,l)=>call('verify:'+l),
  assertBaseline:async(j,l)=>call('baseline:'+l),
  promote:async(j,l)=>call('promote:'+l),
  publicCheck:async(j,b,l)=>call('public:'+l)
 };
 return {q,job,sha,calls,adapter};
}
test('worker publishes only after verified three-language staging and public checks',async t=>{
 const f=fixture(t),result=await publishNext(f.q,f.adapter,f.sha);
 assert.equal(result.state,'published');
 assert.deepEqual(f.calls,['preflight','backup','export','build','package','stage:en','stage:fa','stage:de','verify:en','verify:fa','verify:de','baseline:en','baseline:fa','baseline:de','baseline:en','promote:en','baseline:fa','promote:fa','baseline:de','promote:de','public:en','public:fa','public:de']);
 assert.equal(await publishNext(f.q,f.adapter,f.sha),null);
});
for(const [failure,state,reason] of [['build','failed','build-failed'],['verify:fa','failed','verification-failed'],['baseline:fa','failed','verification-failed'],['promote:fa','recovery-required','promotion-failed'],['public:de','recovery-required','public-check-failed']]){
 test('worker safely handles '+failure,async t=>{
  const f=fixture(t,failure),r=await publishNext(f.q,f.adapter,f.sha);
  assert.equal(r.state,state);assert.equal(r.reason,reason);
  assert(!JSON.stringify(f.q.events(r.id)).includes('private credential'));
  if(state==='failed')assert(!f.calls.some(c=>c.startsWith('promote:')));
  else assert.equal(f.q.claim(),null);
 });
}
test('stale code revision fails before backup or external actions',async t=>{
 const f=fixture(t),r=await publishNext(f.q,f.adapter,'c'.repeat(40));
 assert.equal(r.state,'failed');assert.deepEqual(f.calls,[]);
});

test('unexpected external alias change before promotion is not treated as an ordinary retry',async t=>{
 const f=fixture(t);
 f.adapter.assertBaseline=async()=>{throw Object.assign(Error('External deployment changed'),{code:'PUBLICATION_BASELINE_CHANGED'})};
 const result=await publishNext(f.q,f.adapter,f.sha);
 assert.equal(result.state,'recovery-required');assert.equal(result.reason,'baseline-changed');
 assert(!f.calls.some(c=>c.startsWith('promote:')));
});

test('worker recovery is only executed after explicit request and remains blocked on failure',async t=>{
 const f=fixture(t,'promote:fa'),job=await publishNext(f.q,f.adapter,f.sha);
 let called=0;
 const adapter={recoverPrevious:async(j,rows)=>{called++;assert.equal(j.id,job.id);assert.equal(rows.length,3);throw Error('unknown alias')}};
 assert.equal(await recoverNext(f.q,adapter),null);assert.equal(called,0);
 f.q.requestRecovery(job.id,'owner');
 assert.equal((await recoverNext(f.q,adapter)).state,'recovery-required');assert.equal(called,1);
 f.q.requestRecovery(job.id,'owner');
 assert.equal((await recoverNext(f.q,{recoverPrevious:async()=>{}})).reason,'previous-restored');
});

test('real-snapshot rehearsal stages and verifies all languages but never promotes or claims',async t=>{
 const f=fixture(t),result=await rehearseRelease(f.adapter,{id:1,digest:'a'.repeat(64)},f.sha);
 assert.equal(result.commit,f.sha);assert.equal(result.release_id,1);
 assert.equal(Object.keys(result.targets).length,3);
 assert(!f.calls.some(c=>c.startsWith('promote:')||c.startsWith('public:')));
 assert.equal(f.q.get(f.job.id).state,'queued');
});
test('failed rehearsal never promotes',async t=>{
 const f=fixture(t,'verify:de');
 await assert.rejects(()=>rehearseRelease(f.adapter,{id:1,digest:'a'.repeat(64)},f.sha));
 assert(!f.calls.some(c=>c.startsWith('promote:')));
});
