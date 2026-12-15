import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import sharp from 'sharp';
import {openStore} from './store.mjs';
import {editorialInput} from './articles.mjs';
import {articleHTML,referencedAssets,readingMinutes} from './article-format.mjs';
import {createStudio} from './server.mjs';
const form=()=>new URLSearchParams({title:'Test article',slug:'test-article',summary:'Summary',body:'## Heading\n\n**Bold**\n\n| A | B |\n| --- | --- |\n| C | D |',status:'draft',language:'en',format:'markdown',category:'Engineering',tags:'AI, AI, Web',translation_group:'test-group'});
test('bounded Markdown and HTML sanitize untrusted content',()=>{
 const a=editorialInput(form());
 assert.match(articleHTML(a),/<h2>Heading<\/h2>/);assert.match(articleHTML(a),/<strong>Bold<\/strong>/);assert.match(articleHTML(a),/<table>/);
 assert.equal(a.tags,'AI, Web');assert.equal(readingMinutes(a),1);
 const unsafe=articleHTML({format:'html',id:1,body:'<script>alert(1)</script><p onclick="x()">ok</p><a href="javascript:alert(1)">bad</a><img src="https://evil.example/x"><iframe src="https://evil.example"></iframe>'});
 assert.ok(!/script|onclick|javascript:|evil\.example|iframe/.test(unsafe));assert.match(unsafe,/<p>ok<\/p>/);
 assert.match(articleHTML({body:'<script>x</script>'}),/&lt;script&gt;/);
});
test('existing database migration preserves plain content and creates baseline history',()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-article-')),path=join(dir,'legacy.sqlite');
 const raw=new DatabaseSync(path);raw.exec("CREATE TABLE articles(id INTEGER PRIMARY KEY,language TEXT NOT NULL,slug TEXT NOT NULL,title TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,published_at TEXT,updated_at TEXT NOT NULL,UNIQUE(language,slug));INSERT INTO articles VALUES(1,'en','old','Old','Summary','<b>literal</b>','published','2025-01-01','2025-01-01');");raw.close();
 let db;
 try{db=openStore(path);const old=db.find(1);assert.equal(old.format,'plain');assert.equal(old.published_at,'2025-01-01');assert.match(articleHTML(old),/&lt;b&gt;/);assert.equal(db.history(1).length,1);db.close();db=openStore(path);assert.equal(db.history(1).length,1)}
 finally{db?.close();rmSync(dir,{recursive:true,force:true})}
});
test('private workspace, history, translations, scheduling and public media isolation',async()=>{
 const db=openStore(':memory:');
 try{
  const a=editorialInput(form()),id=db.save(a),bytes=await sharp({create:{width:32,height:16,channels:3,background:'#557755'}}).webp().toBuffer(),asset=db.addAsset(id,bytes,1);
  const sha=asset.split('/').at(-1).slice(0,-5);
  assert.equal(db.publicAsset(id,sha),undefined);
  assert.ok(db.asset(id,sha));
  db.save({...a,status:'published',body:'![Photo]('+asset+')',cover:asset,cover_alt:'Photo'},id,1,'owner');
  assert.ok(db.publicAsset(id,sha));assert.equal(referencedAssets(db.find(id)).size,1);
  db.saveWorkspace(id,{...a,title:'Private edit'},2);
  assert.equal(db.publicArticle('en','test-article').title,'Test article');assert.equal(db.workspace(id).data.title,'Private edit');
  assert.throws(()=>db.save(a,id,1),/Revision conflict/);
  assert.throws(()=>db.save({...a,slug:'changed'},id,2),/Published URLs/);
  assert.throws(()=>db.save({...a,slug:'duplicate-group'}));
  const translated=db.save({...a,language:'fa',slug:'translated'});assert.equal(db.find(translated).translation_group,'test-group');
  const f=form();f.set('slug','scheduled');f.set('translation_group','');f.set('status','scheduled');f.set('scheduled_at','2099-01-01T10:00');
  const scheduled=db.save(editorialInput(f));assert.equal(db.publicArticle('en','scheduled'),undefined);
  assert.equal(db.publishDue('2099-01-01T09:59:59.000Z'),0);assert.equal(db.publishDue('2099-01-01T10:00:00.000Z'),1);
  assert.equal(db.find(scheduled).status,'published');assert.equal(db.find(scheduled).published_at,'2099-01-01T10:00:00.000Z');
  assert.equal(db.publishDue('2099-01-01T11:00:00.000Z'),0);
  db.save({...a,status:'draft'},id,2,'owner');assert.equal(db.publicAsset(id,sha),undefined);assert.equal(db.workspace(id),undefined);
  assert.equal(db.version(id,2).status,'published');assert.equal(db.history(id).length,3);
 }finally{db.close()}
});
test('article HTTP preview and autosave require owner and CSRF; public assets only when referenced',async()=>{
 const db=openStore(':memory:');db.pin('owner');const session=db.login('owner'),csrf=db.session(session).csrf,cookie='__Host-studio-session='+session;
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,{host='manage.kiankhayat.me',method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))});req.on('error',reject);req.end(body);
 });
 const post=(path,f)=>request(path,{method:'POST',headers:{Cookie:cookie,Origin:'https://manage.kiankhayat.me','Content-Type':'application/x-www-form-urlencoded'},body:f.toString()});
 const blog=path=>request(path,{host:'blog.kiankhayat.me'});
 try{
  const f=form();f.set('csrf',csrf);
  assert.equal((await post('/articles/preview',f)).status,200);assert.equal(db.list().length,0);
  assert.equal((await post('/articles/new',f)).status,303);const id=db.list()[0].id;
  f.set('revision','1');f.set('title','Private autosave');const autosaved=await post('/articles/'+id+'/autosave',f);assert.equal(autosaved.status,200);f.set('workspace_token',JSON.parse(autosaved.body.toString()).token);assert.equal(db.find(id).title,'Test article');
  const bytes=await sharp({create:{width:32,height:16,channels:3,background:'#557755'}}).png().toBuffer();
  const upload=await request('/articles/'+id+'/assets',{method:'POST',headers:{Cookie:cookie,Origin:'https://manage.kiankhayat.me','X-Studio-CSRF':csrf,'X-Studio-Revision':'1','Content-Type':'application/octet-stream'},body:bytes});
  assert.equal(upload.status,200);const asset=JSON.parse(upload.body).path;
  assert.equal((await blog(asset)).status,404);assert.equal((await request(asset)).status,401);assert.equal((await request(asset,{headers:{Cookie:cookie}})).status,200);
  f.set('status','published');f.set('title','Published');f.set('body','![Photo]('+asset+')');f.set('seo_title','SEO title');
  assert.equal((await post('/articles/'+id,f)).status,303);
  const article=await blog('/en/test-article/');assert.equal(article.status,200);assert.match(article.body.toString(),/<title>SEO title/);assert.match(article.body.toString(),/<img/);
  assert.equal((await blog(asset)).status,200);
  f.set('title','Private change');f.set('revision','2');f.set('workspace_token','');assert.equal((await post('/articles/'+id+'/autosave',f)).status,200);
  assert.equal(db.find(id).title,'Published');
  f.set('csrf','wrong');assert.equal((await post('/articles/'+id+'/autosave',f)).status,403);
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('writer conversion is private and sanitized, explicit workspace save does not unpublish',async()=>{
 const db=openStore(':memory:');db.pin('owner');const session=db.login('owner'),csrf=db.session(session).csrf;
 const id=db.save({...editorialInput(form()),status:'published'});
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const post=(path,fields,{host='manage.kiankhayat.me',authenticated=true}={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:'POST',headers:{Host:host,Origin:'https://manage.kiankhayat.me','Content-Type':'application/x-www-form-urlencoded',...(authenticated?{Cookie:'__Host-studio-session='+session}:{})}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve({status:res.statusCode,body,headers:res.headers}))});req.on('error',reject);req.end(new URLSearchParams(fields).toString())
 });
 try{
  const unsafe={csrf,format:'html',body:'<script>evil()</script><p onclick="evil()">Text</p><img src="https://evil.example/x">',article_id:String(id)};
  assert.equal((await post('/articles/render',unsafe,{authenticated:false})).status,401);
  assert.equal((await post('/articles/render',{...unsafe,csrf:'wrong'})).status,403);
  const converted=await post('/articles/render',unsafe);assert.equal(converted.status,200);assert.equal(JSON.parse(converted.body).html,'<p>Text</p>');
  const data=form();data.set('csrf',csrf);data.set('revision','1');data.set('title','Private updated title');
  const workspace=await post('/articles/'+id+'/workspace',data);
  assert.equal(workspace.status,303);assert.equal(db.find(id).status,'published');assert.equal(db.find(id).title,'Test article');assert.equal(db.workspace(id).data.title,'Private updated title');
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('workspace compare-and-set prevents silent overwrite by another browser tab',()=>{
 const db=openStore(':memory:');
 try{
  const a=editorialInput(form()),id=db.save(a);
  const first=db.saveWorkspace(id,{...a,title:'Tab one'},1,'');
  assert.match(first,/^[a-f0-9-]{36}$/);
  assert.throws(()=>db.saveWorkspace(id,{...a,title:'Tab two'},1,''),/Workspace conflict/);
  assert.throws(()=>db.save(a,id,1,'owner',''),/Workspace conflict/);
  assert.throws(()=>db.discardWorkspace(id,1,''),/Workspace conflict/);
  const second=db.saveWorkspace(id,{...a,title:'Tab one updated'},1,first);
  assert.notEqual(first,second);
  assert.throws(()=>db.save(a,id,1,'owner',first),/Workspace conflict/);
  assert.equal(db.workspace(id).data.title,'Tab one updated');
  db.save({...a,title:'Final'},id,1,'owner',second);
  assert.equal(db.workspace(id),undefined);
  assert.equal(db.find(id).title,'Final');
 }finally{db.close()}
});
