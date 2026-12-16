// Trusted host-only adapter. Run under the root-owned operation lock; never from an HTTP route.
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,statSync,statfsSync,readdirSync,realpathSync,lstatSync,existsSync,renameSync,unlinkSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {publishNext,recoverNext,rehearseRelease} from '../publication-worker.mjs';

export const TEAM_ID='team_0pA807CMH18r48XR0rAkpnQf', TEAM_SLUG='cianium693';
export const TARGETS=Object.freeze({
 en:{id:'prj_i88sabQFetZfpX2rvCbSjLXFzEXJ',name:'kiankhayat-portfolio-en',domains:['kiankhayat.me','www.kiankhayat.me']},
 fa:{id:'prj_f7QkowIWXnmzfX2qME8kPzH8QkF2',name:'kiankhayat-portfolio-fa',domains:['fa.kiankhayat.me']},
 de:{id:'prj_pvjukCCmqX2EwX9A7pHaGkzZWmqK',name:'kiankhayat-portfolio-de',domains:['de.kiankhayat.me']}
});
const BASE='/srv/kian-studio', PRIVATE=BASE+'/private', SOURCE=BASE+'/publisher/source', HOME=BASE+'/publisher/home';
const CONTAINER='kian-studio-studio-1', PROOF=PRIVATE+'/publisher-rehearsal.json';
const safeEnv={PATH:'/usr/local/bin:/usr/bin:/bin',HOME,LANG:'C.UTF-8',CI:'true',VERCEL_TELEMETRY_DISABLED:'1'};
const hash=b=>createHash('sha256').update(b).digest('hex');
const isSha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const isDeployment=s=>typeof s==='string'&&/^dpl_[A-Za-z0-9]{1,100}$/.test(s);
class SafeWorkerError extends Error{}
function require(ok,msg){if(!ok)throw new SafeWorkerError(msg)}
function json(p){return JSON.parse(readFileSync(p,'utf8'))}
function command(bin,args,{cwd=SOURCE,env=safeEnv,input,timeout=120000,maxBuffer=4*1024*1024}={}){
 // Do not log stdout/stderr from commands that may contain credentials.
 return execFileSync(bin,args,{cwd,env,input,encoding:'utf8',timeout,maxBuffer,stdio:['pipe','pipe','pipe']}).trim();
}
function docker(args,opts){return command('/usr/bin/docker',args,opts)}
function rootControlled(p){
 // Prevent a privileged worker executing a symlink or user-writable source checkout.
 const absolute=resolve(p);
 require(realpathSync(absolute)===absolute,'Symlinked worker path');
 for(let current=absolute;;current=dirname(current)){
  const s=lstatSync(current);require(s.uid===0&&(s.mode&0o022)===0,'Worker path must be root controlled');
  if(current==='/')break;
 }
 return absolute;
}
export function deploymentURL(value){
 require(typeof value==='string'&&/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(value),'Invalid candidate URL');
 return value;
}
export function assertDeployment(data,target,expectedURL){
 require(data&&isDeployment(data.id)&&data.projectId===target.id&&data.name===target.name&&data.readyState==='READY'&&data.target==='production','Deployment identity or state mismatch');
 if(expectedURL)require('https://'+data.url===expectedURL,'Candidate URL mismatch');
 return data.id;
}
export function aliasDeployment(data,target){
 require(data?.projectId===target.id,'Alias belongs to another project');
 const id=data.deploymentId??data.deployment?.id;
 require(isDeployment(id),'Missing alias deployment ID');
 return id;
}
export function pagePath(relative){
 require(typeof relative==='string'&&relative&&!relative.startsWith('/')&&!relative.split('/').some(s=>!s||s==='.'||s==='..'),'Unsafe public path');
 const parts=relative.split('/').map(encodeURIComponent);
 if(parts.at(-1)==='index.html')return '/'+parts.slice(0,-1).join('/')+(parts.length>1?'/':'');
 return '/'+parts.join('/');
}
function expectedCsp(root){
 const headers=readFileSync(join(root,'_headers'),'utf8').split('\n').map(l=>l.trim()).filter(l=>l.startsWith('Content-Security-Policy: '));
 require(headers.length===1,'Missing generated security policy');return headers[0].slice('Content-Security-Policy: '.length);
}
async function retry(fn,attempts=4){
 let error;for(let i=0;i<attempts;i++){try{return await fn()}catch(e){error=e;if(i<attempts-1)await delay(2000*(i+1))}}throw error;
}
async function responseBytes(response,expectedBytes){
 require(Number.isSafeInteger(expectedBytes)&&expectedBytes>=0&&expectedBytes<=50*1024*1024,'Unsupported verification size');
 const chunks=[];let n=0;
 if(response.body)for await(const chunk of response.body){n+=chunk.length;require(n<=expectedBytes,'Unexpected response size');chunks.push(Buffer.from(chunk))}
 require(n===expectedBytes,'Response size mismatch');return Buffer.concat(chunks);
}
export async function verifyFile(fetcher,origin,path,expected,headers={},status=200,csp){
 const response=await fetcher(origin+path,{headers,redirect:'manual',signal:AbortSignal.timeout(30000)});
 require(response.status===status,'Unexpected HTTP status');
 if(csp){
  require(response.headers.get('content-security-policy')===csp,'CSP header mismatch');
  require(response.headers.get('x-content-type-options')==='nosniff'&&response.headers.get('x-frame-options')==='SAMEORIGIN'&&response.headers.get('referrer-policy')==='strict-origin-when-cross-origin'&&response.headers.get('permissions-policy')==='camera=(), microphone=(), geolocation=()','Security header mismatch');
 }
 const bytes=await responseBytes(response,expected.bytes);
 require(hash(bytes)===expected.sha256,'Public file checksum mismatch');
}
async function verifyRedirect(fetcher,origin,path,status,destination,headers){
 const response=await fetcher(origin+path,{headers,redirect:'manual',signal:AbortSignal.timeout(20000)});
 await response.body?.cancel();
 require(response.status===status,'Redirect status mismatch');
 const location=response.headers.get('location');
 require(location&&new URL(location,origin).href===new URL(destination,origin).href,'Redirect target mismatch');
}
export async function verifySite({fetcher=fetch,build,lang,origin,headers={},publicMode=false}){
 const release=json(join(build,'release.json')),manifest=json(join(build,'checksums.json'));
 const prefix='sites/'+lang+'/',root=join(build,'sites',lang);
 const legacy=json(join(build,'legacy-redirects.json')),redirected=new Set(legacy.map(r=>r.old));
 const csp=expectedCsp(root),marker=release.id+'-'+release.digest.slice(0,12)+'-'+release.commit.slice(0,12)+'\n';
 const check=(path,expected,status=200,policy)=>retry(()=>verifyFile(fetcher,origin,path,expected,headers,status,policy));
 await check('/__kian_release.txt',{bytes:Buffer.byteLength(marker),sha256:hash(marker)});
 // Validate all deployable files, including PDFs, CSS, JS, images, sitemap, RSS and every HTML page.
 for(const [key,expected] of Object.entries(manifest.files)){
  if(!key.startsWith(prefix))continue;
  const relative=key.slice(prefix.length);
  if(relative==='_headers')continue;
  if(relative==='404.html'){await check('/__kian_nonexistent_'+release.digest.slice(0,20),expected,404,csp);continue}
  const path=pagePath(relative);
  // The legacy article remains in the verified build, but its intentional
  // permanent redirect is tested below instead of expecting its old HTML.
  if(redirected.has(path))continue;
  await check(path,expected,200,relative.endsWith('.html')?csp:undefined);
  if(relative.endsWith('/index.html'))await retry(()=>verifyRedirect(fetcher,origin,path.slice(0,-1),308,path,headers));
 }
 for(const r of legacy){
  for(const path of [r.old,r.old.slice(0,-1),r.old+'index.html'])await retry(()=>verifyRedirect(fetcher,origin,path,301,r.target,headers));
  if(!publicMode){
   const u=new URL(r.target);require(u.origin==='https://blog.kiankhayat.me','Unexpected legacy destination');
   await retry(async()=>{const response=await fetcher(u.href,{redirect:'manual',signal:AbortSignal.timeout(20000)});await response.body?.cancel();require(response.status===200,'Legacy target unavailable')});
  }
 }
}
function bridge(action,args={}){
 const value=docker(['exec','-i',CONTAINER,'node','/app/publication-cli.mjs'],{input:JSON.stringify({action,...args}),timeout:30000});
 return JSON.parse(value);
}
function queueBridge(){
 return {claim:()=>bridge('claim'),claimRecovery:()=>bridge('claimRecovery'),finishRecovery:(id,verified)=>bridge('finishRecovery',{id,verified}),list:()=>bridge('list'),get:id=>bridge('get',{id}),targets:id=>bridge('targets',{id}),recovery:id=>bridge('recovery',{id}),interrupt:id=>bridge('interrupt',{id}),
 advance:(id,token,next)=>bridge('advance',{id,token,next}),
 recordTarget:(id,token,language,previous,candidate)=>bridge('recordTarget',{id,token,language,previous,candidate}),
 attest:(id,token,language,candidate,stage)=>bridge('attest',{id,token,language,candidate,stage}),
 fail:(id,token,reason)=>bridge('fail',{id,token,reason})};
}
export function createHostAdapter({commit,env=process.env,fetcher=fetch}){
 require(isSha(commit),'Invalid installed commit');
 const secret=env.VERCEL_TOKEN, builder=env.KIAN_BUILDER_IMAGE, vercel=env.KIAN_VERCEL_BIN||'/usr/local/bin/vercel';
 const bypass={en:env.KIAN_BYPASS_EN,fa:env.KIAN_BYPASS_FA,de:env.KIAN_BYPASS_DE};
 let work,baseline={};
 const current=()=>{
  require(readFileSync(PRIVATE+'/installed-sha','utf8').trim()===commit,'Installed source changed');
  const c=JSON.parse(docker(['inspect',CONTAINER]))[0];
  require(c?.Config?.Image==='kian-studio:'+commit&&c.Config.Labels?.['com.docker.compose.project']==='kian-studio'&&c.State?.Health?.Status==='healthy','Installed Studio not healthy or mismatched');
 };
 async function api(path){
  const u=new URL('https://api.vercel.com'+path);u.searchParams.set('teamId',TEAM_ID);
  const r=await fetcher(u.href,{headers:{Authorization:'Bearer '+secret},redirect:'error',signal:AbortSignal.timeout(20000)});
  require(r.ok,'Vercel API request failed');return r.json();
 }
 async function alias(lang){
  const target=TARGETS[lang],ids=[];
  for(const domain of target.domains){
   const data=await api('/v4/aliases/'+encodeURIComponent(domain));
   ids.push(aliasDeployment(data,target));
  }
  require(ids.every(id=>id===ids[0]),'Production domains are not on the same deployment');
  return ids[0];
 }
 function baselineChanged(){return Object.assign(Error('Production baseline changed'),{code:'PUBLICATION_BASELINE_CHANGED'})}
 async function assertBaseline(job,lang,candidate){
  current();if(await alias(lang)!==candidate.previous)throw baselineChanged();
 }
 function resourceCheck(){
  const m=readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)\s+kB/m);
  const disk=statfsSync(PRIVATE,{bigint:true});
  require(m&&Number(m[1])>=2097152&&disk.bavail*disk.bsize>=8589934592n,'Insufficient resources');
  require(!docker(['ps','-q','--filter','label=kian.studio.publication.builder=true']),'Previous builder still running');
 }
 function vcli(args,cwd=SOURCE,timeout=240000){
  return command(vercel,[...args,'--scope',TEAM_SLUG,'--no-color'],{cwd,timeout,env:{...safeEnv,VERCEL_TOKEN:secret}});
 }
 async function snapshotPrevious(lang,previous){
  const target=TARGETS[lang],d=await api('/v13/deployments/'+previous);
  require(assertDeployment(d,target)===previous,'Previous deployment identity mismatch');
  const origin=deploymentURL('https://'+d.url);
  const headers={'x-vercel-protection-bypass':bypass[lang],'x-vercel-skip-toolbar':'1'};
  const capture=async path=>{
   const response=await fetcher(origin+path,{headers,redirect:'manual',signal:AbortSignal.timeout(30000)});
   require(response.status===200,'Previous public file unavailable');
   const chunks=[];let n=0;
   if(response.body)for await(const chunk of response.body){n+=chunk.length;require(n<=4*1024*1024,'Previous public file too large');chunks.push(Buffer.from(chunk))}
   const body=Buffer.concat(chunks);
   require(body.length>0,'Empty previous public file');
   return {body,bytes:body.length,sha256:hash(body)};
  };
  const sitemap=await retry(()=>capture('/sitemap.xml')),canonical='https://'+target.domains[0];
  const paths=new Set(['/','/work/','/certificates/','/articles/','/sitemap.xml']);
  for(const match of sitemap.body.toString('utf8').matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)){
   const u=new URL(match[1].trim());
   require(u.origin===canonical&&!u.search&&!u.hash&&/^\/[A-Za-z0-9_./-]*$/.test(u.pathname)&&!u.pathname.split('/').includes('..'),'Invalid previous sitemap URL');
   paths.add(u.pathname);
  }
  require(paths.size<=500&&paths.size>=5,'Invalid previous sitemap size');
  const fingerprints={};
  for(const path of paths){
   const f=path==='/sitemap.xml'?sitemap:await retry(()=>capture(path));
   fingerprints[path]={bytes:f.bytes,sha256:f.sha256};
  }
  return fingerprints;
 }
 return {
  async recoverPrevious(job,rows){
   current();
   require(secret&&Object.values(bypass).every(Boolean)&&rows.length===3,'Missing recovery prerequisites');
   rootControlled(dirname(vercel));rootControlled(realpathSync(vercel));
   require(/(?:^|\s)69\.2\.0(?:\s|$)/.test(command(vercel,['--version'])),'Unexpected Vercel CLI version');
   const plan={},fingerprints={};
   // Inspect ALL aliases and previous/candidate identities before any production change.
   // An unrelated external deployment is not ours to overwrite.
   for(const [lang,target] of Object.entries(TARGETS)){
    const row=rows.find(r=>r.language===lang);
    require(row&&isDeployment(row.previous_id)&&isDeployment(row.candidate_id)&&row.previous_id!==row.candidate_id,'Missing recovery baseline');
    const p=await api('/v9/projects/'+target.id);
    require(p.id===target.id&&p.name===target.name&&(!p.link||p.autoAssignCustomDomains===false),'Recovery project changed');
    const candidate=await api('/v13/deployments/'+row.candidate_id);
    require(assertDeployment(candidate,target)===row.candidate_id,'Candidate identity mismatch');
    const live=await alias(lang);
    require([row.previous_id,row.candidate_id].includes(live),'Unknown external deployment; manual reconciliation required');
    plan[lang]=row;fingerprints[lang]=await snapshotPrevious(lang,row.previous_id);
   }
   for(const lang of Object.keys(TARGETS)){
    current();const row=plan[lang],live=await alias(lang);
    require([row.previous_id,row.candidate_id].includes(live),'Production changed during recovery');
    if(live!==row.previous_id){
     // No blind rollback-to-latest or retry of an ambiguous mutation.
     vcli(['promote',row.previous_id,'--yes'],SOURCE,180000);
     await retry(async()=>require(await alias(lang)===row.previous_id,'Recovery alias mismatch'));
    }
   }
   for(const [lang,target] of Object.entries(TARGETS)){
    const row=plan[lang];require(await alias(lang)===row.previous_id,'Recovery alias changed');
    for(const [path,fingerprint] of Object.entries(fingerprints[lang]))await retry(()=>verifyFile(fetcher,'https://'+target.domains[0],path,fingerprint,{'x-vercel-skip-toolbar':'1'}));
    require(await alias(lang)===row.previous_id,'Recovery alias changed during verification');
   }
  },
  async preflight(job,{createWork=true}={}){
   current();resourceCheck();
   require(secret&&Object.values(bypass).every(Boolean)&&/^sha256:[a-f0-9]{64}$/.test(builder||''),'Missing worker credentials or pinned builder image');
   rootControlled(dirname(vercel));rootControlled(realpathSync(vercel));require(/(?:^|\s)69\.2\.0(?:\s|$)/.test(command(vercel,['--version'])),'Unexpected Vercel CLI version');
   require(docker(['image','inspect','--format','{{.Id}}',builder])===builder,'Missing pinned builder');
   rootControlled(SOURCE);rootControlled(PRIVATE);rootControlled(HOME);
   require(command('/usr/bin/git',['-C',SOURCE,'rev-parse','HEAD'])===commit&&!command('/usr/bin/git',['-C',SOURCE,'status','--porcelain','--untracked-files=no']),'Worker source mismatch');
   const clam=BASE+'/publisher/clamav';rootControlled(clam);
   const daily=readdirSync(clam).filter(n=>/^daily\.(cvd|cld)$/.test(n)).map(n=>statSync(join(clam,n)).mtimeMs);
   require(daily.some(ts=>Date.now()-ts<48*3600000),'Malware database must be current');
   for(const [lang,target] of Object.entries(TARGETS)){
    const p=await api('/v9/projects/'+target.id);
    require(p.id===target.id&&p.name===target.name,'Vercel project identity mismatch');
    // A linked Git project can silently overwrite CMS output; refuse until an operator
    // has explicitly disabled automatic production assignment or disconnected Git.
    require(!p.link||p.autoAssignCustomDomains===false,'Production auto-deploy must be disabled first');
    for(const domain of target.domains){const d=await api('/v9/projects/'+target.id+'/domains/'+encodeURIComponent(domain));require(d.name===domain&&d.verified===true&&!d.redirect&&!d.gitBranch,'Invalid production domain mapping')}
    baseline[lang]=await alias(lang);
    const old=await api('/v13/deployments/'+baseline[lang]);assertDeployment(old,target);
   }
   if(createWork){const root=PRIVATE+'/publisher-jobs';mkdirSync(root,{recursive:true,mode:0o700});rootControlled(root);work=mkdtempSync(join(root,'job-'+job.id+'-'));}
   return {...baseline};
  },
  async checkAccess(){
   const currentIds=await this.preflight({id:0},{createWork:false});
   for(const [lang,target] of Object.entries(TARGETS)){
    const fingerprints=await snapshotPrevious(lang,currentIds[lang]);
    for(const [path,fingerprint] of Object.entries(fingerprints))await retry(()=>verifyFile(fetcher,'https://'+target.domains[0],path,fingerprint,{'x-vercel-skip-toolbar':'1'}));
    require(await alias(lang)===currentIds[lang],'Production changed during preflight');
   }
   return currentIds;
  },
  async backup(job){
   current();
   const dest='/data/backups/'+work.split('/').at(-1);
   docker(['exec',CONTAINER,'node','-e',"require('node:fs').mkdirSync('/data/backups',{recursive:true,mode:448})"]);
   docker(['exec',CONTAINER,'node','/app/backup.mjs','create',dest],{timeout:180000});
   const expected=JSON.parse(docker(['exec',CONTAINER,'node','/app/backup.mjs','verify',dest]));
   const local=join(work,'backup');mkdirSync(local,{mode:0o700});
   docker(['cp',CONTAINER+':'+dest+'/.',local+'/'],{timeout:180000});
   require(hash(readFileSync(join(local,'studio.sqlite')))===expected.sha256,'Backup transfer checksum mismatch');
  },
  async export(job){
   current();const dest='/data/portfolio-'+work.split('/').at(-1),bundle=join(work,'bundle');
   docker(['exec',CONTAINER,'node','/app/portfolio-export.mjs',String(job.release_id),dest],{timeout:180000});
   mkdirSync(bundle,{mode:0o700});docker(['cp',CONTAINER+':'+dest+'/.',bundle+'/'],{timeout:180000});
   const m=json(join(bundle,'manifest.json'));require(m.id===job.release_id&&m.digest===job.digest,'Approved bundle identity mismatch');
   return bundle;
  },
  async build(job,bundle){
   current();resourceCheck();const output=join(work,'build-output');mkdirSync(output,{mode:0o700});const build=join(output,'build');
   const name='kian-publication-build-'+job.id;
   const args=['run','--rm','--init','--pull','never','--name',name,'--label','kian.studio.publication.builder=true','--memory=1400m','--memory-swap=1800m','--cpus=1','--pids-limit=256','--cap-drop=ALL','--security-opt=no-new-privileges',
    '--mount','type=bind,src='+SOURCE+',dst=/source,readonly','--mount','type=bind,src='+bundle+',dst=/bundle,readonly',
    '--mount','type=bind,src='+output+',dst=/output','--mount','type=bind,src='+BASE+'/publisher/clamav,dst=/var/lib/clamav,readonly',
    '--workdir','/source',builder,'bash','-euo','pipefail','-c',
    'git config --global --add safe.directory /source; mkdir -p /tmp/bootstrap; git archive HEAD | tar -x -C /tmp/bootstrap; npm ci --prefix /tmp/bootstrap --omit=dev --no-audit --no-fund; node /tmp/bootstrap/studio/portfolio-build.mjs /bundle /output/build'];
   // Only the approved bundle and trusted source are readable in the container;
   // the output mount excludes the private backup and other job metadata.
   docker(args,{timeout:45*60*1000,maxBuffer:16*1024*1024});
   const m=json(join(build,'release.json'));require(m.id===job.release_id&&m.digest===job.digest&&m.commit===commit,'Build identity mismatch');
   return build;
  },
  async package(job,build){
   current();const out=join(work,'package');
   command('/usr/bin/python3',[join(SOURCE,'studio/deploy/vercel-package.py'),build,out],{timeout:180000});
   return out;
  },
  async stage(job,pkg,lang){
   current();const target=TARGETS[lang],previous=baseline[lang],dir=join(pkg,lang);
   if(await alias(lang)!==previous)throw baselineChanged();
   writeFileSync(join(dir,'.vercel','project.json'),JSON.stringify({projectId:target.id,orgId:TEAM_ID,projectName:target.name}),{mode:0o600,flag:'wx'});
   let output;
   try{output=vcli(['deploy','--prebuilt','--prod','--skip-domain','--yes'],dir,600000)}
   catch(error){if(await alias(lang)!==previous)throw baselineChanged();throw error}
   if(await alias(lang)!==previous)throw baselineChanged();
   // CLI stdout is the deployment URL; no guessing from latest deployments.
   const url=deploymentURL(output);
   const data=await api('/v13/deployments/'+encodeURIComponent(new URL(url).hostname));
   const candidate=assertDeployment(data,target,url);require(candidate!==previous,'Candidate equals prior deployment');
   return {previous,candidate,url};
  },
  async verify(job,build,lang,target){
   current();const d=await api('/v13/deployments/'+target.candidate);require(assertDeployment(d,TARGETS[lang],target.url)===target.candidate,'Candidate changed');
   await verifySite({fetcher,build,lang,origin:deploymentURL(target.url),headers:{'x-vercel-protection-bypass':bypass[lang],'x-vercel-skip-toolbar':'1'}});
  },
  assertBaseline,
  async promote(job,lang,target){
   await assertBaseline(job,lang,target);
   vcli(['promote',target.candidate,'--yes'],SOURCE,180000);
   await retry(async()=>require(await alias(lang)===target.candidate,'Promotion alias mismatch'));
  },
  async publicCheck(job,build,lang,target){
   current();require(await alias(lang)===target.candidate,'Public alias changed');
   // The www hostname may have a canonical redirect; validate its mapping above,
   // then verify all content on the actual locale canonical hostname.
   await verifySite({fetcher,build,lang,origin:'https://'+TARGETS[lang].domains[0],headers:{'x-vercel-skip-toolbar':'1'},publicMode:true});
   require(await alias(lang)===target.candidate,'Public alias changed during verification');
  }
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 process.umask(0o077);
 try{
  require(process.getuid?.()===0,'Run from trusted root service');
  require(process.env.KIAN_WORKER_LOCKED==='1','Use the reviewed flock service wrapper');
  const commit=readFileSync(PRIVATE+'/installed-sha','utf8').trim();
  require(realpathSync(fileURLToPath(import.meta.url))===join(SOURCE,'studio/deploy/publication-host.mjs'),'Run from trusted installed checkout');
  const args=process.argv.slice(2);
  require(args.length===0||(args.length===1&&args[0]==='--check')||(args.length===2&&args[0]==='--rehearse'&&/^[1-9][0-9]{0,11}$/.test(args[1])),'Invalid worker invocation');
  const enabled=docker(['exec',CONTAINER,'node','-e',"process.stdout.write(process.env.STUDIO_PUBLICATION_ENABLED==='1'?'1':'0')"]);
  if(!args.length&&enabled!=='1')process.exit(0);
  const q=queueBridge(),adapter=createHostAdapter({commit});
  if(args[0]==='--check'){
   await adapter.checkAccess();console.log('PUBLISHER PREFLIGHT PASSED (read-only)');process.exit(0);
  }
  if(args[0]==='--rehearse'){
   require(enabled!=='1','Disable live publication before rehearsal');
   require(!q.list().some(j=>!['published','failed','cancelled'].includes(j.state)),'Active publication prevents rehearsal');
   rootControlled(PRIVATE);
   if(existsSync(PROOF)){require(lstatSync(PROOF).isFile()&&!lstatSync(PROOF).isSymbolicLink(),'Invalid proof path');unlinkSync(PROOF)}
   const snapshot=bridge('approvedRelease',{id:Number(args[1])});
   const proof=await rehearseRelease(adapter,snapshot,commit);
   const temp=PROOF+'.'+randomUUID();
   writeFileSync(temp,JSON.stringify(proof,null,2)+'\n',{mode:0o600,flag:'wx'});
   renameSync(temp,PROOF);
   console.log('PUBLISHER REHEARSAL PASSED (no promotion)');process.exit(0);
  }
  rootControlled(PROOF);require(json(PROOF).commit===commit,'Rehearsal required for installed revision');
  // flock proves no prior host worker is still running. A detached builder can
  // survive a killed client; leave its job untouched until the container exits.
  if(docker(['ps','-q','--filter','label=kian.studio.publication.builder=true']))process.exit(0);
  const interrupted=q.list().find(j=>['exporting','building','packaging','staging','verifying','promoting','public-check'].includes(j.state));
  if(interrupted){q.interrupt(interrupted.id);process.exit(0)}
  const stuck=q.list().find(j=>j.state==='recovery-required'&&q.recovery(j.id)?.state==='running');
  if(stuck){q.finishRecovery(stuck.id,false);process.exit(0)}
  const job=await recoverNext(q,adapter)||await publishNext(q,adapter,commit);
  if(job)console.log('Publication job '+job.id+': '+job.state+(job.reason?' ('+job.reason+')':''));
 }catch(error){console.error(error instanceof SafeWorkerError?'Publication worker: '+error.message:'Publication worker stopped; inspect durable job status before retrying');process.exitCode=1}
}
