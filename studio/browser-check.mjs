// Test-only loopback adapter. No production auth bypass; no real Google credentials.
import http from 'node:http';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {chromium} from '@playwright/test';
import sharp from 'sharp';
import {AxeBuilder} from '@axe-core/playwright';
import {openStore} from './store.mjs';
import {createStudio} from './server.mjs';
import {migrateLegacy} from './import-legacy.mjs';
import {importLegacyArticles} from './blog-migration.mjs';
const db=openStore(':memory:');
migrateLegacy(new URL('../',import.meta.url).pathname,db);
db.pin('browser-test-owner');
const session=db.login('browser-test-owner');
db.save({language:'en',slug:'sample-draft',title:'Sample draft',summary:'Private summary',body:'Private body',status:'draft'});
const upstream=createStudio({owner:'fixture@gmail.com',subject:''},db);
const listen=s=>new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
await listen(upstream);
const proxy=http.createServer((req,res)=>{
 const headers={...req.headers,host:req.headers['x-studio-test-blog']==='1'?'blog.kiankhayat.me':'manage.kiankhayat.me'};
 delete headers['x-studio-test-blog'];
 if(headers['x-studio-test-session']==='fixture')headers.cookie='__Host-studio-session='+session;
 delete headers['x-studio-test-session'];
 if(headers.origin==='http://127.0.0.1:'+proxy.address().port)headers.origin='https://manage.kiankhayat.me';
 const forward=http.request({hostname:'127.0.0.1',port:upstream.address().port,path:req.url,method:req.method,headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
 forward.on('error',()=>{res.writeHead(502);res.end()});req.pipe(forward);
});
await listen(proxy);
const origin='http://127.0.0.1:'+proxy.address().port;
const browser=await chromium.launch();
mkdirSync('studio-test-results',{recursive:true});
try{
 const guest=await browser.newPage({viewport:{width:390,height:844}});
 const login=await guest.goto(origin);
 assert.equal(login.status(),401);
 assert.equal(await guest.getByRole('link',{name:'ورود با Google'}).getAttribute('href'),'/auth/google');
 await guest.screenshot({path:'studio-test-results/login.png',fullPage:true});
 await guest.close();
 const context=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'light',extraHTTPHeaders:{'x-studio-test-session':'fixture'}});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);
 await page.locator('html[data-theme=light]').waitFor();
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
 assert.equal(await page.getByRole('link',{name:'نمای کلی'}).getAttribute('aria-current'),'page');
 await page.screenshot({path:'studio-test-results/dashboard-light.png',fullPage:true});
 await page.locator('[data-theme-toggle]').click();
 await page.locator('html[data-theme=dark]').waitFor();
 await page.reload();await page.locator('html[data-theme=dark]').waitFor();
 await page.screenshot({path:'studio-test-results/dashboard-dark.png',fullPage:true});
 for(const width of [1440,820,390,320]){
  await page.setViewportSize({width,height:900});
  for(const path of ['/','/profile','/projects','/certificates','/media','/inventory','/articles','/articles/new','/portfolio','/projects/new']){
   const r=await page.goto(origin+path);
   assert.equal(r.status(),200,path);
   assert.equal(await page.locator('h1').count(),1,path);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path+' overflow at '+width);
  }
 }
 await page.setViewportSize({width:390,height:844});
 await page.goto(origin);
 const toggle=page.locator('[data-nav-toggle]');
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 await page.getByRole('link',{name:'مقاله‌ها',exact:true}).click();
 await page.getByRole('searchbox').fill('sample');
 await page.getByRole('button',{name:'فیلتر'}).click();
 assert.equal(await page.getByRole('link',{name:/Sample draft/}).count(),1);
 await page.getByRole('link',{name:'مقاله جدید'}).click();
 await page.getByLabel('عنوان',{exact:true}).fill('تست مقاله');
 await page.getByLabel('خلاصه',{exact:true}).fill('خلاصه آزمون');
 await page.getByLabel('متن مقاله',{exact:true}).fill('متن آزمایشی');
 await page.getByLabel('شناسه URL').fill('browser-test');
 const articlePost=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/articles/new'));
 await page.getByRole('button',{name:'ذخیره پیش‌نویس'}).click();
 const articleResponse=await articlePost;assert.equal(articleResponse.status(),303,'Article POST failed: '+articleResponse.status());
 await page.getByText('تغییرات ذخیره شد.',{exact:true}).waitFor();
 assert.equal(db.list().find(r=>r.slug==='browser-test').status,'draft');
 await page.screenshot({path:'studio-test-results/editor-mobile.png',fullPage:true});
 const articleId=db.list().find(r=>r.slug==='browser-test').id;
 await page.locator('textarea[name=body]').fill('## عنوان\n\nمتن ذخیره خودکار');
 await page.getByText('نسخه خصوصی به‌صورت خودکار ذخیره شد.',{exact:true}).waitFor();
 assert.equal(db.workspace(articleId).data.body,'## عنوان\n\nمتن ذخیره خودکار');
 assert.equal(db.find(articleId).body,'متن آزمایشی');
 await page.reload();
 await page.getByRole('link',{name:'بازیابی ذخیره خودکار'}).click();
 assert.equal(await page.locator('textarea[name=body]').inputValue(),'## عنوان\n\nمتن ذخیره خودکار');
 await page.screenshot({path:'studio-test-results/article-studio.png',fullPage:true});
 await page.goto(origin+'/profile');
 const portrait=page.locator('form[data-slot=light]');
 await portrait.waitFor();
 const png=await sharp({create:{width:80,height:120,channels:3,background:'#247650'}}).png().toBuffer();
 await portrait.locator('input[type=file]').setInputFiles({name:'portrait.png',mimeType:'image/png',buffer:png});
 await page.locator('canvas[data-crop-preview]').first().waitFor({state:'visible'});
 await portrait.locator('select').selectOption('north');
 await portrait.getByRole('button',{name:'ذخیره تصویر'}).click();
 await portrait.getByText('فایل ذخیره شد.',{exact:true}).waitFor();
 assert.match(db.catalog.get('profile','owner').data.portraits.light,/^uploads\//);
 await page.locator('textarea[name=bio_fa]').fill('متن جدید آزمایشی');
 await page.getByRole('button',{name:'ذخیره اطلاعات پروفایل'}).click();
 await page.getByText('اطلاعات پروفایل ذخیره شد.',{exact:true}).waitFor();
 assert.equal(db.catalog.get('profile','owner').data.bio.fa,'متن جدید آزمایشی');
 await page.screenshot({path:'studio-test-results/profile-mobile.png',fullPage:true});
 await page.goto(origin+'/certificates/new');
 await page.locator('input[name=name]').fill('Test Certificate');
 await page.locator('input[name=slug]').fill('browser-certificate');
 await page.locator('input[name=issuer]').fill('Test Issuer');
 await page.locator('input[name=date]').fill('Jan 2026');
 await page.locator('input[name=category]').fill('test');
 await page.locator('textarea[name=description]').fill('Test description');
 const certPost=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/certificates/new'));
 await page.getByRole('button',{name:'ذخیره مدرک',exact:true}).click();
 assert.equal((await certPost).status(),303);
 await page.getByText('مدرک ذخیره شد.',{exact:true}).waitFor();
 const certUpload=page.locator('form[data-cert-upload][data-slot=image]');
 await certUpload.locator('input[type=file]').setInputFiles({name:'certificate.png',mimeType:'image/png',buffer:png});
 await certUpload.getByRole('button',{name:'ذخیره تصویر مدرک'}).click();
 await certUpload.getByText('فایل ذخیره شد.',{exact:true}).waitFor();
 assert.match(db.catalog.get('certificate','browser-certificate').data.image,/^\/uploads\//);
 await page.screenshot({path:'studio-test-results/certificate-mobile.png',fullPage:true});
 for(const mode of ['dark','light']){
  if(await page.locator('html').getAttribute('data-theme')!==mode)await page.locator('[data-theme-toggle]').click();
  for(const path of ['/','/articles/new','/projects','/profile','/certificates','/certificates/new','/portfolio','/projects/new']){
   await page.goto(origin+path);
   const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
   assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],mode+' '+path);
  }
 }
 await page.goto(origin+'/portfolio');
 await page.locator('input[name=confirm]').check();
 const approval=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/portfolio'));
 await page.getByRole('button',{name:'تأیید نسخه انتشار',exact:true}).click();
 assert.equal((await approval).status(),303);
 assert.equal(db.portfolio.list().length,1);
 await page.screenshot({path:'studio-test-results/portfolio-approval.png',fullPage:true});
 await importLegacyArticles(db);
 const group=db.list().filter(a=>a.translation_group==='legacy-learning-german-as-a-developer-a-systems-approach');
 for(const a of group.filter(r=>['en','fa'].includes(r.language)))db.save({...db.find(a.id),status:'published'},a.id,a.revision,'browser-test');
 const blogContext=await browser.newContext({viewport:{width:390,height:844},colorScheme:'light',extraHTTPHeaders:{'x-studio-test-blog':'1'}});
 const journal=await blogContext.newPage();
 await journal.goto(origin+'/?ui=fa');
 assert.equal(await journal.locator('html').getAttribute('dir'),'rtl');
 assert.equal(await journal.locator('.journal-card').count(),2);
 await journal.locator('select[name=lang]').selectOption('fa');
 await journal.getByRole('button',{name:'اعمال فیلتر'}).click();
 await journal.waitForURL(/lang=fa/);
 assert.equal(await journal.locator('.journal-card').count(),1);
 await journal.locator('.journal-card h2 a').click();
 await journal.locator('.journal-toc').waitFor();
 assert.equal(await journal.locator('.translation-nav a').count(),2);
 assert.equal(await journal.locator('.translation-nav a[hreflang=de]').count(),0);
 await journal.screenshot({path:'studio-test-results/blog-article-fa.png',fullPage:true});
 for(const width of [320,390,1440]){
  await journal.setViewportSize({width,height:900});
  assert.ok(await journal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Blog detail overflow at '+width);
 }
 await journal.locator('[data-theme-toggle]').click();
 await journal.locator('html[data-theme=dark]').waitFor();
 await journal.locator('.translation-nav a[hreflang=en]').click();
 assert.equal(await journal.locator('html').getAttribute('dir'),'ltr');
 await journal.goto(origin+'/?ui=en');
 await journal.screenshot({path:'studio-test-results/blog-home-dark.png',fullPage:true});
 for(const path of ['/?ui=en','/fa/learning-german-as-a-developer-a-systems-approach/']){
  await journal.goto(origin+path);
  for(const mode of ['dark','light']){
   if(await journal.locator('html').getAttribute('data-theme')!==mode)await journal.locator('[data-theme-toggle]').click();
   const result=await new AxeBuilder({page:journal}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
   assert.deepEqual(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[],mode+' '+path);
  }
 }
 await blogContext.close();
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('Studio browser checks passed.');
}finally{
 await browser.close();
 await new Promise(r=>proxy.close(r));
 await new Promise(r=>upstream.close(r));
 db.close();
}
