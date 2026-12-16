import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {openStore} from './store.mjs';
import {createStudio} from './server.mjs';
import {migrateLegacy} from './import-legacy.mjs';
import {fileURLToPath} from 'node:url';
import {configuration} from './config.mjs';
test('publishing remains disabled unless explicitly enabled with trusted installed SHA',()=>{
 const env={GOOGLE_OWNER_EMAIL:'owner@gmail.com',GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y'};
 assert.equal(configuration(env).publicationEnabled,false);
 assert.throws(()=>configuration({...env,STUDIO_PUBLICATION_ENABLED:'1'}),/SHA/);
 assert.equal(configuration({...env,STUDIO_PUBLICATION_ENABLED:'1',STUDIO_RELEASE_SHA:'a'.repeat(40)}).publicationEnabled,true);
});
for(const enabled of [false,true])test('owner publication UI and origin/CSRF gates, enabled='+enabled,async()=>{
 const store=openStore(':memory:');migrateLegacy(fileURLToPath(new URL('../',import.meta.url)),store);
 store.pin('owner');const sid=store.login('owner'),csrf=store.session(sid).csrf,digest=store.portfolio.current().digest;
 const server=createStudio({owner:'owner@gmail.com',subject:'',publicationEnabled:enabled,publicationCommit:'a'.repeat(40)},store);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,form,headers={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:form?'POST':'GET',headers:{Host:'manage.kiankhayat.me',Cookie:'__Host-studio-session='+sid,Origin:'https://manage.kiankhayat.me','Content-Type':'application/x-www-form-urlencoded',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}))});req.on('error',reject);req.end(form?new URLSearchParams(form).toString():undefined);
 });
 try{
  const form={csrf,digest,confirm:'1',action:'publish'};
  assert.equal((await request('/portfolio',form,{Cookie:''})).status,401);
  assert.equal((await request('/portfolio',form,{Origin:'https://evil.example'})).status,403);
  assert.equal((await request('/portfolio',{...form,csrf:'invalid'})).status,403);
  assert.equal((await request('/portfolio',{...form,confirm:'0'})).status,400);
  const page=await request('/portfolio');assert.equal(page.status,200);assert.equal(page.body.includes('value="publish"'),enabled);
  const result=await request('/portfolio',form);
  assert.equal(result.status,enabled?303:503);
  if(enabled){
   const jobs=store.publication.list();assert.equal(jobs.length,1);assert.equal(jobs[0].state,'queued');
   await request('/portfolio',form);assert.equal(store.publication.list().length,1);
   const monitor=await request('/portfolio');assert(monitor.body.includes('در صف'));
   assert.equal((await request('/portfolio/cancel',{csrf,job:String(jobs[0].id)})).status,303);
   assert.equal(store.publication.get(jobs[0].id).state,'cancelled');
  }else assert.equal(store.publication.list().length,0);
  assert.equal((await request('/portfolio',{csrf,digest,confirm:'1'})).status,303);
 }finally{await new Promise(r=>server.close(r));store.close()}
});
