import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import sharp from 'sharp';
import {openStore} from './store.mjs';
import {migrateLegacy} from './import-legacy.mjs';
import {projectInput,orderedProjects,prepareCover} from './projects.mjs';
import {createStudio} from './server.mjs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const form=()=>new URLSearchParams({slug:'new-project',title:'New project',summary:'Test summary',tags:'Node.js, SQLite',status:'Building',order:'10',emoji:'💻',colorA:'#DDB967',colorB:'#B08940',featured:'1',githubUrl:'https://github.com/example/project',liveUrl:'https://example.com',title_fa:'پروژه آزمایشی',summary_fa:'توضیحات آزمایشی'});
test('project input enforces safe URLs and stable slugs',()=>{
 const f=form(),d=projectInput(f);
 assert.equal(d.featured,true);assert.equal(d.translations.fa.title,'پروژه آزمایشی');assert.deepEqual(d.tags,['Node.js','SQLite']);
 f.set('slug','different');assert.equal(projectInput(f,d).slug,d.slug);
 f.set('githubUrl','javascript:alert(1)');assert.throws(()=>projectInput(f));
 f.set('githubUrl','https://example.com');f.set('order','-1');assert.throws(()=>projectInput(f));
});
test('cover is decoded and re-encoded preserving aspect ratio',async()=>{
 const png=await sharp({create:{width:160,height:80,channels:3,background:'#557755'}}).png().toBuffer();
 const out=await prepareCover(png),meta=await sharp(out).metadata();
 assert.equal(meta.format,'webp');assert.equal(meta.width,160);assert.equal(meta.height,80);assert.equal(meta.exif,undefined);
 await assert.rejects(()=>prepareCover(Buffer.from('<svg onload=alert(1)>')));
});
test('authenticated create, edit, feature, order, archive, restore and cover lifecycle',async()=>{
 const db=openStore(':memory:');migrateLegacy(root,db);db.pin('owner');
 const id=db.login('owner'),csrf=db.session(id).csrf,cookie='__Host-studio-session='+id;
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,{host='manage.kiankhayat.me',method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))});req.on('error',reject);req.end(body);
 });
 const post=(path,f)=>request(path,{method:'POST',headers:{Cookie:cookie,Origin:'https://manage.kiankhayat.me','Content-Type':'application/x-www-form-urlencoded'},body:f.toString()});
 const action=(key,action,rev)=>post('/projects/edit/'+key,new URLSearchParams({csrf,action,revision:String(rev)}));
 try{
  assert.equal((await request('/projects')).status,401);
  assert.equal((await request('/projects/new',{host:'blog.kiankhayat.me',headers:{Cookie:cookie}})).status,404);
  const f=form();f.set('csrf','bad');assert.equal((await post('/projects/new',f)).status,403);
  f.set('csrf',csrf);const result=await post('/projects/new',f);assert.equal(result.status,303,result.body.toString().slice(0,200));
  const key='new-project';let r=db.catalog.get('project',key);assert.equal(r.data.featured,true);
  assert.equal((await post('/projects/new',f)).status,409);
  f.set('revision',String(r.revision));f.set('title','Updated project');assert.equal((await post('/projects/edit/'+key,f)).status,303);
  r=db.catalog.get('project',key);assert.equal(r.data.title,'Updated project');
  assert.equal((await action(key,'feature',r.revision)).status,303);assert.equal(db.catalog.get('project',key).data.featured,false);
  assert.equal((await action(key,'feature',r.revision)).status,409);
  r=db.catalog.get('project',key);assert.equal((await action(key,'up',r.revision)).status,303);assert.notEqual(orderedProjects(db.catalog).at(-1).key,key);
  r=db.catalog.get('project',key);assert.equal((await action(key,'archive',r.revision)).status,303);assert.equal(db.catalog.get('project',key).status,'archived');
  r=db.catalog.get('project',key);assert.equal((await action(key,'restore',r.revision)).status,303);
  r=db.catalog.get('project',key);
  const bytes=await sharp({create:{width:64,height:32,channels:3,background:'#557755'}}).png().toBuffer();
  const cover='/projects/edit/'+key+'/cover',headers={Cookie:cookie,Origin:'https://manage.kiankhayat.me','X-Studio-CSRF':csrf,'X-Studio-Revision':String(r.revision),'Content-Type':'application/octet-stream'};
  assert.equal((await request(cover,{method:'POST',headers,body:bytes})).status,200);
  assert.equal((await request(cover,{method:'POST',headers,body:bytes})).status,409);
  assert.equal((await request(cover,{headers:{Cookie:cookie}})).headers['content-type'],'image/webp');
  assert.equal((await request(cover,{host:'blog.kiankhayat.me',headers:{Cookie:cookie}})).status,404);
  assert.equal((await request(cover)).status,401);
  assert.equal(db.catalog.history('project',key).length>=6,true);
  assert.equal(db.published().length,0);
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('editing imported project preserves translated metadata, custom link labels and equivalent URLs',()=>{
 const db=openStore(':memory:');try{
  migrateLegacy(root,db);
  const old=db.catalog.get('project','barber-shop').data;
  const f=new URLSearchParams();
  for(const k of ['title','summary','documentation','status','order','emoji','colorA','colorB','githubUrl','liveUrl'])f.set(k,String(old[k]??''));
  f.set('tags',old.tags.join(', '));f.set('featured',old.featured?'1':'0');
  for(const l of ['fa','de'])for(const k of ['title','summary','documentation'])f.set(k+'_'+l,old.translations[l]?.[k]||'');
  const next=projectInput(f,old);
  assert.deepEqual(next.links,old.links);
  for(const l of ['fa','de']){assert.deepEqual(next.translations[l].links,old.translations[l].links);assert.deepEqual(next.translations[l].tags,old.translations[l].tags);assert.equal(next.translations[l].status,old.translations[l].status)}
  f.set('liveUrl','https://new.example.com/');
  const changed=projectInput(f,old);assert.equal(changed.translations.fa.links[0].url,'https://new.example.com/');assert.equal(changed.translations.fa.links[0].label,old.translations.fa.links[0].label);
  f.set('liveUrl','http://example.com');assert.throws(()=>projectInput(f,old),/Invalid URL/);
 }finally{db.close()}
});

test('project presentation fields are localized, bounded and preserved on legacy saves',()=>{
 const f=form();
 f.set('frameworks','React 19, Astro');
 f.set('shortSummary','Short English card');
 f.set('shortSummary_fa','خلاصه کارت');
 f.set('coverAlt_fa','تصویر پروژه');
 f.set('sourceLabel_fa','کد پروژه');
 f.set('seoDescription_de','Eine Beschreibung');
 f.set('title_de','Projekt');
 f.set('tags_fa','فناوری, React 19');
 const d=projectInput(f);
 assert.deepEqual(d.frameworks,['React 19','Astro']);
 assert.equal(d.shortSummary,'Short English card');
 assert.equal(d.translations.fa.shortSummary,'خلاصه کارت');
 assert.equal(d.translations.fa.coverAlt,'تصویر پروژه');
 assert.equal(d.translations.fa.sourceLabel,'کد پروژه');
 assert.equal(d.translations.de.seoDescription,'Eine Beschreibung');
 assert.deepEqual(d.translations.fa.tags,['فناوری','React 19']);
 const preserved=projectInput(form(),d);
 assert.deepEqual(preserved.frameworks,d.frameworks);
 assert.equal(preserved.translations.fa.shortSummary,d.translations.fa.shortSummary);
 f.set('shortSummary','x'.repeat(361));assert.throws(()=>projectInput(f));
});

test('changing URLs and workflow status keeps remaining links, localized content and safe validation',()=>{
 const f=form(),d=projectInput(f);
 f.set('title_de','Projekt');f.set('summary_de','Deutsche Beschreibung');f.set('documentation_de','Technische Dokumentation');
 f.set('status_de','In Entwicklung');f.set('status_fa','در حال ساخت');
 const localized=projectInput(f,d);
 const edit=form();edit.set('status','Planned');edit.set('liveUrl','');edit.set('githubUrl','https://github.com/example/revised');edit.set('status_de','In Entwicklung');edit.set('status_fa','در حال ساخت');
 const changed=projectInput(edit,localized);
 assert.equal(changed.githubUrl,'https://github.com/example/revised');
 assert.equal(changed.liveUrl,undefined);
 assert.equal(changed.links.length,1);assert.equal(changed.links[0].primary,true);
 assert.equal(changed.translations.de.title,'Projekt');assert.equal(changed.translations.de.documentation,'Technische Dokumentation');
 assert.equal(changed.translations.de.status,'Geplant');assert.equal(changed.translations.fa.status,'برنامه‌ریزی شده');
 edit.set('status','Live');assert.throws(()=>projectInput(edit,localized),/demo URL/);
 edit.set('status','Planned');edit.set('githubUrl','https://github.com/example');assert.throws(()=>projectInput(edit,localized),/repository URL/);
});
