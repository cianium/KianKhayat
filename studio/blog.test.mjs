import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {openStore} from './store.mjs';
import {migrateLegacy} from './import-legacy.mjs';
import {importLegacyArticles} from './blog-migration.mjs';
import {blogHome,blogDetail,direction,outline} from './blog.mjs';
import {createStudio} from './server.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
test('legacy import stages 12 variants, preserves dates/cover/source and never overwrites edits',async()=>{
 const db=openStore(':memory:');
 try{
  migrateLegacy(root,db);
  const initial=await importLegacyArticles(db);assert.deepEqual(initial,{groups:4,inserted:12});
  assert.equal(db.published().length,0);
  const rows=db.list(),a=rows.find(r=>r.language==='en'&&r.slug==='learning-german-as-a-developer-a-systems-approach');
  assert.equal(rows.length,12);assert.equal(db.find(a.id).original_date,'April 2025');assert.equal(db.find(a.id).original_published_at,'');assert.equal(db.find(a.id).published_at,null);
  assert.match(db.find(a.id).body,/<h3>Introduction<\/h3>/);
  const cover=rows.find(r=>r.language==='fa'&&r.slug==='why-discipline-is-the-ultimate-ai-advantage'),c=db.find(cover.id);
  assert.match(c.cover,/^\/article-media\//);assert.equal(c.original_published_at,'2026-10-14');assert.equal(c.original_updated_at,'2026-10-20');
  assert.equal(db.publicAsset(c.id,c.cover.split('/').at(-1).slice(0,-5)),undefined);
  db.save({...db.find(a.id),title:'Owner edit'},a.id,a.revision,'owner');
  assert.deepEqual(await importLegacyArticles(db),{groups:4,inserted:0});
  assert.equal(db.find(a.id).title,'Owner edit');assert.equal(db.find(a.id).original_date,'April 2025');
  assert.equal(db.catalog.get('legacyArticle',a.slug).data.title,'Learning German as a Developer: A Systems Approach');
 }finally{db.close()}
});
test('migration collision rolls back entire source group without overwriting existing article',async()=>{
 const db=openStore(':memory:');try{
  migrateLegacy(root,db);const slug='learning-german-as-a-developer-a-systems-approach';
  db.save({language:'fa',slug,title:'Existing',summary:'Summary',body:'Body',status:'draft'});
  await assert.rejects(()=>importLegacyArticles(db),/collision/);
  assert.equal(db.list().filter(r=>r.slug===slug).length,1);
  assert.equal(db.list().find(r=>r.slug===slug).title,'Existing');
 }finally{db.close()}
});
test('public journal filters and outline are escaped and locale-aware',()=>{
 assert.equal(direction('fa'),'rtl');assert.equal(direction('ar'),'rtl');assert.equal(direction('de'),'ltr');assert.equal(direction('en'),'ltr');
 const a={id:1,language:'fa',slug:'test',title:'<script>عنوان</script>',summary:'خلاصه',body:'## عنوان\n\nمتن',format:'markdown',category:'فناوری',tags:'AI',published_at:'2026-01-01',translation_group:'group'};
 const b={...a,id:2,language:'en',slug:'test-en',title:'English'};
 const c={...b,id:3,slug:'related',translation_group:'other'};
 const html=blogHome([a,b,c],new URLSearchParams({ui:'fa',lang:'fa',q:'عنوان'}));
 assert.match(html,/<html lang="fa" dir="rtl">/);assert.match(html,/&lt;script&gt;عنوان/);assert.doesNotMatch(html,/href="\/en\/test-en\/"/);
 const detail=blogDetail(a,[a,b,c]);assert.match(detail,/href="#section-1"/);assert.match(detail,/id="section-1"/);assert.match(detail,/hreflang="en"/);assert.doesNotMatch(detail,/<script>عنوان/);
 assert.equal(outline({format:'html',body:'<h2 onclick="evil()">X</h2><script>evil()</script>'}).headings.length,1);
});
test('blog host lists only published articles, translations and assets',async()=>{
 const db=openStore(':memory:');migrateLegacy(root,db);await importLegacyArticles(db);
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const get=(path,headers={})=>new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'blog.kiankhayat.me',...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}))});req.on('error',reject);req.end()});
 try{
  for(const [suffix,host] of [['','kiankhayat.me'],['?ui=fa','fa.kiankhayat.me'],['?ui=de','de.kiankhayat.me'],['?ui=evil.example','kiankhayat.me']]){
   const redirect=await get('/'+suffix);assert.equal(redirect.status,302);assert.equal(redirect.headers.location,'https://'+host+'/articles/');
  }
  assert.equal((await get('/journal/')).status,200);
  assert.deepEqual(JSON.parse((await get('/public/articles.json')).body).articles,[]);
  const slug='why-discipline-is-the-ultimate-ai-advantage',rows=db.list().filter(a=>a.slug===slug);
  const en=rows.find(a=>a.language==='en'),fa=rows.find(a=>a.language==='fa');
  assert.equal((await get('/en/'+slug+'/')).status,404);
  assert.equal((await get(db.find(en.id).cover)).status,404);
  db.save({...db.find(en.id),status:'published'},en.id,en.revision);
  db.save({...db.find(fa.id),status:'published'},fa.id,fa.revision);
  const detail=await get('/fa/'+slug+'/');assert.equal(detail.status,200);assert.match(detail.body,/hreflang="en"/);assert.doesNotMatch(detail.body,/hreflang="de"/);
  assert.equal((await get(db.find(en.id).cover)).status,200);
  assert.equal((await get('/de/'+slug+'/')).status,404);
  const index=await get('/public/articles.json',{Origin:'https://fa.kiankhayat.me'});
  assert.equal(index.headers['access-control-allow-origin'],'https://fa.kiankhayat.me');
  assert.equal(index.headers['cache-control'],'no-store');
  const data=JSON.parse(index.body);assert.equal(data.articles.length,2);
  assert.ok(data.articles.every(a=>a.cover&&a.cover.startsWith('/article-media/')&&!Object.hasOwn(a,'body')&&!Object.hasOwn(a,'revision')));
  assert.equal((await get('/public/articles.json',{Origin:'https://evil.example'})).headers['access-control-allow-origin'],undefined);
  const current=db.find(fa.id);db.save({...current,status:'draft'},fa.id,current.revision);
  assert.equal(JSON.parse((await get('/public/articles.json')).body).articles.length,1);
  const unpublished=db.find(fa.id);db.save({...unpublished,status:'published'},fa.id,unpublished.revision);
  assert.equal((await get('/?lang=fa')).status,200);
  assert.match((await get('/?lang=fa')).body,/href="\/fa\//);assert.doesNotMatch((await get('/?lang=fa')).body,/href="\/en\/why-discipline/);
  assert.equal((await get('/blog.css')).status,200);assert.equal((await get('/blog-ui.js')).status,200);
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('journal footer links to the matching public privacy notice',()=>{
 const rows=[];
 for(const [ui,host] of [['en','kiankhayat.me'],['de','de.kiankhayat.me'],['fa','fa.kiankhayat.me']]){
  const html=blogHome(rows,new URLSearchParams({ui}));
  assert.ok(html.includes('href="https://'+host+'/privacy/"'));
 }
});

test('journal uses the shared portfolio chrome, original article routes and localized navigation',()=>{
 for(const [locale,host] of [['en','kiankhayat.me'],['de','de.kiankhayat.me'],['fa','fa.kiankhayat.me']]){
  const html=blogHome([],new URLSearchParams({ui:locale}));
  assert.match(html,/class="nav-logo"/);assert.match(html,/class="site-footer"/);
  assert.match(html,/id="theme-checkbox"/);assert.match(html,/href="\/portfolio-chrome.css"/);
  for(const path of ['/','/work/','/certificates/','/articles/','/contact/','/privacy/'])assert.ok(html.includes('href="https://'+host+path+'"'));
  assert.ok(html.includes('href="/saved/?ui='+locale+'"'));
  // Interface language choices are not evidence of translated article content.
  assert.doesNotMatch(html,/<a[^>]*hreflang=/);
 }
});


test('reference reading UI retains accessible journal routes, category controls and bookmarks',()=>{
 const a={id:1,language:'en',slug:'reading-ui',title:'Reading UI',summary:'Summary',body:'Body',format:'markdown',category:'Design',tags:'UI',published_at:'2026-01-01'};
 const home=blogHome([a]);
 assert.match(home,/reader-bottom-nav/);
 assert.match(home,/data-continue-reading hidden/);
 assert.match(home,/journal-category-tabs/);
 assert.match(home,/data-card-bookmark/);
 assert.match(home,/id="journal-search"/);
 assert.match(home,/id="journal-preferences"/);
 const detail=blogDetail(a,[a]);
 assert.match(detail,/<header class="detail-title"><div class="journal-cover/);
 assert.match(detail,/data-reader-bookmark/);
 assert.match(detail,/data-copy-link/);
});
