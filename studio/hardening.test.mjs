import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,appendFileSync,statSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import {openStore} from './store.mjs';
import {createBackup,verifyBackup,restoreBackup} from './backup.mjs';
import {createStudio} from './server.mjs';
import {configuration} from './config.mjs';
test('identity configuration changes revoke OAuth and sessions without silently transferring owner',()=>{
 const db=openStore(':memory:');
 try{
  const config={owner:'owner@gmail.com',subject:'',clientId:'client'};
  db.pin('owner');const legacy=db.login('owner');
  assert.equal(db.bindIdentity(config),true);assert.equal(db.session(legacy),undefined);
  const s=db.login('owner'),o=db.startOAuth();
  assert.equal(db.bindIdentity(config),false);assert.ok(db.session(s));
  assert.equal(db.bindIdentity({...config,owner:'new@gmail.com'}),true);
  assert.equal(db.session(s),undefined);assert.equal(db.takeOAuth(o.id),undefined);assert.equal(db.owner(),'owner');assert.equal(db.pin('other'),false);
  assert.throws(()=>configuration({GOOGLE_OWNER_EMAIL:'not-an-email@gmail.com',GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y',PORT:'99999'}));
 }finally{db.close()}
});
test('online SQLite backup retains draft, published and private content, clears credentials in copy, verifies restore',async()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-backup-')),path=join(root,'live.sqlite'),dir=join(root,'backup'),restored=join(root,'restored.sqlite');
 const db=openStore(path);
 try{
  db.pin('owner');const session=db.login('owner'),oauth=db.startOAuth();
  db.save({language:'en',slug:'published',title:'Published',summary:'Summary',body:'Public',status:'published'});
  const draft=db.save({language:'fa',slug:'private',title:'Private',summary:'Summary',body:'Secret',status:'draft'});
  const manifest=await createBackup(path,dir);
  assert.equal(manifest.sessions_revoked,true);assert.equal((statSync(join(dir,'studio.sqlite')).mode&0o777),0o600);
  assert.ok(!readFileSync(join(dir,'studio.sqlite')).includes(Buffer.from(oauth.verifier)));assert.ok(!readFileSync(join(dir,'studio.sqlite')).includes(Buffer.from(oauth.state)));
  assert.ok(db.session(session));assert.equal(db.takeOAuth(oauth.id).state,oauth.state);
  assert.equal((await verifyBackup(dir)).sha256,manifest.sha256);
  db.save({...db.find(draft),title:'Later edit'},draft,1);
  await restoreBackup(dir,restored);
  const copy=openStore(restored);
  try{assert.equal(copy.owner(),'owner');assert.equal(copy.session(session),undefined);assert.equal(copy.takeOAuth(oauth.id),undefined);assert.equal(copy.find(draft).title,'Private');assert.equal(copy.published().length,1);assert.equal(copy.history(draft).length,1)}finally{copy.close()}
  await assert.rejects(()=>restoreBackup(dir,restored),/unused/);
  appendFileSync(join(dir,'studio.sqlite'),'tamper');
  await assert.rejects(()=>verifyBackup(dir),/checksum/);
 }finally{db.close();rmSync(root,{recursive:true,force:true})}
});
test('OAuth state is single use, secure cookies and security headers are present',async()=>{
 const db=openStore(':memory:'),server=createStudio({owner:'owner@gmail.com',subject:'',clientId:'fixture'},db);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const get=(path,headers={})=>new Promise((resolve,reject)=>{const req=http.get({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'manage.kiankhayat.me',...headers}},res=>{res.resume();res.on('end',()=>resolve({status:res.statusCode,headers:res.headers}))});req.on('error',reject)});
 try{
  const start=await get('/auth/google');assert.equal(start.status,303);
  const url=new URL(start.headers.location);
  assert.equal(url.searchParams.has('login_hint'),false);
  assert.equal(url.origin,'https://accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('redirect_uri'),'https://manage.kiankhayat.me/auth/callback');
  const cookie=start.headers['set-cookie'][0];assert.match(cookie,/^__Host-studio-oauth=/);assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/);
  assert.equal((await get('/auth/callback?state=bad&code=fixture',{Cookie:cookie.split(';')[0]})).status,403);
  assert.equal((await get('/auth/callback?state='+url.searchParams.get('state')+'&code=fixture',{Cookie:cookie.split(';')[0]})).status,403);
  const health=await get('/healthz');assert.equal(health.status,200);assert.equal(health.headers['strict-transport-security'],'max-age=31536000');
  assert.equal((await get('/?q='+'x'.repeat(4100))).status,414);
 }finally{await new Promise(r=>server.close(r));db.close()}
});
