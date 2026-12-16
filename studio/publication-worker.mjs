// Orchestration only. The host adapter owns all actual I/O, credentials and locks.
const langs=['en','fa','de'];
export async function publishNext(queue,adapter,installedCommit){
 if(!/^[a-f0-9]{40}$/.test(installedCommit||''))throw Error('Missing installed SHA');
 for(const name of ['preflight','backup','export','build','package','stage','verify','promote','publicCheck','assertBaseline'])if(typeof adapter[name]!=='function')throw Error('Incomplete publication adapter');
 // The caller MUST hold the exclusive host worker lock for this entire operation.
 const claim=queue.claim();if(!claim)return null;
 const {job,token}=claim,id=job.id;
 let reason='resource-limit';
 const candidates={};
 const advance=state=>queue.advance(id,token,state);
 try{
  if(job.commit_sha!==installedCommit)throw Error('Installed revision mismatch');
  await adapter.preflight(job);
  reason='export-failed';
  await adapter.backup(job);
  const bundle=await adapter.export(job);
  advance('building');reason='build-failed';
  const build=await adapter.build(job,bundle);
  advance('packaging');reason='package-failed';
  const pkg=await adapter.package(job,build);
  advance('staging');reason='stage-failed';
  for(const lang of langs){
   const target=await adapter.stage(job,pkg,lang);
   queue.recordTarget(id,token,lang,target.previous,target.candidate);
   candidates[lang]=target;
  }
  advance('verifying');reason='verification-failed';
  for(const lang of langs){
   await adapter.verify(job,build,lang,candidates[lang]);
   queue.attest(id,token,lang,candidates[lang].candidate,'verifying');
  }
  // Detect Git auto-deployments or concurrent production changes before touching aliases.
  for(const lang of langs)await adapter.assertBaseline(job,lang,candidates[lang]);
  advance('promoting');reason='promotion-failed';
  for(const lang of langs){
   await adapter.assertBaseline(job,lang,candidates[lang]);
   await adapter.promote(job,lang,candidates[lang]);
   queue.attest(id,token,lang,candidates[lang].candidate,'promoting');
  }
  advance('public-check');reason='public-check-failed';
  for(const lang of langs){
   await adapter.publicCheck(job,build,lang,candidates[lang]);
   queue.attest(id,token,lang,candidates[lang].candidate,'public-check');
  }
  return advance('published');
 }catch(error){
  if(error?.code==='PUBLICATION_BASELINE_CHANGED')reason='baseline-changed';
  // Never report raw exception text (it may contain command output or credentials).
  // Ambiguous promotion failure is intentionally NOT automatically retried.
  return queue.fail(id,token,reason);
 }
}

export async function recoverNext(queue,adapter){
 if(typeof adapter.recoverPrevious!=='function')throw Error('Missing recovery adapter');
 const recovery=queue.claimRecovery();if(!recovery)return null;
 try{
  await adapter.recoverPrevious(recovery.job,recovery.targets);
  return queue.finishRecovery(recovery.job.id,true);
 }catch{return queue.finishRecovery(recovery.job.id,false)}
}

/** Stage a real approved snapshot without making it public or claiming a queue job. */
export async function rehearseRelease(adapter,snapshot,installedCommit){
 if(!Number.isSafeInteger(snapshot?.id)||snapshot.id<1||!/^[a-f0-9]{64}$/.test(snapshot.digest)||!/^[a-f0-9]{40}$/.test(installedCommit))throw Error('Invalid rehearsal snapshot');
 const job={id:0,release_id:snapshot.id,digest:snapshot.digest,commit_sha:installedCommit};
 await adapter.preflight(job);
 await adapter.backup(job);
 const bundle=await adapter.export(job),build=await adapter.build(job,bundle),pkg=await adapter.package(job,build);
 const targets={};
 for(const lang of langs)targets[lang]=await adapter.stage(job,pkg,lang);
 for(const lang of langs)await adapter.verify(job,build,lang,targets[lang]);
 for(const lang of langs)await adapter.assertBaseline(job,lang,targets[lang]);
 return {release_id:job.release_id,digest:job.digest,commit:installedCommit,targets,verified_at:new Date().toISOString()};
}
