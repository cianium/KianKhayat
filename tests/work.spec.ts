import {test,expect} from '@playwright/test';
import {expectedProjectCount,expectedFeaturedCount,expectedActionCount,expectedPrimaryCount} from './fixtures/project-catalog.mjs';
import {AxeBuilder} from '@axe-core/playwright';
import {parseHTML} from 'linkedom';
import {testPDF} from './fixtures/certificate.mjs';

test.beforeEach(async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  await page.route('**/github-contributions-api.jogruber.de/**',route=>route.abort());
});
async function ready(page:any,url:string) {
  await page.goto(url);
  // The preserved loader has an 8-second fallback plus its exit transition.
  await expect(page.locator('#page-loader')).toHaveCount(0,{timeout:10000});
}

test('project detail links, optional actions and language navigation',async({page})=>{
  await ready(page,'/work/');
  await expect(page.locator('.project-card')).toHaveCount(expectedProjectCount);
  await expect(page.locator('.project-card .project-actions a.primary')).toHaveCount(expectedPrimaryCount);
  await page.locator('.project-title a').first().click();
  await expect(page).toHaveURL(/\/work\/nightwalker-hub\/$/);
  await expect(page.locator('h1')).toHaveText('Nightwalker Hub');
  await expect(page.locator('.project-detail>.project-actions a')).toHaveCount(2);
  await expect(page.locator('.project-detail>.project-actions a[href="https://github.com/cianium/Nightwalker-"]')).toHaveCount(1);
  await expect(page.locator('#page-loader')).toHaveCount(0);
  for(const [lang,port] of [['fa',4324],['de',4323],['en',4322]]) {
    await page.locator('#lang-btn').click();await page.locator(`[data-lang="${lang}"]`).click();
    await expect(page).toHaveURL(`http://127.0.0.1:${port}/work/nightwalker-hub/`);
    await expect(page.locator('#page-loader')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('lang',String(lang));
    await expect(page.locator('.project-intro')).not.toBeEmpty();
  }
  await ready(page,'/work/personal-hq/');
  await expect(page.locator('.project-detail>.project-actions a')).toHaveCount(2);
  await expect(page.locator('.project-detail>.project-actions a').first()).toHaveText(/Source Code/);
  await expect(page.locator('.project-detail>.project-actions a').last()).toHaveText(/Live Demo/);
});

test('featured selection, thumbnails, detail layouts and accessibility',async({page})=>{
  test.setTimeout(90000);
  for(const [lang,port] of [['en',4322],['fa',4324],['de',4323]]) {
    await ready(page,`http://127.0.0.1:${port}/`);
    await expect(page.locator('.featured-card')).toHaveCount(expectedFeaturedCount);
    await page.locator('.featured-target[href="/work/personal-hq/"]').click();
    await expect(page.locator('#page-loader')).toHaveCount(0);
    await expect(page.locator('.project-detail>.project-cover img')).toHaveJSProperty('naturalWidth',1440);
    for(const width of [360,1280]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      for(const theme of ['light','dark']) {
        await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
        if(width===360)expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
      }
    }
    if(lang==='fa') {
      await page.setViewportSize({width:390,height:844});
      await page.screenshot({path:'docs/phase5/project-fa-dark.png',fullPage:true});
      await ready(page,'http://127.0.0.1:4324/');
      await page.locator('.featured-section').screenshot({path:'docs/phase5/featured-fa.png'});
    }
  }
});

async function certificateFixture(page:any,media:object) {
  await page.route('**/certificates/',async(route:any)=>{
    const response=await route.fetch();const {document}=parseHTML(await response.text());
    const script=document.getElementById('cert-data')!;const data=JSON.parse(script.textContent!);
    Object.assign(data[0],media);script.textContent=JSON.stringify(data).replace(/</g,'\\u003c');
    await route.fulfill({response,body:document.toString()});
  });
  await ready(page,'/certificates/');
  await page.locator('.cert-card [data-cert-preview]').first().click();
}
test('certificate image, PDF download, credential link and focus return',async({page})=>{
  await certificateFixture(page,{image:'/photo.jpg',pdf:'/test-certificate.pdf',credentialUrl:'https://example.com/credential'});
  await expect(page.locator('#cert-modal-img img')).toHaveJSProperty('naturalWidth',800);
  await expect(page.locator('#cert-file-actions a')).toHaveCount(3);
  await expect(page.locator('#cert-file-actions a').first()).toHaveAttribute('href','/test-certificate.pdf');
  const downloading=page.waitForEvent('download');await page.locator('.cert-lb-btn.primary').click();
  const download=await downloading;expect(download.suggestedFilename()).toBe('test-certificate.pdf');
  expect(await download.failure()).toBeNull();
  const stream=await download.createReadStream();let received='';
  for await(const chunk of stream!)received+=chunk.toString();
  expect(received).toBe(testPDF());
  await page.keyboard.press('Escape');await expect(page.locator('.cert-card [data-cert-preview]').first()).toBeFocused();
});
test('PDF-only preview and failed-image fallback keep the file reachable',async({page})=>{
  await certificateFixture(page,{pdf:'/test-certificate.pdf'});
  await expect(page.locator('#cert-modal-img object')).toHaveAttribute('data','/test-certificate.pdf');
  await expect(page.locator('#cert-file-actions a')).toHaveAttribute('href','/test-certificate.pdf');
  await page.keyboard.press('Escape');await expect(page.locator('#cert-modal-img object')).toHaveCount(0);
  await page.unroute('**/certificates/');
  await certificateFixture(page,{image:'/missing-test-image.png'});
  await expect(page.locator('#cert-modal-img')).toContainText('Preview unavailable');
  await expect(page.locator('#cert-file-actions a')).toHaveAttribute('href','/missing-test-image.png');
});

test('verified source and demo buttons remain correct as the project catalog grows',async({page})=>{
  const expected=[
    ['personal-hq','https://github.com/cianium/KianKhayat','https://kiankhayat.me'],
    ['nightwalker-hub','https://github.com/cianium/Nightwalker-','https://cianium.github.io/Nightwalker-/'],
  ];
  const languages=[
    [4322,'Source Code','Live Demo'],
    [4323,'Quellcode','Live-Demo'],
    [4324,'کد منبع','دموی زنده'],
  ] as const;
  for(const [port,sourceLabel,demoLabel] of languages){
    await ready(page,'http://127.0.0.1:'+port+'/work/');
    await expect(page.locator('.project-card')).toHaveCount(expectedProjectCount);
    await expect(page.locator('.project-card .project-actions a')).toHaveCount(expectedActionCount);
    await expect(page.locator('.project-card .detail-link')).toHaveCount(0);
    for(const [slug,source,demo] of expected){
      await ready(page,'http://127.0.0.1:'+port+'/work/'+slug+'/');
      const buttons=page.locator('.project-detail>.project-actions a');
      await expect(buttons).toHaveCount(2);
      await expect(buttons.nth(0)).toHaveAttribute('href',source);
      await expect(buttons.nth(1)).toHaveAttribute('href',demo);
      await expect(buttons.nth(0)).toContainText(sourceLabel);
      await expect(buttons.nth(1)).toContainText(demoLabel);
      await expect(page.locator('.project-original-links a')).toHaveCount(0);
    }
    await ready(page,'http://127.0.0.1:'+port+'/work/barber-shop/');
    await expect(page.locator('h1')).toContainText('Barbershop Cloud');
    await expect(page.locator('.project-detail>.project-cover img')).toHaveAttribute('src',/mw9ybp1f-2way4os6\.png/);
  }
});

test('Work and credentials are independent localized pages; framework metadata is visible',async({page})=>{
  test.setTimeout(90000);
  for(const [lang,port] of [['en',4322],['de',4323],['fa',4324]] as const){
    const origin='http://127.0.0.1:'+port;
    await ready(page,origin+'/work/');
    await expect(page.locator('#certs-grid')).toHaveCount(0);
    await expect(page.locator('.portfolio-card .portfolio-stack')).toHaveCount(expectedProjectCount);
    await expect(page.locator('.portfolio-card').filter({has:page.locator('a[href="/work/personal-hq/"]')}).locator('.portfolio-frameworks')).toContainText('Astro');
    await page.setViewportSize({width:360,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.locator('.work-hero-meta a[href="/certificates/"]').click();
    await expect(page).toHaveURL(origin+'/certificates/');
    await expect(page.locator('html')).toHaveAttribute('lang',lang);
    await expect(page.locator('#certs-grid')).toBeVisible();
    await expect(page.locator('.project-card')).toHaveCount(0);
    await ready(page,origin+'/work/personal-hq/');
    await expect(page.locator('.project-detail-stack .portfolio-frameworks')).toContainText('Astro');
  }
});

test('certificate detail routes, language switching and files without JavaScript',async({browser,page})=>{
 test.setTimeout(90000);
 const context=await browser.newContext({javaScriptEnabled:false});
 const staticPage=await context.newPage();
 for(const port of [4322,4323,4324]){
  const origin='http://127.0.0.1:'+port;
  await staticPage.goto(origin+'/certificates/');
  const link=staticPage.locator('.credential-actions a').first();
  const href=await link.getAttribute('href');
  expect(href).toMatch(/^\/certificates\/[a-z0-9-]+\/$/);
  await link.click();
  await expect(staticPage.locator('.credential-detail h1')).not.toBeEmpty();
  await expect(staticPage.locator('.credential-information dl')).toBeVisible();
  await expect(staticPage.locator('link[hreflang]')).toHaveCount(4);
  await staticPage.setViewportSize({width:360,height:800});
  expect(await staticPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await context.close();
 await ready(page,'/certificates/');
 await page.locator('#cert-search').fill('zz-no-match-zz');
 await expect(page.locator('[data-cert-empty]')).toBeVisible();
 await page.locator('#cert-search').fill('');
 await expect(page.locator('[data-cert-empty]')).not.toBeVisible();
});
