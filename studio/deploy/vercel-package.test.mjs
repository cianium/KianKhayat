import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./vercel-package.py',import.meta.url));
const csp="default-src 'none'; script-src 'self' 'sha256-fixture'; script-src-attr 'none'; frame-ancestors 'self'";
function fixture(t, options={}){
 const root=mkdtempSync(join(tmpdir(),'kian-vercel-test-')),release=join(root,'release'),out=join(root,'package'),files={};
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 function put(key,text){const file=join(release,key);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,text);const b=Buffer.from(text);files[key]={bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')};}
 put('release.json',JSON.stringify({id:3,digest:'a'.repeat(64),commit:'b'.repeat(40),status:'built-not-deployed'}));
 put('legacy-redirects.json',JSON.stringify(options.redirects??[{old:'/articles/old-post/',target:'https://blog.kiankhayat.me/en/old-post/'}]));
 put('legacy-redirects.conf','# fixture');
 for(const lang of ['en','fa','de']){
  for(const name of ['index.html','work/index.html','work/beauty/index.html','work/online-menu/index.html','certificates/index.html','articles/index.html','admin/index.html','404.html','robots.txt','sitemap.xml','rss.xml']){
   put('sites/'+lang+'/'+name,lang+' '+name);
  }
  put('sites/'+lang+'/_headers','/*\n  Content-Security-Policy: '+(options.csp??csp)+'\n');
 }
 writeFileSync(join(release,'checksums.json'),JSON.stringify({schema:1,files}));
 return {root,release,out,run:(destination=out)=>spawnSync('python3',[script,release,destination],{encoding:'utf8'})};
}
test('packages verified three-language release, routes, exact bytes and generated CSP',t=>{
 const f=fixture(t),r=f.run();assert.equal(r.status,0,r.stderr);
 for(const lang of ['en','fa','de']){
  const base=join(f.out,lang,'.vercel','output'),config=JSON.parse(readFileSync(join(base,'config.json')));
  assert.equal(config.version,3);
  assert.equal(config.routes[0].headers['Content-Security-Policy'],csp);
  assert(config.routes.some(r=>r.dest==='/work/beauty/index.html'));
  assert(config.routes.some(r=>r.status===301&&r.headers.Location==='https://blog.kiankhayat.me/en/old-post/'));
  assert.equal(config.routes.at(-1).status,404);
  assert.equal(readFileSync(join(base,'static','work','online-menu','index.html'),'utf8'),lang+' work/online-menu/index.html');
  assert.equal(readFileSync(join(base,'static','__kian_release.txt'),'utf8'),'3-aaaaaaaaaaaa-bbbbbbbbbbbb\n');
  assert(!existsSync(join(f.out,lang,'.vercel','project.json')));
 }
 assert.equal(JSON.parse(readFileSync(join(f.out,'package.json'))).status,'packaged-not-deployed');
 assert.notEqual(f.run().status,0);
});
test('rejects tampered release and leaves no output',t=>{
 const f=fixture(t);writeFileSync(join(f.release,'sites/en/index.html'),'modified');
 assert.notEqual(f.run().status,0);assert(!existsSync(f.out));
});
test('rejects unsafe CSP and off-domain redirects',t=>{
 const f=fixture(t,{csp:csp.replace("'self' 'sha256-fixture'","'self' 'unsafe-eval'")});
 assert.notEqual(f.run().status,0);assert(!existsSync(f.out));
 const g=fixture(t,{redirects:[{old:'/articles/old-post/',target:'https://example.com/en/old-post/'}]});
 assert.notEqual(g.run().status,0);assert(!existsSync(g.out));
});
test('rejects symlinks, private files and output inside release',t=>{
 const f=fixture(t);assert.notEqual(f.run(join(f.release,'package')).status,0);
 symlinkSync(join(f.release,'release.json'),join(f.release,'sites/en/private.json'));
 assert.notEqual(f.run().status,0);assert(!existsSync(f.out));
 const g=fixture(t);writeFileSync(join(g.release,'sites/fa/studio.sqlite'),'private');
 assert.notEqual(g.run().status,0);assert(!existsSync(g.out));
});
