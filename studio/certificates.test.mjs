import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import {openStore} from './store.mjs';
import {migrateLegacy} from './import-legacy.mjs';
import {certificateInput,orderedCertificates,prepareCertificateImage} from './certificates.mjs';
import {createStudio} from './server.mjs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const form=()=>new URLSearchParams({slug:'test-certificate',name:'Test certificate',issuer:'Test issuer',date:'Jan 2026',category:'test',description:'Test description',emoji:'🎓',order:'20',credentialUrl:'https://example.com/verify',name_fa:'مدرک آزمایشی',date_fa:'ژانویه ۲۰۲۶'});
test('certificate input validates URL, month, stable slug and localized dates',()=>{
 const f=form(),d=certificateInput(f);
 assert.equal(d.translations.fa.date,'ژانویه ۲۰۲۶');assert.equal(d.date,'Jan 2026');
 f.set('slug','different');assert.equal(certificateInput(f,d).slug,d.slug);
 f.set('credentialUrl','javascript:alert(1)');assert.throws(()=>certificateInput(f));
 f.set('credentialUrl','https://example.com');f.set('date','February 2026');assert.throws(()=>certificateInput(f));
});
test('certificate image preserves aspect ratio and rejects invalid input',async()=>{
 const png=await sharp({create:{width:80,height:120,channels:3,background:'#557755'}}).png().toBuffer();
 const out=await prepareCertificateImage(png),meta=await sharp(out).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,80);assert.equal(meta.height,120);assert.equal(meta.exif,undefined);
 await assert.rejects(()=>prepareCertificateImage(Buffer.from('<svg onload=alert(1)>')));
});
test('private certificate lifecycle, revisions, media separation and attachment-only PDF',async()=>{
 const db=openStore(':memory:');migrateLegacy(root,db);db.pin('owner');
 const id=db.login('owner'),csrf=db.session(id).csrf,cookie='__Host-studio-session='+id;
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,{host='manage.kiankhayat.me',method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))});req.on('error',reject);req.end(body);
 });
 const post=(path,f)=>request(path,{method:'POST',headers:{Cookie:cookie,Origin:'https://manage.kiankhayat.me','Content-Type':'application/x-www-form-urlencoded'},body:f.toString()});
 const key='test-certificate',url='/certificates/edit/'+key,record=()=>db.catalog.get('certificate',key);
 const action=(a,rev=record().revision)=>post(url,new URLSearchParams({csrf,action:a,revision:String(rev)}));
 const upload=(slot,bytes,rev=record().revision,extra={})=>request(url+'/'+slot,{method:'POST',headers:{Cookie:cookie,Origin:'https://manage.kiankhayat.me','X-Studio-CSRF':csrf,'X-Studio-Revision':String(rev),'Content-Type':'application/octet-stream',...extra},body:bytes});
 try{
  assert.equal(orderedCertificates(db.catalog).length,8);
  assert.equal((await request('/certificates')).status,401);
  assert.equal((await request('/certificates/new',{host:'blog.kiankhayat.me',headers:{Cookie:cookie}})).status,404);
  const f=form();f.set('csrf','bad');assert.equal((await post('/certificates/new',f)).status,403);
  f.set('csrf',csrf);assert.equal((await post('/certificates/new',f)).status,303);
  assert.equal((await post('/certificates/new',f)).status,409);
  const old=record().revision;f.set('revision',String(old));f.set('name','Updated certificate');
  assert.equal((await post(url,f)).status,303);assert.equal(record().data.name,'Updated certificate');
  assert.equal((await action('archive',old)).status,409);
  assert.equal((await action('up')).status,303);assert.notEqual(orderedCertificates(db.catalog).at(-1).key,key);
  const png=await sharp({create:{width:80,height:120,channels:3,background:'#557755'}}).png().toBuffer();
  assert.equal((await upload('image',png,record().revision,{'X-Studio-CSRF':'bad'})).status,403);
  assert.equal((await upload('image',png)).status,200);
  assert.equal((await request(url+'/image',{headers:{Cookie:cookie}})).headers['content-type'],'image/webp');
  assert.equal((await request(url+'/image',{host:'blog.kiankhayat.me',headers:{Cookie:cookie}})).status,404);
  assert.equal((await request(url+'/image')).status,401);
  const pdf=db.catalog.mediaBySource('public/Kian-Khayat-CV.pdf');assert.ok(pdf);
  assert.equal((await upload('pdf',png)).status,400);
  assert.equal((await upload('pdf',Buffer.from(pdf.bytes))).status,200);
  const result=await request(url+'/pdf',{headers:{Cookie:cookie}});
  assert.equal(result.status,200);assert.match(result.headers['content-disposition'],/^attachment/);assert.equal(result.headers['cache-control'],'private, no-store');
  const media=record().data.pdf.slice(1);
  assert.equal((await action('remove-pdf')).status,303);assert.equal(record().data.pdf,undefined);assert.ok(db.catalog.mediaBySource(media));
  assert.equal((await action('archive')).status,303);assert.equal(record().status,'archived');
  assert.equal((await upload('image',png)).status,409);
  assert.equal((await action('restore')).status,303);assert.equal(record().status,'draft');
  assert.equal(db.catalog.history('certificate',key).length>=7,true);
 }finally{await new Promise(r=>server.close(r));db.close()}
});
