import {expectedProjectCount} from './fixtures/project-catalog.mjs';
import {test,expect} from '@playwright/test';
const heatmapURL='**/github-contributions-api.jogruber.de/**';
test.beforeEach(async({page})=>{
  await page.route('https://fonts.googleapis.com/**',route=>route.abort());
  await page.route(heatmapURL,route=>route.fulfill({json:{contributions:[{date:'2026-10-01',count:2,level:1},{date:'2026-10-02',count:5,level:3}]}}));
});
async function ready(page:any,path='/') {await page.goto(path);await expect(page.locator('#page-loader')).toHaveCount(0)}
async function language(page:any,lang:string){
  if(await page.locator('html').getAttribute('lang')===lang)return;
  await page.locator('#lang-btn').click();
  await page.locator(`[data-lang="${lang}"]`).click();
  await expect(page.locator('html')).toHaveAttribute('lang',lang);
  await expect(page.locator('#page-loader')).toHaveCount(0);
}

test('real routes, static content, navigation and browser history',async({page})=>{
  await ready(page,'/work/');await expect(page.locator('.project-card')).toHaveCount(expectedProjectCount);
  await page.reload();await expect(page.locator('#page-work')).toBeVisible();
  await page.locator('#page-loader').waitFor({state:'detached'});
  await page.locator('footer a[href="/articles/"]').click();await expect(page.locator('#page-articles h1')).toBeVisible();
  await page.goBack();await expect(page.locator('#page-work')).toBeVisible();
});
test('theme persists across reload and switches actual portrait',async({page})=>{
  await ready(page);await page.locator('.theme-switch').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#hero-avatar-img')).toHaveAttribute('src',/hero-dark/);
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#hero-avatar-img')).toHaveAttribute('src',/hero-dark/);
});
test('all languages, localized Persian hero name and changing skill modal content',async({page})=>{
  await ready(page);await language(page,'fa');await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('.hero-name')).toHaveText('کیان خیاط.');
  await page.locator('[data-skill="0"]').click();await expect(page.locator('#skill-modal-title')).toHaveText('پایتون');
  await page.keyboard.press('Escape');await expect(page.locator('[data-skill="0"]')).toBeFocused();
  await page.locator('[data-skill="1"]').click();await expect(page.locator('#skill-modal-title')).toHaveText('انگلیسی');
  await page.keyboard.press('Escape');await language(page,'de');
  await page.locator('[data-skill="1"]').click();await expect(page.locator('#skill-modal-title')).toHaveText('Englisch');
  await page.keyboard.press('Escape');await language(page,'en');await expect(page.locator('.hero-name')).toHaveText('Kian Khayat.');
});
test('mobile hero keeps the portrait opposite the name and the scroll cue inside its frame',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  for(const {port,name,rtl} of [
    {port:4322,name:'Kian Khayat.',rtl:false},
    {port:4323,name:'Kian Khayat.',rtl:false},
    {port:4324,name:'کیان خیاط.',rtl:true},
  ]) {
    await ready(page,`http://127.0.0.1:${port}/`);
    const title=page.locator('.hero-name'),portrait=page.locator('.hero-avatar'),hero=page.locator('.hero'),socials=page.locator('.hero-socials'),scroll=page.locator('.scroll-hint');
    await expect(title).toHaveText(name);
    await expect(socials.locator('a')).toHaveCount(6);
    await expect(socials.locator('a[href="https://t.me/shayranir"]')).toHaveCount(1);
    expect(await socials.evaluate(el=>getComputedStyle(el).justifyContent)).toBe('center');
    const iconSizes=await socials.locator('a').evaluateAll(els=>els.map(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,color:getComputedStyle(el).color,brand:getComputedStyle(el).getPropertyValue('--social-brand').trim()})));
    expect(iconSizes.every(s=>s.width===46&&s.height===46&&s.color==='rgb(255, 255, 255)'&&s.brand)).toBe(true);
    const [titleBox,portraitBox,heroBox,socialsBox,scrollBox]=await Promise.all([title.boundingBox(),portrait.boundingBox(),hero.boundingBox(),socials.boundingBox(),scroll.boundingBox()]);
    expect(titleBox&&portraitBox&&heroBox&&socialsBox&&scrollBox).toBeTruthy();
    expect(portraitBox!.width).toBeLessThanOrEqual(180);
    expect(Math.abs((titleBox!.y+titleBox!.height/2)-(portraitBox!.y+portraitBox!.height/2))).toBeLessThan(36);
    expect(rtl?portraitBox!.x<titleBox!.x:titleBox!.x<portraitBox!.x).toBe(true);
    expect(scrollBox!.y).toBeGreaterThan(socialsBox!.y+socialsBox!.height);
    expect(scrollBox!.y+scrollBox!.height).toBeLessThanOrEqual(heroBox!.y+heroBox!.height+1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});
test('localized résumé control downloads the packaged PDF',async({page,request})=>{
  for(const {port,label} of [
    {port:4322,label:'Download résumé'},
    {port:4323,label:'Lebenslauf herunterladen'},
    {port:4324,label:'دانلود رزومه'},
  ]) {
    await ready(page,`http://127.0.0.1:${port}/`);
    const link=page.locator('.hero-resume');
    await expect(link).toBeVisible();
    await expect(link).toHaveText(label);
    await expect(link).toHaveAttribute('href','/Kian-Khayat-CV.pdf');
    await expect(link).toHaveAttribute('download','Kian-Khayat-CV.pdf');
  }
  const response=await request.get('http://127.0.0.1:4322/Kian-Khayat-CV.pdf');
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('application/pdf');
  expect((await response.body()).subarray(0,5).toString()).toBe('%PDF-');
});
test('certificate timeline, category search, disabled missing download and modal focus trap',async({page})=>{
  await ready(page,'/certificates/');
  await expect(page.locator('.cert-card:visible')).toHaveCount(8);
  await page.locator('[data-filter="python"]').click();await expect(page.locator('.cert-card:visible')).toHaveCount(3);
  await page.locator('#cert-search').fill('Essentials 2');await expect(page.locator('.cert-card:visible')).toHaveCount(1);
  await page.locator('.cert-card:visible [data-cert-preview]').click();await expect(page.locator('#cert-modal-title')).toHaveText('Python Essentials 2');
  await expect(page.locator('.cert-lb-btn.primary')).toBeDisabled();
  await page.keyboard.press('Shift+Tab');await expect(page.locator('#cert-modal [data-close]').last()).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.locator('#cert-modal .modal-close')).toBeFocused();
});
test('journal fallback links to the original article in all languages',async({page})=>{
  await page.route('https://blog.kiankhayat.me/public/articles.json',route=>route.abort());
  for(const port of [4322,4323,4324]){
    await ready(page,'http://127.0.0.1:'+port+'/articles/');
    await expect(page.locator('.journal-index-title a')).toHaveAttribute('href','https://blog.kiankhayat.me/fa/building-shayran/');
    await expect(page.locator('[data-archive-section]')).toBeHidden();
  }
});
test('EmailJS success, failure, validation and duplicate submit use a mocked API',async({page})=>{
  let calls=0;let payload:any;let status=500;
  await page.route('https://api.emailjs.com/api/v1.0/email/send',async route=>{
    calls++;payload=route.request().postDataJSON();await route.fulfill({status,body:status===200?'OK':'Unavailable'});
  });
  await ready(page,'/contact/');await page.locator('#submit-btn').click();expect(calls).toBe(0);
  for(const [id,value] of Object.entries({'cf-name':'Test User','cf-email':'test@example.com','cf-subject':'Phase 2 check','cf-msg':'This request is intercepted and never sent.'}))await page.locator('#'+id).fill(value);
  await page.locator('#submit-btn').click();await expect(page.locator('#form-error')).toBeVisible();await expect(page.locator('#form-success')).not.toBeVisible();
  status=200;await page.locator('#submit-btn').click();await expect(page.locator('#form-success')).toBeVisible();
  expect(calls).toBe(2);expect(payload.service_id).toBe('service_xhm7ixn');expect(payload.template_id).toBe('template_n7azau7');
  expect(Object.keys(payload.template_params)).toEqual(['name','email','subject','message']);
  await expect(page.locator('.contact-social-row a[href="https://t.me/shayranir"]')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain('empersian693@gmail.com');
});
test('heatmap success and honest offline fallback',async({page})=>{
  await ready(page);await expect(page.locator('#heatmap-grid')).toBeVisible();
  await page.route(heatmapURL,route=>route.abort());await page.reload();await expect(page.locator('#heatmap-fallback')).toBeVisible();
});
test('mobile RTL and desktop layouts do not overflow and scripts do not throw',async({page})=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  for(const width of [360,390,1280]) {
    await page.setViewportSize({width,height:900});
    for(const path of ['/','/work/','/articles/','/contact/','/privacy/','/404.html']) {
      await ready(page,'http://127.0.0.1:4324'+path);
      await expect(page.locator('html')).toHaveAttribute('lang','fa');
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
      expect(overflow,`${width}: ${path}`).toBe(false);
    }
  }
  expect(errors).toEqual([]);
  await ready(page,'/');await page.setViewportSize({width:390,height:844});
});

test('mobile menu dismisses outside, on scroll, Escape and navigation in all locales',async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize({width:390,height:844});
 for(const port of [4322,4323,4324]){
  const origin='http://127.0.0.1:'+port;
  await ready(page,origin+'/work/');
  const button=page.locator('#ham-btn'),menu=page.locator('#mobile-menu');
  const open=async()=>{await button.click();await expect(menu).toBeVisible();await expect(button).toHaveAttribute('aria-expanded','true')};
  const closed=async()=>{await expect(menu).not.toBeVisible();await expect(button).toHaveAttribute('aria-expanded','false')};
  await open();await page.locator('.nav-logo').hover();await page.mouse.click(8,40);await closed();
  await open();await page.evaluate(()=>window.scrollTo({top:300,behavior:'instant'}));await closed();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);await open();await page.keyboard.press('Escape');await closed();await expect(button).toBeFocused();
  await open();await menu.locator('a[href="/certificates/"]').click();await expect(page).toHaveURL(origin+'/certificates/');await closed();
  await expect(menu.locator('[data-nav="certificates"]')).toHaveAttribute('aria-current','page');
 }
});

test('contact has one horizontal icon-only row, original destinations and working form layout in three languages',async({page})=>{
 test.setTimeout(90000);
 const labelsByLanguage={
  en:['Telegram','GitHub profile','Instagram profile','WhatsApp contact','LinkedIn profile','X profile'],
  de:['Telegram','GitHub-Profil','Instagram-Profil','WhatsApp-Kontakt','LinkedIn-Profil','X-Profil'],
  fa:['Telegram','پروفایل گیت‌هاب','پروفایل اینستاگرام','تماس در واتساپ','پروفایل لینکدین','پروفایل X'],
 };
 for(const [lang,port] of [['en',4322],['de',4323],['fa',4324]] as const){
  await ready(page,'http://127.0.0.1:'+port+'/contact/');
  await expect(page.locator('html')).toHaveAttribute('lang',lang);
  const row=page.locator('.contact-social-row'),icons=row.locator('a');
  await expect(row).toHaveCount(1);await expect(icons).toHaveCount(6);
  await expect(row.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(row.locator('a[href="https://t.me/shayranir"]')).toHaveCount(1);
  expect(await icons.evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')))).toEqual(labelsByLanguage[lang]);
  await expect(row.locator('a[href^="https://wa.me/"]')).toHaveCount(1);
  for(const width of [320,360,390,1280]){
   await page.setViewportSize({width,height:844});
   for(const theme of ['light','dark']){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    expect(await row.evaluate(el=>getComputedStyle(el).flexWrap)).toBe('nowrap');
    const boxes=await icons.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {y:r.y,width:r.width,height:r.height,text:el.textContent?.trim(),label:el.getAttribute('aria-label'),svg:!!el.querySelector('svg')}}));
    expect(boxes.every(b=>b.y===boxes[0].y&&b.width>=44&&b.height>=44&&!b.text&&b.label&&b.svg)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(width===390)expect(await row.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await expect(page.locator('#contact-form-wrap')).toBeVisible();
   }
  }
  await expect(icons.first()).toHaveAttribute('href','https://t.me/shayranir');
 }
});

test('privacy policy and shared footer support all locales, themes and mobile widths',async({page})=>{
 test.setTimeout(90000);
 for(const [lang,port] of [['en',4322],['de',4323],['fa',4324]] as const){
  const origin='http://127.0.0.1:'+port;
  await ready(page,origin+'/privacy/');
  await expect(page.locator('.privacy-toc a')).toHaveCount(9);
  await expect(page.locator('.privacy-date')).toHaveAttribute('datetime','2026-12-16');
  await expect(page.locator('.privacy-section')).toHaveCount(9);
  await expect(page.locator('.privacy-providers a')).toHaveCount(2);
  const footer=page.locator('footer.site-footer');
  await expect(footer.locator('.footer-links a')).toHaveCount(6);
  await expect(footer.locator('.footer-socials a')).toHaveCount(6);
   await expect(footer.locator('.footer-socials a[href="https://t.me/shayranir"]')).toHaveCount(1);
   await expect(footer.locator('.footer-socials a[href^="mailto:"]')).toHaveCount(0);
  await expect(footer.locator('.footer-languages a[aria-current=true]')).toHaveAttribute('lang',lang);
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});
   for(const theme of ['light','dark']){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(footer.locator('.footer-top')).toBeVisible();
   }
  }
  await page.locator('.privacy-toc a[href="#rights"]').click();
  await expect(page).toHaveURL(/#rights$/);
  await footer.locator('.footer-top').click();
  await expect(page).toHaveURL(/#site-top$/);
  await footer.locator('.footer-links a[href="/certificates/"]').click();
  await expect(page).toHaveURL(origin+'/certificates/');
  await expect(page.locator('footer.site-footer .footer-languages a')).toHaveCount(3);
 }
});

test('original ball loader and direct mobile blog navigation are preserved in all locales',async({page})=>{
 test.setTimeout(60000);
 await page.setViewportSize({width:390,height:844});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.route('https://blog.kiankhayat.me/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Journal</title><p>Journal reader</p>'}));
 for(const [lang,port] of [['en',4322],['de',4323],['fa',4324]] as const){
  const origin='http://127.0.0.1:'+port;
  const response=await page.goto(origin+'/articles/');
  const html=await response!.text();
  expect(html).toContain('class="ball"');
  expect(html).toContain('class="shadow"');
  await expect(page.locator('#page-loader')).toHaveCount(0);
  await expect(page.locator('.nav-links a[data-nav=articles]')).toHaveAttribute('href','/articles/');
  await expect(page.locator('footer a[data-nav=articles]')).toHaveAttribute('href','/articles/');
  const link=page.locator('#mobile-menu a[data-nav=articles]');
  await expect(link).toHaveAttribute('href','https://blog.kiankhayat.me/?ui='+lang+'&lang=');
  await page.locator('#ham-btn').click();
  await link.click();
  const url=new URL(page.url());
  expect(url.origin).toBe('https://blog.kiankhayat.me');
  expect(url.searchParams.get('ui')).toBe(lang);
  expect(url.searchParams.has('lang')).toBe(true);
  expect(url.searchParams.get('theme')).toMatch(/^(light|dark)$/);
 }
});
