// Durable release ledger. No network, child processes, credentials or automatic promotion.
import {createHash,randomBytes} from 'node:crypto';
import {parsePublicationTime} from './publication-validation.mjs';
const languages=['en','fa','de'];
const active=['queued','exporting','building','packaging','staging','verifying','promoting','public-check','recovery-required'];
const path=['queued','exporting','building','packaging','staging','verifying','promoting','public-check','published'];
const digest=value=>createHash('sha256').update(value).digest('hex');
const now=()=>new Date().toISOString();
const validSha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const validDigest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const validDeployment=s=>typeof s==='string'&&/^dpl_[A-Za-z0-9]{1,100}$/.test(s);
const reasons=new Set(['resource-limit','export-failed','build-failed','package-failed','stage-failed','verification-failed','promotion-failed','public-check-failed','worker-interrupted','cancelled','operator-reconciled','baseline-changed','previous-restored']);
function require(ok,message){if(!ok)throw Error(message)}
export function initPublicationJobs(db,portfolio){
 db.exec(`
 CREATE TABLE IF NOT EXISTS publication_jobs (
 id INTEGER PRIMARY KEY, release_id INTEGER NOT NULL REFERENCES portfolio_releases(id),
 digest TEXT NOT NULL, commit_sha TEXT NOT NULL, actor TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('queued','exporting','building','packaging','staging','verifying','promoting','public-check','published','failed','cancelled','recovery-required')),
 claim_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, reason TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS publication_one_active ON publication_jobs((1)) WHERE state IN ('queued','exporting','building','packaging','staging','verifying','promoting','public-check','recovery-required');
 CREATE TABLE IF NOT EXISTS publication_recovery (job_id INTEGER PRIMARY KEY REFERENCES publication_jobs(id), actor TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('requested','running','failed','verified')), requested_at TEXT NOT NULL, updated_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS publication_schedule (job_id INTEGER PRIMARY KEY REFERENCES publication_jobs(id), not_before TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS publication_events (
 id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES publication_jobs(id),
 state TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS publication_targets (
 job_id INTEGER NOT NULL REFERENCES publication_jobs(id),
 language TEXT NOT NULL CHECK(language IN ('en','fa','de')),
 previous_id TEXT NOT NULL, candidate_id TEXT NOT NULL,
 verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN (0,1)),
 promoted INTEGER NOT NULL DEFAULT 0 CHECK(promoted IN (0,1)),
 public_verified INTEGER NOT NULL DEFAULT 0 CHECK(public_verified IN (0,1)),
 PRIMARY KEY(job_id,language)
 );
 `);
 const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result}catch(error){db.exec('ROLLBACK');throw error}};
 const select='SELECT id,release_id,digest,commit_sha,actor,state,created_at,updated_at,reason,(SELECT not_before FROM publication_schedule WHERE job_id=publication_jobs.id) AS not_before FROM publication_jobs';
 const get=id=>db.prepare(select+' WHERE id=?').get(id);
 const recovery=id=>db.prepare('SELECT job_id,state,requested_at,updated_at,attempts FROM publication_recovery WHERE job_id=?').get(id);
 const targets=id=>db.prepare('SELECT language,previous_id,candidate_id,verified,promoted,public_verified FROM publication_targets WHERE job_id=? ORDER BY language').all(id);
 const events=id=>db.prepare('SELECT state,reason,created_at FROM publication_events WHERE job_id=? ORDER BY id').all(id);
 const event=(id,state,reason=null)=>db.prepare('INSERT INTO publication_events(job_id,state,reason,created_at) VALUES(?,?,?,?)').run(id,state,reason,now());
 const set=(id,state,reason=null,clear=false)=>{
  db.prepare('UPDATE publication_jobs SET state=?,reason=?,updated_at=?,claim_hash=CASE WHEN ?=1 THEN NULL ELSE claim_hash END WHERE id=?').run(state,reason,now(),Number(clear),id);
  event(id,state,reason);return get(id);
 };
 const claimed=(id,token,state)=>{
  require(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token),'Invalid claim');
  const job=db.prepare('SELECT * FROM publication_jobs WHERE id=? AND claim_hash=?').get(id,digest(token));
  require(job&&active.includes(job.state)&&job.state!=='recovery-required'&&job.state!=='queued'&&(!state||job.state===state),'Invalid claim or state');return job;
 };
 const complete=(id,field)=>{const rows=targets(id);return rows.length===3&&rows.every(r=>r[field]===1)};
 return {
  get,targets,events,recovery,
  list:()=>db.prepare(select+' ORDER BY id DESC LIMIT 50').all(),
  enqueue(releaseId,expected,commit,actor,scheduledAt=null){
   const notBefore=parsePublicationTime(scheduledAt);
   require(Number.isSafeInteger(releaseId)&&releaseId>0&&validDigest(expected)&&validSha(commit)&&typeof actor==='string'&&actor.length>0&&actor.length<=255,'Invalid publication request');
   return tx(()=>{
    const release=portfolio.get(releaseId);require(release&&release.digest===expected,'Approved release mismatch');
    const running=db.prepare("SELECT id,release_id,digest,commit_sha FROM publication_jobs WHERE state IN ('"+active.join("','")+"')").get();
    if(running){require(running.release_id===releaseId&&running.digest===expected&&running.commit_sha===commit&&get(running.id).not_before===notBefore,'Another publication is active');return get(running.id)}
    const existing=db.prepare("SELECT id,release_id,digest,commit_sha FROM publication_jobs WHERE state='published' ORDER BY id DESC LIMIT 1").get();
    if(existing&&existing.release_id===releaseId&&existing.digest===expected&&existing.commit_sha===commit)return get(existing.id);
    // Retrying a failed or cancelled job requires an explicit new enqueue by the owner.
    const stamp=now(),result=db.prepare("INSERT INTO publication_jobs(release_id,digest,commit_sha,actor,state,created_at,updated_at) VALUES(?,?,?,?,'queued',?,?)").run(releaseId,expected,commit,actor,stamp,stamp);
    const id=Number(result.lastInsertRowid);if(notBefore)db.prepare('INSERT INTO publication_schedule VALUES(?,?)').run(id,notBefore);event(id,'queued');return get(id);
   });
  },
  claim(){
   return tx(()=>{
    const job=db.prepare("SELECT id FROM publication_jobs WHERE state='queued' AND NOT EXISTS(SELECT 1 FROM publication_schedule WHERE job_id=publication_jobs.id AND not_before>?) ORDER BY id LIMIT 1").get(now());if(!job)return null;
    const token=randomBytes(32).toString('hex');
    db.prepare('UPDATE publication_jobs SET claim_hash=? WHERE id=?').run(digest(token),job.id);
    return {job:set(job.id,'exporting'),token};
   });
  },
  advance(id,token,next){
   return tx(()=>{
    const job=claimed(id,token);
    require(path[path.indexOf(job.state)+1]===next&&next!=='queued','Invalid publication transition');
    if(next==='verifying')require(targets(id).length===3,'All candidate and prior deployment IDs required');
    if(next==='promoting')require(complete(id,'verified'),'All candidates must pass verification');
    if(next==='public-check')require(complete(id,'promoted'),'All candidates must be promoted');
    if(next==='published')require(complete(id,'public_verified'),'All public domains must pass verification');
    return set(id,next,null,next==='published');
   });
  },
  recordTarget(id,token,lang,previous,candidate){
   return tx(()=>{
    claimed(id,token,'staging');
    require(languages.includes(lang)&&validDeployment(previous)&&validDeployment(candidate)&&previous!==candidate,'Invalid deployment identifiers');
    const old=db.prepare('SELECT previous_id,candidate_id FROM publication_targets WHERE job_id=? AND language=?').get(id,lang);
    if(old){require(old.previous_id===previous&&old.candidate_id===candidate,'Deployment identity changed');return}
    db.prepare('INSERT INTO publication_targets(job_id,language,previous_id,candidate_id) VALUES(?,?,?,?)').run(id,lang,previous,candidate);
   });
  },
  attest(id,token,lang,candidate,stage){
   return tx(()=>{
    const mapping={verifying:'verified',promoting:'promoted','public-check':'public_verified'};
    require(Object.hasOwn(mapping,stage)&&languages.includes(lang)&&validDeployment(candidate),'Invalid attestation');
    claimed(id,token,stage);
    const field=mapping[stage];
    const changed=db.prepare('UPDATE publication_targets SET '+field+'=1 WHERE job_id=? AND language=? AND candidate_id=?').run(id,lang,candidate).changes;
    require(changed===1,'Unknown candidate deployment');
   });
  },
  fail(id,token,reason){
   return tx(()=>{
    const job=claimed(id,token);require(reasons.has(reason),'Invalid failure reason');
    // Once promotion starts, a failed/ambiguous network response must not be interpreted
    // as no production change. Hold the queue until an operator reconciles all domains.
    return set(id,reason==='baseline-changed'||['promoting','public-check'].includes(job.state)?'recovery-required':'failed',reason,true);
   });
  },
  cancel(id){
   return tx(()=>{require(get(id)?.state==='queued','Only queued publication can be cancelled');return set(id,'cancelled','cancelled',true)});
  },
  interrupt(id){
   // Trusted host operator only, after independently acquiring the worker lock
   // and proving no prior worker can still act. Never expose as an HTTP action.
   return tx(()=>{
    const job=get(id);require(job&&active.includes(job.state)&&!['queued','recovery-required'].includes(job.state),'No interrupted worker to reconcile');
    return set(id,['staging','promoting','public-check'].includes(job.state)?'recovery-required':'failed','worker-interrupted',true);
   });
  },
  requestRecovery(id,actor){
   require(typeof actor==='string'&&actor.length>0&&actor.length<=255,'Invalid actor');
   return tx(()=>{
    require(get(id)?.state==='recovery-required'&&targets(id).length===3,'Recovery requires three recorded baselines');
    const old=recovery(id);if(old&&['requested','running'].includes(old.state))return old;
    const stamp=now();
    db.prepare("INSERT INTO publication_recovery(job_id,actor,state,requested_at,updated_at) VALUES(?,?,'requested',?,?) ON CONFLICT(job_id) DO UPDATE SET actor=excluded.actor,state='requested',requested_at=excluded.requested_at,updated_at=excluded.updated_at").run(id,actor,stamp,stamp);
    event(id,'recovery-required','recovery-requested');return recovery(id);
   });
  },
  claimRecovery(){
   return tx(()=>{
    const r=db.prepare("SELECT job_id FROM publication_recovery WHERE state='requested' AND EXISTS(SELECT 1 FROM publication_jobs WHERE id=job_id AND state='recovery-required') ORDER BY job_id LIMIT 1").get();if(!r)return null;
    db.prepare("UPDATE publication_recovery SET state='running',updated_at=?,attempts=attempts+1 WHERE job_id=?").run(now(),r.job_id);
    event(r.job_id,'recovery-required','recovery-started');return {job:get(r.job_id),targets:targets(r.job_id)};
   });
  },
  finishRecovery(id,verified){
   // Trusted host worker only, after validating all three public aliases and old content.
   return tx(()=>{
    require(get(id)?.state==='recovery-required'&&recovery(id)?.state==='running'&&typeof verified==='boolean','Recovery not running');
    db.prepare("UPDATE publication_recovery SET state=?,updated_at=? WHERE job_id=?").run(verified?'verified':'failed',now(),id);
    if(verified)return set(id,'failed','previous-restored',true);
    event(id,'recovery-required','recovery-failed');return get(id);
   });
  },
  reconcile(id){
   // Trusted host operator only: verify or restore all production domains externally.
   // Do not falsely mark a release published based on an acknowledgement.
   return tx(()=>{require(get(id)?.state==='recovery-required','Recovery not required');db.prepare("UPDATE publication_recovery SET state='failed',updated_at=? WHERE job_id=? AND state IN ('requested','running')").run(now(),id);return set(id,'failed','operator-reconciled',true)});
  }
 };
}
