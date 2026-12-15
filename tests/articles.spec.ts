import {test,expect} from '@playwright/test';
import {AxeBuilder} from '@axe-core/playwright';
const slug='why-discipline-is-the-ultimate-ai-advantage';
test.beforeEach(async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  await page.route('https://blog.kiankhayat.me/public/articles.json',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{version:1,articles:[]}}));
});
async function ready(page:any,url:string) {await page.goto(url);await expect(page.locator('#page-loader')).toHaveCount(0)}
test('retired samples have no public routes, feed entries or cards',async({page,request})=>{
 for(const port of [4322,4323,4324]){
  const base='http://127.0.0.1:'+port;
  await ready(page,base+'/articles/');
  await expect(page.locator('[data-index-empty]')).toBeVisible();
  expect((await request.get(base+'/articles/'+slug+'/')).status()).toBe(404);
  expect(await (await request.get(base+'/rss.xml')).text()).not.toContain(slug);
 }
});
test('unified article index shows live published covers and filters without displaying retired samples',async({page})=>{
  test.setTimeout(90000);
  await page.unroute('https://blog.kiankhayat.me/public/articles.json');
  const cover='/article-media/7/'+'a'.repeat(64)+'.webp';
  await page.route('https://blog.kiankhayat.me/public/articles.json',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{version:1,articles:[
    {language:'de',slug:'journal-test',title:'Technischer Artikel',summary:'Beispieltext',category:'Technik',cover,cover_alt:'Titelbild',featured:true},
    {language:'fa',slug:'journal-fa',title:'مقاله آزمایشی',summary:'متن نمونه',category:'فناوری'}
  ]}}));
  await page.route('https://blog.kiankhayat.me/article-media/**',route=>route.fulfill({status:404}));
  for(const [lang,port] of [['en',4322],['de',4323],['fa',4324]] as const){
    await ready(page,'http://127.0.0.1:'+port+'/articles/');
    await expect(page.locator('.journal-index-card')).toHaveCount(2);
    await expect(page.locator('.journal-index-card').first().locator('h3 a')).toHaveAttribute('href','https://blog.kiankhayat.me/de/journal-test/');
    await expect(page.locator('.article-card .article-cover-frame')).toHaveCount(0);
    await expect(page.locator('.journal-index-card .article-cover-art').last()).toBeVisible();
    await page.locator('[data-index-language]').selectOption('fa');
    await expect(page.locator('.journal-index-card:visible')).toHaveCount(1);
    await expect(page.locator('#articles-list')).not.toBeVisible();
    await page.locator('[data-index-language]').selectOption('');
    await expect(page.locator('.article-card:visible')).toHaveCount(0);
    await page.setViewportSize({width:360,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(page.locator('.journal-index-card:visible')).toHaveCount(2);
    if(lang==='fa')expect((await new AxeBuilder({page}).include('#page-articles').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  }
});
