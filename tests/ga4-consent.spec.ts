import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';

const script=readFileSync('public/ga4-public.js','utf8');
const css=readFileSync('src/styles/privacy-footer.css','utf8');
const base=readFileSync('src/styles/base.css','utf8');

test('first visit cookie choices, withdrawal and clean page views on all four public origins',async({page})=>{
 let google=0;
 await page.route('https://www.googletagmanager.com/**',r=>{google++;return r.fulfill({contentType:'application/javascript',body:'/* mocked tag */'});});
 await page.route(/^https:\/\/(?:kiankhayat\.me|(?:de|fa|blog)\.kiankhayat\.me)\//,r=>{
  const u=new URL(r.request().url());
  if(u.pathname==='/ga4-public.js')return r.fulfill({contentType:'application/javascript',body:script});
  const lang=u.hostname.startsWith('fa.')?'fa':u.hostname.startsWith('de.')?'de':'en';
  return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="'+lang+'" dir="'+(lang==='fa'?'rtl':'ltr')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+base+css+'</style><script src="/ga4-public.js" defer></script></head><body data-ga4-public><main><h1>Public</h1></main><footer class="site-footer"><nav class="footer-links"><a href="/privacy/">Privacy</a></nav></footer></body></html>'});
 });
 for(const host of ['kiankhayat.me','de.kiankhayat.me','fa.kiankhayat.me','blog.kiankhayat.me']){
  const url='https://'+host;
  const panel=page.locator('#cookie-consent');
  const reject=panel.locator('.ga4-actions button').nth(0),accept=panel.locator('.ga4-actions button').nth(1);
  const settings=page.locator('.site-footer .ga4-settings');
  const before=google;
  await page.goto(url+'/');
  await expect(panel).toBeVisible();
  expect(await panel.evaluate(el=>getComputedStyle(el).position)).toBe('fixed');
  const rect=await panel.boundingBox();expect(rect!.x).toBeGreaterThanOrEqual(0);expect(rect!.x+rect!.width).toBeLessThanOrEqual(390);
  expect(google).toBe(before);
  await reject.click();await expect(panel).toBeHidden();
  await page.reload();await expect(panel).toBeHidden();expect(google).toBe(before);
  await settings.click();await expect(panel).toBeVisible();
  await accept.click();await expect(panel).toBeHidden();
  await expect.poll(()=>google).toBe(before+1);
  expect(await page.evaluate(()=>((window as any).dataLayer||[]).filter((x:any)=>x[0]==='event'&&x[1]==='page_view').length)).toBe(1);
  await page.reload();await expect(panel).toBeHidden();
  await expect.poll(()=>google).toBe(before+2);
  await settings.click();await reject.click();await expect(panel).toBeHidden();
  await page.waitForLoadState('load');expect(google).toBe(before+2);
  await page.goto(url+'/?secret=example');await expect(panel).toBeHidden();
  await settings.click();await accept.click();await expect(panel).toBeHidden();expect(google).toBe(before+2);
  await page.goto(url+'/');await expect.poll(()=>google).toBe(before+3);
 }
});
