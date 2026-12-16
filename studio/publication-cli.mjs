// Local operator bridge. Read bounded JSON over stdin; never accept claim tokens in argv.
// Not a network endpoint. Only the trusted host worker may invoke this through docker exec.
import {openStore} from './store.mjs';
const chunks=[];let size=0;
try{
 for await(const chunk of process.stdin){size+=chunk.length;if(size>8192)throw Error('Request too large');chunks.push(chunk)}
 const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid request');
 const store=openStore(process.env.STUDIO_DB||'/data/studio.sqlite');
 try{
  const q=store.publication,{action,id,token,language,previous,candidate,stage,next,reason}=input;
  if(!['claim','claimRecovery','list'].includes(action)&&(!Number.isSafeInteger(id)||id<1))throw Error('Invalid job ID');
  let result;
  switch(action){
   case 'claim': result=q.claim();break;
   case 'claimRecovery': result=q.claimRecovery();break;
   case 'recovery': result=q.recovery(id);break;
   case 'finishRecovery': result=q.finishRecovery(id,input.verified);break;
   case 'interrupt': result=q.interrupt(id);break;
   case 'operatorReconcile': if(input.confirm!=='VERIFIED_ALL_PRODUCTION_DOMAINS')throw Error('Explicit operator verification required');result=q.reconcile(id);break;
   case 'list': result=q.list();break;
   case 'get': result=q.get(id);break;
   case 'approvedRelease': {const release=store.portfolio.get(id);result=release?{id:release.id,digest:release.digest}:null;break;}
   case 'targets': result=q.targets(id);break;
   case 'advance': result=q.advance(id,token,next);break;
   case 'recordTarget': q.recordTarget(id,token,language,previous,candidate);result=true;break;
   case 'attest': q.attest(id,token,language,candidate,stage);result=true;break;
   case 'fail': result=q.fail(id,token,reason);break;
   default: throw Error('Unsupported action');
  }
  process.stdout.write(JSON.stringify(result??null)+'\n');
 }finally{store.close()}
}catch{process.stderr.write('Publication command rejected\n');process.exitCode=1}
