/* Optional public-site analytics; no Google request before explicit consent. */
(() => {
  'use strict';
  const id = 'G-HZW2DQYQKJ';
  const hosts = ['kiankhayat.me','de.kiankhayat.me','fa.kiankhayat.me','blog.kiankhayat.me'];
  const {hostname,protocol,pathname,search,hash} = location;
  if (protocol !== 'https:' || !hosts.includes(hostname) || !document.querySelector('[data-ga4-public]') ||
      /^\/(?:admin|api|login|studio|preview|manage|404)(?:\/|$)/i.test(pathname) ||
      navigator.globalPrivacyControl === true || ['1','yes'].includes(navigator.doNotTrack)) return;
  if (window.gtag || window.dataLayer || document.querySelector('[data-ga4-controls]')) return;
  const key = 'kian-ga4-consent-v1', age = 90 * 86400000;
  const disableKey = 'ga-disable-' + id;
  const locale = (document.querySelector('.journal-shared-chrome[lang]')?.lang || document.documentElement.lang).split('-')[0];
  const trackable = !search && !hash;
  const copy = {
    en: ['Your cookie choices','Essential browser storage supports site features. With your permission, optional Google Analytics measures visits using pseudonymous cookie identifiers and technical connection data. No advertising or contact form data.','Accept all','Reject optional','Cookie settings','Privacy policy','Your browser could not save consent. Optional analytics remains off.'],
    de: ['Ihre Cookie-Auswahl','Notwendiger Browserspeicher unterstützt die Website-Funktionen. Mit Ihrer Einwilligung misst Google Analytics Besuche anhand pseudonymer Cookie-Kennungen und technischer Verbindungsdaten. Keine Werbung oder Kontaktformulardaten.','Alle akzeptieren','Optionale ablehnen','Cookie-Einstellungen','Datenschutz','Ihre Einwilligung konnte nicht gespeichert werden. Die optionale Analyse bleibt aus.'],
    fa: ['انتخاب کوکی‌ها','ذخیره‌سازی ضروری مرورگر برای عملکرد سایت استفاده می‌شود. با اجازه شما، گوگل آنالیتیکس بازدیدها را با شناسه مستعار کوکی و اطلاعات فنی اتصال اندازه‌گیری می‌کند؛ بدون تبلیغات یا اطلاعات فرم تماس.','پذیرش همه','رد کوکی‌های اختیاری','تنظیمات کوکی‌ها','حریم خصوصی','مرورگر نتوانست انتخاب شما را ذخیره کند. تحلیل اختیاری غیرفعال می‌ماند.']
  };
  const text=copy[locale]||copy.en;
  let rejectedHere=false;
  const read = () => { if(rejectedHere)return 'no'; try { const v=JSON.parse(localStorage.getItem(key)); return v && ['yes','no'].includes(v.choice) && Number.isFinite(v.until) && v.until>Date.now() && v.until<=Date.now()+age ? v.choice : null; } catch { return null; } };
  const save = choice => { try { localStorage.setItem(key,JSON.stringify({choice,until:Date.now()+age})); return read()===choice; } catch { return false; } };
  const denied={analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
  let started=false;
  window[disableKey]=true;
  const stop=()=>{window[disableKey]=true;if(started)window.gtag('consent','update',denied);};
  const page=location.origin+pathname;
  const common={send_to:id,page_location:page,page_referrer:'',page_title:hostname==='blog.kiankhayat.me'?'Kian Khayat Journal':'Kian Khayat Portfolio'};
  const start=()=>{
    if(!trackable||started||read()!=='yes'||navigator.globalPrivacyControl===true||['1','yes'].includes(navigator.doNotTrack))return;
    if(window.gtag||window.dataLayer)return;
    started=true;window[disableKey]=false;
    window.dataLayer=[];window.gtag=function(){window.dataLayer.push(arguments);};
    window.gtag('consent','default',denied);
    window.gtag('consent','update',{...denied,analytics_storage:'granted'});
    window.gtag('js',new Date());
    window.gtag('config',id,{...common,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_domain:'none',cookie_expires:7776000,cookie_update:false});
    window.gtag('event','page_view',common);
    const s=document.createElement('script');s.async=true;s.referrerPolicy='no-referrer';s.src='https://www.googletagmanager.com/gtag/js?id='+id;
    s.onerror=stop;document.head.append(s);
  };
  const panel=document.createElement('section');
  panel.dataset.ga4Controls='';panel.id='cookie-consent';panel.hidden=true;
  panel.className='ga4-controls';panel.lang=copy[locale]?locale:'en';panel.dir=locale==='fa'?'rtl':'ltr';
  panel.setAttribute('aria-labelledby','cookie-consent-title');
  const title=document.createElement('h2');title.id='cookie-consent-title';title.textContent=text[0];
  const message=document.createElement('p');message.textContent=text[1];
  const status=document.createElement('p');status.setAttribute('role','status');status.hidden=true;
  const actions=document.createElement('div');actions.className='ga4-actions';
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;};
  let fromSettings=false;
  const close=()=>{panel.hidden=true;settings.setAttribute('aria-expanded','false');status.hidden=true;if(fromSettings){fromSettings=false;settings.focus();}};
  const show=(manual=false)=>{fromSettings=manual;panel.hidden=false;settings.setAttribute('aria-expanded','true');if(manual)reject.focus();};
  const allow=button(text[2],()=>{
    rejectedHere=false;
    if(!save('yes')){stop();status.textContent=text[6];status.hidden=false;return;}
    close();if(started)location.reload();else start();
  });
  const reject=button(text[3],()=>{
    stop();rejectedHere=false;const persisted=save('no');if(!persisted)rejectedHere=true;
    for(const c of document.cookie.split(';')){const name=c.trim().split('=')[0];if(/^_ga(?:_|$)/.test(name))document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax';}
    close();if(started&&persisted)location.reload();
  });
  const settings=button(text[4],()=>{if(panel.hidden)show(true);else if(read()!==null)close();});
  settings.className='footer-link ga4-settings';settings.setAttribute('aria-controls',panel.id);settings.setAttribute('aria-expanded','false');
  const privacy=document.createElement('a');privacy.textContent=text[5];privacy.href='https://'+(locale==='fa'?'fa.':locale==='de'?'de.':'')+'kiankhayat.me/privacy/';
  const footer=document.querySelector('.site-footer .footer-links')||document.querySelector('.site-footer');
  if(footer)footer.append(settings);
  actions.append(reject,allow);panel.append(title,message,actions,privacy,status);document.body.append(panel);
  if(read()===null)show();start();
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&read()!==null)close();});
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){rejectedHere=false;if(read()!=='yes'){stop();if(started)location.reload();else if(read()===null)show();else close();}else if(!started){close();start();}}});
  document.addEventListener('visibilitychange',()=>{if(started&&read()!=='yes'){stop();location.reload();}else if(read()===null&&panel.hidden)show();});
  document.addEventListener('click',e=>{if(!started||read()!=='yes'||!(e.target instanceof Element))return;const a=e.target.closest('a[href]');if(!a)return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname==='/Kian-Khayat-CV.pdf')window.gtag('event','file_download',{...common,file_name:'Kian-Khayat-CV.pdf',file_extension:'pdf'});});
})();
