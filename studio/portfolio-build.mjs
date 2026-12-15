// Trusted operator CLI. Build to a new directory only. Never change live Nginx roots.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,existsSync,rmSync,renameSync,cpSync,writeFileSync,realpathSync,readFileSync,readdirSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,sep} from 'node:path';
import {applyBundle} from './portfolio-export.mjs';
import {legacyRedirects,nginxRedirects} from './legacy-redirects.mjs';
const [bundleArg,outputArg]=process.argv.slice(2);
if(!bundleArg||!outputArg)throw Error('Usage: node studio/portfolio-build.mjs PRIVATE_BUNDLE NEW_RELEASE_DIRECTORY');
const repo=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim()),bundle=realpathSync(bundleArg),output=resolve(outputArg);
if(existsSync(output)||output===repo||output.startsWith(repo+sep))throw Error('Choose a new release directory outside source checkout');
if(output===bundle||output.startsWith(bundle+sep))throw Error('Output must not be inside private bundle');
const commit=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const work=mkdtempSync(join(tmpdir(),'kian-build-')),archive=join(work,'source.tar'),source=join(work,'source');
const env={PATH:process.env.PATH,HOME:work,CI:'true',NODE_ENV:'development',LANG:'C.UTF-8',ASTRO_TELEMETRY_DISABLED:'1'};
let staging;
try{
 mkdirSync(source);
 execFileSync('git',['-C',repo,'archive','--format=tar','--output='+archive,commit],{stdio:'inherit'});
 execFileSync('tar',['-xf',archive,'-C',source],{stdio:'inherit'});
 const manifest=applyBundle(bundle,source,{scanPdf:file=>execFileSync('clamscan',['--no-summary','--',file],{stdio:'inherit',timeout:120000})});
 const run=(cmd,args)=>execFileSync(cmd,args,{cwd:source,env,stdio:'inherit',timeout:900000});
 run('npm',['ci']);run('npm',['run','check:projects']);run('npm',['run','build']);run('npm',['run','check:articles']);run('npm',['run','check:seo']);
 mkdirSync(dirname(output),{recursive:true});staging=mkdtempSync(join(dirname(output),'.kian-release-'));
 cpSync(join(source,'dist'),join(staging,'sites'),{recursive:true});
 // Astro copies repository-only markers from public/. They are unnecessary on Nginx.
 const removeMarkers=dir=>{for(const name of readdirSync(dir)){const path=join(dir,name);if(['.nojekyll','.gitkeep'].includes(name)){if(!lstatSync(path).isFile())throw Error('Invalid marker');rmSync(path)}else if(lstatSync(path).isDirectory())removeMarkers(path)}};
 removeMarkers(join(staging,'sites'));
 const redirects=legacyRedirects(JSON.parse(readFileSync(join(source,'src/data/studio-public.json'),'utf8')));
 writeFileSync(join(staging,'legacy-redirects.json'),JSON.stringify(redirects,null,2)+'\n');
 writeFileSync(join(staging,'legacy-redirects.conf'),nginxRedirects(redirects));
 writeFileSync(join(staging,'release.json'),JSON.stringify({id:manifest.id,digest:manifest.digest,commit,created_at:new Date().toISOString(),status:'built-not-deployed'},null,2)+'\n');
 const fileHashes={};
 const walk=(dir,relative='')=>{
  for(const name of readdirSync(dir).sort()){
   const path=join(dir,name),key=relative+name,stat=lstatSync(path);
   if(stat.isDirectory())walk(path,key+'/');
   else if(stat.isFile())fileHashes[key]={bytes:stat.size,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')};
   else throw Error('Unexpected release file type');
  }
 };
 walk(staging);
 writeFileSync(join(staging,'checksums.json'),JSON.stringify({schema:1,files:fileHashes},null,2)+'\n');
 if(existsSync(output))throw Error('Output already exists');
 renameSync(staging,output);staging=undefined;
 console.log('Verified build ready: '+output+' (not deployed)');
}finally{if(staging)rmSync(staging,{recursive:true,force:true});rmSync(work,{recursive:true,force:true})}
