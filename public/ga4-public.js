/* Optional public-site analytics; no Google request before explicit consent. */
(() => {
  'use strict';
  const id = 'G-HZW2DQYQKJ';
  const hosts = ['kiankhayat.me','de.kiankhayat.me','fa.kiankhayat.me','blog.kiankhayat.me'];
  const {hostname,protocol,pathname,search,hash} = location;
  if (protocol !== 'https:' || !hosts.includes(hostname) || !document.querySelector('[data-ga4-public]') ||
      search || hash || /^\/(?:admin|api|login|studio|preview|manage|404)(?:\/|$)/i.test(pathname) ||
      navigator.globalPrivacyControl === true || ['1','yes'].includes(navigator.doNotTrack)) return;
  if (window.gtag || window.dataLayer || document.querySelector('[data-ga4-controls]')) return;
  const key = 'kian-ga4-consent-v1', age = 90 * 86400000;
  const disableKey = 'ga-disable-' + id;
  const locale = document.documentElement.lang.split('-')[0];
  const text = {
    en: ['Optional Google Analytics: allow anonymous-style usage statistics? Google receives technical connection data and a pseudonymous cookie identifier. No advertising or contact form data.', 'Allow analytics', 'Decline', 'Analytics preferences', 'Privacy policy'],
    de: ['Optionale Google Analytics: Nutzungsstatistik erlauben? Google erhält technische Verbindungsdaten und eine pseudonyme Cookie-Kennung. Keine Werbung oder Kontaktformulardaten.', 'Analyse erlauben', 'Ablehnen', 'Analyse-Einstellungen', 'Datenschutz'],
    fa: ['آمار اختیاری گوگل: اجازه ثبت آمار بازدید را می‌دهید؟ گوگل اطلاعات فنی اتصال و شناسه مستعار کوکی را دریافت می‌کند. بدون تبلیغات یا اطلاعات فرم تماس.', 'اجازه می‌دهم', 'رد کردن', 'تنظیمات آمار', 'حریم خصوصی']
  }[locale] || ['Optional Google Analytics','Allow','Decline','Analytics preferences','Privacy policy'];
  const read = () => { try { const v=JSON.parse(localStorage.getItem(key)); return v && ['yes','no'].includes(v.choice) && Number.isFinite(v.until) && v.until>Date.now() && v.until<=Date.now()+age ? v.choice : null; } catch { return null; } };
  const save = choice => { try { localStorage.setItem(key,JSON.stringify({choice,until:Date.now()+age})); return read()===choice; } catch { return false; } };
  const denied={analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'};
  let started=false;
  window[disableKey]=true;
  const stop=()=>{window[disableKey]=true;if(started)window.gtag('consent','update',denied);};
  const page=location.origin+pathname;
  const common={send_to:id,page_location:page,page_referrer:'',page_title:hostname==='blog.kiankhayat.me'?'Kian Khayat Journal':'Kian Khayat Portfolio'};
  const start=()=>{
    if(started||read()!=='yes'||navigator.globalPrivacyControl===true||['1','yes'].includes(navigator.doNotTrack))return;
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
  const panel=document.createElement('section');panel.dataset.ga4Controls='';panel.setAttribute('aria-label',text[3]);panel.className='ga4-controls';
  const message=document.createElement('p');message.textContent=text[0];
  const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b;};
  const refresh=()=>{const v=read();message.hidden=v!==null;allow.hidden=v!==null;reject.hidden=v!==null;settings.hidden=v===null;privacy.hidden=v!==null;};
  const allow=button(text[1],()=>{if(save('yes')){if(started)location.reload();else start();}refresh();});
  const reject=button(text[2],()=>{stop();save('no');for(const c of document.cookie.split(';')){const name=c.trim().split('=')[0];if(/^_ga(?:_|$)/.test(name))document.cookie=name+'=; Max-Age=0; Path=/; Secure; SameSite=Lax';}if(started)location.reload();else refresh();});
  const settings=button(text[3],()=>{message.hidden=allow.hidden=reject.hidden=privacy.hidden=false;settings.hidden=true;});
  const privacy=document.createElement('a');privacy.textContent=text[4];privacy.href='https://'+(locale==='fa'?'fa.':locale==='de'?'de.':'')+'kiankhayat.me/privacy/';
  panel.append(message,allow,reject,settings,privacy);document.body.append(panel);refresh();start();
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){if(read()!=='yes'){stop();if(started)location.reload();else refresh();}else if(!started)location.reload();}});
  document.addEventListener('visibilitychange',()=>{if(started&&read()!=='yes'){stop();location.reload();}});
  document.addEventListener('click',e=>{if(!started||read()!=='yes'||!(e.target instanceof Element))return;const a=e.target.closest('a[href]');if(!a)return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname==='/Kian-Khayat-CV.pdf')window.gtag('event','file_download',{...common,file_name:'Kian-Khayat-CV.pdf',file_extension:'pdf'});});
})();
