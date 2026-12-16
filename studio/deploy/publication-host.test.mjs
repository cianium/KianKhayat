import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TARGETS,deploymentURL,assertDeployment,aliasDeployment,pagePath,verifyFile,verifySite} from './publication-host.mjs';
test('exact team project and deployment identity checks',()=>{
 const target=TARGETS.en,url='https://portfolio-test.vercel.app',id='dpl_example';
 const candidate={id,projectId:target.id,name:target.name,target:'production',readyState:'READY',url:'portfolio-test.vercel.app'};
 assert.equal(deploymentURL(url),url);assert.equal(assertDeployment(candidate,target,url),id);
 assert.throws(()=>assertDeployment({...candidate,projectId:TARGETS.fa.id},target,url));
 assert.throws(()=>assertDeployment({...candidate,target:null},target,url));
 assert.throws(()=>assertDeployment({...candidate,readyState:'BUILDING'},target,url));
 assert.throws(()=>deploymentURL('https://portfolio-test.vercel.app.evil.example'));
 assert.throws(()=>deploymentURL('https://portfolio-test.vercel.app/?token=secret'));
 assert.equal(aliasDeployment({projectId:target.id,deployment:{id}},target),id);
 assert.throws(()=>aliasDeployment({projectId:TARGETS.fa.id,deploymentId:id},target));
});
test('canonical paths and traversal rejection',()=>{
 assert.equal(pagePath('index.html'),'/');assert.equal(pagePath('work/beauty/index.html'),'/work/beauty/');
 assert.equal(pagePath('media/test image.webp'),'/media/test%20image.webp');
 assert.throws(()=>pagePath('../private'));assert.throws(()=>pagePath('/root'));
});
test('exact response bytes, security headers, status and no redirects',async()=>{
 const body='approved release',expected={bytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')};
 const csp="default-src 'none'",headers={'content-security-policy':csp,'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'};
 const fetcher=async(url,options)=>{assert.equal(url,'https://example.vercel.app/');assert.equal(options.redirect,'manual');return new Response(body,{status:200,headers})};
 await verifyFile(fetcher,'https://example.vercel.app','/',expected,{},200,csp);
 await assert.rejects(()=>verifyFile(async()=>new Response('wrong'),'https://example.vercel.app','/',expected));
 await assert.rejects(()=>verifyFile(async()=>new Response(body),'https://example.vercel.app','/',expected,{},200,csp),/CSP/);
 await assert.rejects(()=>verifyFile(async()=>new Response(null,{status:302,headers:{location:'https://evil.example'}}),'https://example.vercel.app','/',expected),/status/);
});

test('live verification respects intentional legacy blog redirects instead of expecting old page bytes',async t=>{
 const build=mkdtempSync(join(tmpdir(),'kian-redirect-check-'));t.after(()=>rmSync(build,{recursive:true,force:true}));
 const root=join(build,'sites','en');mkdirSync(root,{recursive:true});
 const csp="default-src 'none'",digest='a'.repeat(64),commit='b'.repeat(40);
 const headers={'content-security-policy':csp,'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'};
 const fingerprint=body=>({bytes:Buffer.byteLength(body),sha256:createHash('sha256').update(body).digest('hex')});
 const old='/articles/old-post/',target='https://blog.kiankhayat.me/en/old-post/',marker='1-'+digest.slice(0,12)+'-'+commit.slice(0,12)+'\n';
 writeFileSync(join(root,'_headers'),'/*\n  Content-Security-Policy: '+csp+'\n');
 writeFileSync(join(build,'release.json'),JSON.stringify({id:1,digest,commit}));
 writeFileSync(join(build,'checksums.json'),JSON.stringify({files:{'sites/en/index.html':fingerprint('home'),'sites/en/articles/old-post/index.html':fingerprint('old local article')}}));
 writeFileSync(join(build,'legacy-redirects.json'),JSON.stringify([{old,target}]));
 const calls=[],fetcher=async url=>{
  calls.push(url);const u=new URL(url);
  if(u.origin==='https://blog.kiankhayat.me')return new Response('blog post');
  if(u.pathname==='/__kian_release.txt')return new Response(marker);
  if([old,old.slice(0,-1),old+'index.html'].includes(u.pathname))return new Response(null,{status:301,headers:{location:target}});
  if(u.pathname==='/')return new Response('home',{headers});
  throw Error('Unexpected request');
 };
 await verifySite({fetcher,build,lang:'en',origin:'https://example.vercel.app'});
 assert(calls.includes('https://example.vercel.app'+old+'index.html'));assert(calls.includes(target));
});
