import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {initPublicationJobs} from './publication-jobs.mjs';
function fixture(t){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON; CREATE TABLE portfolio_releases(id INTEGER PRIMARY KEY,digest TEXT NOT NULL)');
 const digest='a'.repeat(64),commit='b'.repeat(40);
 db.prepare('INSERT INTO portfolio_releases VALUES(?,?)').run(1,digest);db.prepare('INSERT INTO portfolio_releases VALUES(?,?)').run(2,'c'.repeat(64));
 const portfolio={get:id=>db.prepare('SELECT * FROM portfolio_releases WHERE id=?').get(id)};
 const q=initPublicationJobs(db,portfolio);t.after(()=>db.close());
 const enqueue=()=>q.enqueue(1,digest,commit,'owner');
 const start=()=>{const j=enqueue(),c=q.claim();assert.equal(c.job.id,j.id);return {id:j.id,token:c.token}};
 const stage=()=>{const c=start();for(const s of ['building','packaging','staging'])q.advance(c.id,c.token,s);return c};
 const verify=()=>{const c=stage();for(const l of ['en','fa','de'])q.recordTarget(c.id,c.token,l,'dpl_old'+l,'dpl_new'+l);q.advance(c.id,c.token,'verifying');return c};
 const promote=()=>{const c=verify();for(const l of ['en','fa','de'])q.attest(c.id,c.token,l,'dpl_new'+l,'verifying');q.advance(c.id,c.token,'promoting');return c};
 return {db,q,digest,commit,enqueue,start,stage,verify,promote};
}
test('immutable request, one active job, idempotency, cancellation and private claims',t=>{
 const {q,digest,commit,enqueue,start}=fixture(t);
 assert.throws(()=>q.enqueue(1,'d'.repeat(64),commit,'owner'),/mismatch/);
 const j=enqueue();assert.equal(enqueue().id,j.id);
 assert.throws(()=>q.enqueue(2,'c'.repeat(64),commit,'owner'),/active/);
 assert.equal(q.cancel(j.id).state,'cancelled');
 const c=start();assert.notEqual(c.id,j.id);assert.equal(q.claim(),null);
 assert(!JSON.stringify(q.get(c.id)).includes(c.token));
 assert.throws(()=>q.advance(c.id,'0'.repeat(64),'building'),/claim/);
 assert.throws(()=>q.advance(c.id,c.token,'promoting'),/transition/);
 assert.throws(()=>q.cancel(c.id),/queued/);
});
test('all three identities and attestations required, publication cannot skip gates',t=>{
 const {q,verify,enqueue}=fixture(t),c=verify();
 assert.throws(()=>q.advance(c.id,c.token,'promoting'),/verification/);
 assert.throws(()=>q.attest(c.id,c.token,'fa','dpl_wrong','verifying'),/candidate/);
 for(const l of ['en','fa','de'])q.attest(c.id,c.token,l,'dpl_new'+l,'verifying');
 q.advance(c.id,c.token,'promoting');
 assert.throws(()=>q.advance(c.id,c.token,'public-check'),/promoted/);
 for(const l of ['en','fa','de'])q.attest(c.id,c.token,l,'dpl_new'+l,'promoting');
 q.advance(c.id,c.token,'public-check');
 assert.throws(()=>q.advance(c.id,c.token,'published'),/public domains/);
 for(const l of ['en','fa','de'])q.attest(c.id,c.token,l,'dpl_new'+l,'public-check');
 assert.equal(q.advance(c.id,c.token,'published').state,'published');
 assert.equal(enqueue().id,c.id);
 assert.equal(q.events(c.id).at(-1).state,'published');
 assert.throws(()=>q.advance(c.id,c.token,'published'),/claim/);
});
test('no promotion on incomplete targets or failure, reason allowlist prevents leaking secrets',t=>{
 const {q,stage,enqueue}=fixture(t),c=stage();
 q.recordTarget(c.id,c.token,'en','dpl_olden','dpl_newen');
 assert.throws(()=>q.recordTarget(c.id,c.token,'en','dpl_olden','dpl_other'),/identity/);
 assert.throws(()=>q.advance(c.id,c.token,'verifying'),/required/);
 assert.throws(()=>q.fail(c.id,c.token,'secret token'),/reason/);
 assert.equal(q.fail(c.id,c.token,'stage-failed').state,'failed');
 assert.notEqual(enqueue().id,c.id);
});
test('partial promotion blocks subsequent releases until explicit external reconciliation',t=>{
 const {q,promote,enqueue}=fixture(t),c=promote();
 q.attest(c.id,c.token,'en','dpl_newen','promoting');
 assert.equal(q.fail(c.id,c.token,'promotion-failed').state,'recovery-required');
 assert.equal(q.targets(c.id).find(x=>x.language==='en').promoted,1);
 assert.equal(q.claim(),null);
 assert.equal(enqueue().id,c.id);
 assert.throws(()=>q.enqueue(2,'c'.repeat(64),'b'.repeat(40),'owner'),/active/);
 assert.equal(q.reconcile(c.id).state,'failed');
 assert.notEqual(enqueue().id,c.id);
});
test('restart leaves claimed jobs blocked until trusted operator interruption',t=>{
 const {db,q,start}=fixture(t),c=start();
 const restarted=initPublicationJobs(db,{get:id=>db.prepare('SELECT * FROM portfolio_releases WHERE id=?').get(id)});
 assert.equal(restarted.claim(),null);
 assert.equal(restarted.get(c.id).state,'exporting');
 assert.equal(restarted.interrupt(c.id).state,'failed');
 assert.throws(()=>q.advance(c.id,c.token,'building'),/claim/);
});

test('an unexpected production baseline change blocks new jobs even during staging',t=>{
 const {q,stage}=fixture(t),c=stage();
 assert.equal(q.fail(c.id,c.token,'baseline-changed').state,'recovery-required');
 assert.equal(q.claim(),null);
});
test('historical release can be enqueued again after a newer publication',t=>{
 const {q,promote,digest,commit}=fixture(t),c=promote();
 function finish(id,token){
  for(const l of ['en','fa','de'])q.attest(id,token,l,'dpl_new'+l,'promoting');
  q.advance(id,token,'public-check');
  for(const l of ['en','fa','de'])q.attest(id,token,l,'dpl_new'+l,'public-check');
  return q.advance(id,token,'published');
 }
 finish(c.id,c.token);
 const next=q.enqueue(2,'c'.repeat(64),commit,'owner'),claim=q.claim();assert.equal(next.id,claim.job.id);
 for(const state of ['building','packaging','staging'])q.advance(next.id,claim.token,state);
 for(const l of ['en','fa','de'])q.recordTarget(next.id,claim.token,l,'dpl_old'+l,'dpl_new'+l);
 q.advance(next.id,claim.token,'verifying');
 for(const l of ['en','fa','de'])q.attest(next.id,claim.token,l,'dpl_new'+l,'verifying');
 q.advance(next.id,claim.token,'promoting');finish(next.id,claim.token);
 const retry=q.enqueue(1,digest,commit,'owner');assert.notEqual(retry.id,c.id);assert.equal(retry.state,'queued');
});

test('scheduled immutable snapshot is not claimed before UTC time and can be cancelled',t=>{
 const {q,db,digest,commit}=fixture(t);
 const scheduled=new Date(Math.ceil((Date.now()+3600000)/60000)*60000).toISOString();
 const j=q.enqueue(1,digest,commit,'owner',scheduled);
 assert.equal(j.not_before,scheduled);assert.equal(q.claim(),null);
 assert.throws(()=>q.enqueue(1,digest,commit,'owner'),/active/);
 db.prepare('UPDATE publication_schedule SET not_before=? WHERE job_id=?').run('2020-01-01T00:00:00.000Z',j.id);
 assert.equal(q.claim().job.id,j.id);
});

test('partial promotion recovery is owner requested, durable and only clears after verified restoration',t=>{
 const {q,promote,enqueue}=fixture(t),c=promote();
 q.attest(c.id,c.token,'en','dpl_newen','promoting');
 q.fail(c.id,c.token,'promotion-failed');
 assert.equal(q.claimRecovery(),null);
 assert.equal(q.requestRecovery(c.id,'owner').state,'requested');
 assert.equal(q.claimRecovery().job.id,c.id);assert.equal(q.claimRecovery(),null);
 assert.equal(q.finishRecovery(c.id,false).state,'recovery-required');
 assert.equal(q.recovery(c.id).state,'failed');assert.equal(q.claimRecovery(),null);
 q.requestRecovery(c.id,'owner');q.claimRecovery();
 assert.equal(q.finishRecovery(c.id,true).reason,'previous-restored');
 assert.equal(q.recovery(c.id).state,'verified');assert.notEqual(enqueue().id,c.id);
});
test('recovery cannot be requested when prior deployment IDs are missing',t=>{
 const {q,stage}=fixture(t),c=stage();
 q.fail(c.id,c.token,'baseline-changed');
 assert.throws(()=>q.requestRecovery(c.id,'owner'),/baselines/);
});

test('interruption while staging is held for reconciliation instead of blindly retrying',t=>{
 const {q,stage}=fixture(t),c=stage();
 assert.equal(q.interrupt(c.id).state,'recovery-required');assert.equal(q.claim(),null);
});
