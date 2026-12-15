// Read-only gate. Require exact main SHA and all required workflow checks.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const repo='cianium/KianKhayat',base='https://api.github.com/repos/'+repo;
const workflows=['Studio CI','Validate and build content','Browser E2E'];
export function evaluateRelease(sha,main,runs){
 if(!/^[a-f0-9]{40}$/.test(sha)||main!==sha)throw Error('Release SHA must equal origin/main');
 const report=[];
 for(const name of workflows){
  // Require the newest run for this exact SHA. A pending or failed rerun blocks deployment.
  const matches=runs.filter(r=>r.head_sha===sha&&r.name===name&&r.head_branch==='main').sort((a,b)=>b.id-a.id);
  const latest=matches[0];
  if(!latest||latest.status!=='completed'||latest.conclusion!=='success')throw Error('Release gate failed: '+name);
  report.push({name,id:latest.id});
 }
 return {sha,checks:report};
}
async function request(path){
 const r=await fetch(base+path,{headers:{Accept:'application/vnd.github+json','User-Agent':'Kian-Studio-Release','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw Error('GitHub API unavailable: '+r.status);
 return r.json();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const sha=process.argv[2];if(!/^[a-f0-9]{40}$/.test(sha||''))throw Error('Supply full commit SHA');
 const [main,result]=await Promise.all([request('/commits/main'),request('/actions/runs?head_sha='+sha+'&per_page=100')]);
 console.log(JSON.stringify(evaluateRelease(sha,main.sha,result.workflow_runs),null,2));
}
