import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {DOMParser,parseHTML} from 'linkedom';
import {openStore} from './store.mjs';
import {createStudio} from './server.mjs';
import {sitemap,feed,publicationDate,socialMetadata} from './blog-seo.mjs';
import {legacyRedirects,nginxRedirects} from './legacy-redirects.mjs';
import {collectLegacy} from './import-legacy.mjs';
import {importLegacyArticles} from './blog-migration.mjs';
const a={id:1,language:'en',slug:'example',title:'A & B </script>',summary:'Summary < > &',category:'Engineering',tags:'AI',translation_group:'group',published_at:'2026-10-14T12:00:00.000Z',updated_at:'2026-10-20T12:00:00.000Z'};
test('XML and social data preserve escaping, dates and canonical article identity',()=>{
 const legacy={...a,original_date:'April 2025',original_published_at:''};
 assert.equal(publicationDate(legacy),undefined);
 assert.equal(publicationDate({...legacy,original_published_at:'2025-04-03'}),'2025-04-03');
 const alt={...a,id:2,language:'fa',slug:'persian'};
 const sm=new DOMParser().parseFromString(sitemap([a,alt]),'text/xml');
 assert.equal(sm.querySelectorAll('url').length,2);
 assert.equal(sm.getElementsByTagName('xhtml:link').length,4);
 const rss=new DOMParser().parseFromString(feed([a,alt],'en'),'text/xml');
 assert.equal(rss.querySelectorAll('item').length,1);
 assert.equal(rss.querySelector('item>title').textContent,a.title);
 assert.equal(rss.querySelector('item>description').textContent,a.summary);
 assert.ok(feed([{...a,title:'Broken '+String.fromCharCode(0xd800)}]).includes('Broken '+String.fromCharCode(0xfffd)));
 assert.equal(rss.querySelector('item>guid').textContent,'https://blog.kiankhayat.me/en/example/');
 assert.doesNotMatch(feed([legacy]),/<pubDate>/);
 const meta=socialMetadata({title:a.title,description:a.summary,canonical:'https://blog.kiankhayat.me/en/example/',language:'en',article:legacy});
 assert.equal((meta.match(/<\/script>/g)||[]).length,1);
 const d=parseHTML('<html><head>'+meta+'</head><body></body></html>').document;
 const graph=JSON.parse(d.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
 const posting=graph.find(r=>r['@type']==='BlogPosting');
 assert.equal(posting.headline,a.title);assert.equal(posting.datePublished,undefined);
 assert.equal(posting.author['@id'],'https://kiankhayat.me/#person');
 assert.equal(d.querySelector('meta[property="og:url"]').getAttribute('content'),'https://blog.kiankhayat.me/en/example/');
});
test('migration maps only published original-language imported articles; redirect paths are exact',async()=>{
 const store=openStore(':memory:');
 try{
  // Simulate an originally published legacy URL independently of today's drafts.
 const {records,media}=collectLegacy(new URL('../',import.meta.url).pathname);
 const original=records.find(r=>r.key==='learning-german-as-a-developer-a-systems-approach');
 original.data.draft=false;
 original.raw=Buffer.from(JSON.stringify(original.data));
 store.catalog.importBatch(records,media);
  await importLegacyArticles(store);
  const slug='learning-german-as-a-developer-a-systems-approach';
  const en=store.list().find(r=>r.slug===slug&&r.language==='en'),fa=store.list().find(r=>r.slug===slug&&r.language==='fa');
  assert.deepEqual(store.portfolio.current().payload.legacyRedirects,{});
  store.save({...store.find(fa.id),status:'published'},fa.id,fa.revision);
  assert.deepEqual(store.portfolio.current().payload.legacyRedirects,{});
  store.save({...store.find(en.id),status:'published'},en.id,en.revision);
  const snapshot=store.portfolio.current().payload;
  const routes=legacyRedirects({active:true,articles:snapshot.posts,legacyRedirects:snapshot.legacyRedirects});
  assert.deepEqual(routes,[{old:'/articles/'+slug+'/',target:'https://blog.kiankhayat.me/en/'+slug+'/'}]);
  assert.match(nginxRedirects(routes),/location = \/articles\/learning-german-as-a-developer-a-systems-approach\/ \{ return 301 https:\/\/blog\.kiankhayat\.me\/en\//);
  assert.throws(()=>nginxRedirects([{old:'/articles/evil/;}',target:'https://evil.example/'}]),/Unsafe redirect/);
  assert.throws(()=>legacyRedirects({active:true,articles:[],legacyRedirects:snapshot.legacyRedirects}),/Invalid legacy redirect/);
  const current=store.find(en.id);store.save({...current,status:'draft'},en.id,current.revision);
  assert.deepEqual(store.portfolio.current().payload.legacyRedirects,{});
 }finally{store.close()}
});
test('public SEO HTTP surfaces exclude drafts and management data',async()=>{
 const db=openStore(':memory:');
 const id=db.save({...a,body:'Public body',status:'published'});
 db.save({...a,language:'fa',slug:'private-seo-draft',title:'PRIVATE SEO DRAFT',body:'PRIVATE SEO BODY',status:'draft'});
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const get=(path,host='blog.kiankhayat.me')=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:host}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}))});req.on('error',reject);req.end()
 });
 try{
  for(const path of ['/sitemap.xml','/rss.xml','/rss/en.xml','/rss/fa.xml','/en/example/']){
   const response=await get(path);assert.equal(response.status,200,path);
   assert.doesNotMatch(response.body,/PRIVATE SEO|private-seo-draft/);
  }
  // SEO noindex is independent of analytics eligibility. No saved or error page is tracked.
  const journal=await get('/journal/');assert.equal(journal.status,200);
  assert.match(journal.body,/noindex,follow/);
  for(const path of ['/journal/','/en/example/']){
   const response=await get(path);const doc=parseHTML(response.body).document;
   assert.equal(doc.querySelectorAll('script[src="/ga4-public.js"]').length,1,path);
   assert.ok(doc.body.hasAttribute('data-ga4-public'),path);
  }
  for(const path of ['/saved/','/en/not-found/','/fa/private-seo-draft/']){
   const response=await get(path);assert.doesNotMatch(response.body,/ga4-public\\.js|data-ga4-public/,path);
  }
  const ga4=await get('/ga4-public.js');assert.equal(ga4.status,200);assert.match(ga4.body,/G-HZW2DQYQKJ/);
  assert.notEqual((await get('/ga4-public.js','manage.kiankhayat.me')).status,200);
  const sitemapResponse=await get('/sitemap.xml');assert.match(sitemapResponse.headers['content-type'],/^application\/xml/);assert.match(sitemapResponse.body,/https:\/\/blog\.kiankhayat\.me\/en\/example\//);
  assert.match((await get('/rss/en.xml')).body,/<language>en<\/language>/);
  assert.doesNotMatch((await get('/rss/fa.xml')).body,/<item>/);
  const page=await get('/en/example/');assert.match(page.body,/BlogPosting/);assert.match(page.body,/property="og:title"/);
  assert.match(page.body,/href="https:\/\/blog\.kiankhayat\.me\/rss\/en\.xml"/);
  assert.equal((await get('/en/example')).status,308);assert.equal((await get('/en/example')).headers.location,'/en/example/');
  assert.equal((await get('/fa/private-seo-draft')).status,404);
  assert.match((await get('/robots.txt')).body,/Sitemap: https:\/\/blog\.kiankhayat\.me\/sitemap\.xml/);
  const admin=await get('/robots.txt','manage.kiankhayat.me');assert.match(admin.body,/Disallow: \//);assert.match(admin.headers['x-robots-tag'],/noindex/);
  assert.equal((await get('/sitemap.xml','manage.kiankhayat.me')).status,401);
  assert.equal((await get('/rss/EN.xml')).status,404);
  const current=db.find(id);db.save({...current,status:'draft'},id,current.revision);
  assert.doesNotMatch((await get('/sitemap.xml')).body,/\/en\/example\//);
  assert.equal((await get('/en/example/')).status,404);
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('unillustrated journal article receives a large branded fallback share image',()=>{
 const html=socialMetadata({title:'Example article',description:'Summary',canonical:'https://blog.kiankhayat.me/de/example/',language:'de',article:{id:1,title:'Example article',language:'de'}});
 assert.match(html,/https:\/\/de\.kiankhayat\.me\/social\/articles\.png/);
 assert.match(html,/property="og:image:width" content="1200"/);
 assert.match(html,/name="twitter:card" content="summary_large_image"/);
});
