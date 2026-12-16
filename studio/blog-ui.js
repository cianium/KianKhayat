(() => {
 const checkbox=document.getElementById('theme-checkbox'),root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
 let choice;try{choice=localStorage.getItem('theme')||localStorage.getItem('journal-theme')}catch{}
 const currentURL=new URL(location.href),incoming=currentURL.searchParams.get('theme');
 if(incoming==='dark'||incoming==='light'){choice=incoming;try{localStorage.setItem('theme',choice)}catch{}currentURL.searchParams.delete('theme');history.replaceState(null,'',currentURL)}
 const apply=()=>{root.dataset.theme=choice==='dark'||choice==='light'?choice:system.matches?'dark':'light';if(checkbox)checkbox.checked=root.dataset.theme!=='dark'};
 apply();checkbox?.addEventListener('change',()=>{choice=checkbox.checked?'light':'dark';apply();try{localStorage.setItem('theme',choice);localStorage.setItem('journal-theme',choice)}catch{}});
 system.addEventListener('change',()=>{if(!choice)apply()});
 const menu=document.getElementById('mobile-menu'),ham=document.getElementById('ham-btn'),lang=document.getElementById('lang-menu'),langBtn=document.getElementById('lang-btn');
 const close=(element,button,restore=false)=>{if(!element?.classList.contains('open'))return;element.classList.remove('open');button?.setAttribute('aria-expanded','false');if(restore||element.contains(document.activeElement))button?.focus({preventScroll:true})};
 const toggle=(element,button)=>{const opened=element.classList.toggle('open');button.setAttribute('aria-expanded',String(opened));return opened};
 let initialY=scrollY,touchY;
 ham?.addEventListener('click',()=>{close(lang,langBtn);initialY=scrollY;toggle(menu,ham)});
 langBtn?.addEventListener('click',()=>{close(menu,ham);if(toggle(lang,langBtn))lang.querySelector('[aria-checked=true]')?.focus()});
 document.addEventListener('click',event=>{const target=event.target;if(!(target instanceof Element))return;if(!ham?.contains(target)&&(!menu?.contains(target)||target.closest('a[href]')))close(menu,ham);if(!langBtn?.contains(target)&&(!lang?.contains(target)||target.closest('a[href]')))close(lang,langBtn);
  const a=target.closest('a[href]');if(!a)return;const url=new URL(a.href,location.href);
  if(['https://kiankhayat.me','https://de.kiankhayat.me','https://fa.kiankhayat.me'].includes(url.origin)){url.searchParams.set('theme',root.dataset.theme);a.href=url.href}
 });
 window.addEventListener('scroll',()=>{if(Math.abs(scrollY-initialY)>6)close(menu,ham)},{passive:true});
 document.addEventListener('wheel',e=>{if(!menu?.contains(e.target)&&Math.abs(e.deltaY)>6)close(menu,ham)},{passive:true});
 document.addEventListener('touchstart',e=>{touchY=!menu?.contains(e.target)?e.touches[0]?.clientY:undefined},{passive:true});
 document.addEventListener('touchmove',e=>{if(touchY!==undefined&&Math.abs((e.touches[0]?.clientY??touchY)-touchY)>12){close(menu,ham);touchY=undefined}},{passive:true});
 document.addEventListener('touchend',()=>{touchY=undefined},{passive:true});document.addEventListener('touchcancel',()=>{touchY=undefined},{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){close(menu,ham,true);close(lang,langBtn,true)}});
 lang?.addEventListener('keydown',e=>{const items=[...lang.querySelectorAll('[data-lang]')];if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();const i=items.indexOf(document.activeElement),n=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length;items[n]?.focus()});
 matchMedia('(min-width: 901px)').addEventListener('change',e=>{if(e.matches)close(menu,ham)});
 window.addEventListener('pageshow',()=>{close(menu,ham);close(lang,langBtn)});
 const copy=document.querySelector('[data-copy-link]'),url=document.querySelector('[data-share-url]'),status=document.querySelector('[data-share-status]');
 if(copy&&url&&status){copy.hidden=false;copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url.value);status.textContent=copy.dataset.success}catch{url.focus();url.select();status.textContent=copy.dataset.error}})}

 const bookmarksKey='kian-journal-bookmarks-v1';
 const getBookmarks=()=>{try{const data=JSON.parse(localStorage.getItem(bookmarksKey)||'[]');return Array.isArray(data)?data.filter(v=>typeof v==='string').slice(0,200):[]}catch{return []}};
 const isArticleURL=value=>{try{const u=new URL(value);return u.origin==='https://blog.kiankhayat.me'&&!u.search&&!u.hash&&/^\/[A-Za-z0-9-]+\/[a-z0-9-]+\/$/.test(u.pathname)}catch{return false}};
 const cards=[...document.querySelectorAll('[data-card-bookmark]')].filter(b=>isArticleURL(b.dataset.bookmarkUrl));
 const renderCards=()=>{const saved=getBookmarks();for(const b of cards){const active=saved.includes(b.dataset.bookmarkUrl),label=active?b.dataset.bookmarkedLabel:b.dataset.bookmarkLabel;b.setAttribute('aria-pressed',String(active));b.setAttribute('aria-label',label);b.title=label}};
 try{localStorage.getItem(bookmarksKey);for(const b of cards){b.hidden=false;b.addEventListener('click',()=>{try{const saved=getBookmarks(),url=b.dataset.bookmarkUrl;localStorage.setItem(bookmarksKey,JSON.stringify(saved.includes(url)?saved.filter(v=>v!==url):[url,...saved].slice(0,200)));renderCards()}catch{b.hidden=true}})}renderCards()}catch{}
 window.addEventListener('storage',e=>{if(e.key===bookmarksKey)renderCards()});
 const resumeKey='kian-journal-resume-v1',resumeCard=document.querySelector('[data-continue-reading]');
 const readResume=()=>{try{const v=JSON.parse(localStorage.getItem(resumeKey)||'null');return v&&isArticleURL(v.url)&&typeof v.title==='string'&&Number.isFinite(v.progress)&&v.progress>0&&v.progress<100?v:null}catch{return null}};
 if(resumeCard){const record=readResume();if(record){const a=resumeCard.querySelector('[data-resume-link]'),target=new URL(record.url);target.searchParams.set('resume','1');a.href=target.href;a.textContent=record.title;resumeCard.querySelector('[data-resume-progress]').value=record.progress;resumeCard.querySelector('[data-resume-percent]').textContent=Math.round(record.progress)+'%';resumeCard.hidden=false;resumeCard.querySelector('[data-resume-dismiss]').addEventListener('click',()=>{try{localStorage.removeItem(resumeKey)}catch{}resumeCard.hidden=true})}}
 const bookmark=document.querySelector('[data-reader-bookmark]'),progress=document.querySelector('[data-reader-progress]');
 const article=document.querySelector('.journal-detail article');
 if(bookmark&&article){
  const key='kian-journal-bookmarks-v1',canonical=document.querySelector('link[rel=canonical]')?.href;
  const valid=typeof canonical==='string'&&canonical.startsWith('https://blog.kiankhayat.me/')&&/^\/[A-Za-z0-9-]+\/[a-z0-9-]+\/$/.test(new URL(canonical).pathname);
  if(valid){
   const get=()=>{try{const data=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(data)?data.filter(v=>typeof v==='string').slice(0,200):[]}catch{return []}};
   const render=()=>{const saved=get().includes(canonical);bookmark.setAttribute('aria-pressed',String(saved));bookmark.textContent=saved?bookmark.dataset.bookmarkedLabel:bookmark.dataset.bookmarkLabel};
   try{localStorage.getItem(key);bookmark.hidden=false;render();bookmark.addEventListener('click',()=>{try{const saved=get(),next=saved.includes(canonical)?saved.filter(v=>v!==canonical):[canonical,...saved].slice(0,200);localStorage.setItem(key,JSON.stringify(next));render()}catch{bookmark.hidden=true}});window.addEventListener('storage',e=>{if(e.key===key)render()})}catch{}
  }
 }
 if(progress&&article){
  progress.hidden=false;
  const measure=()=>{const rect=article.getBoundingClientRect(),distance=Math.max(1,rect.height-innerHeight);progress.value=distance===1?(rect.bottom<=innerHeight?100:0):Math.max(0,Math.min(100,-rect.top/distance*100))};
  const canonical=document.querySelector('link[rel=canonical]')?.href,title=article.querySelector('h1')?.textContent?.trim(),prior=readResume(),resumeRequested=new URL(location.href).searchParams.get('resume')==='1';
  const restore=()=>{if(!resumeRequested||!prior||prior.url!==canonical)return;const rect=article.getBoundingClientRect();scrollTo({top:scrollY+rect.top+Math.max(1,rect.height-innerHeight)*prior.progress/100,behavior:'instant'});const u=new URL(location.href);u.searchParams.delete('resume');history.replaceState(null,'',u)};
  if(resumeRequested){if(document.readyState==='complete')requestAnimationFrame(restore);else window.addEventListener('load',restore,{once:true})}
  const persist=()=>{if(!title||!isArticleURL(canonical))return;try{const value=progress.value;if(value>0&&value<99)localStorage.setItem(resumeKey,JSON.stringify({url:canonical,title:title.slice(0,300),progress:value}));else if(value>=99&&readResume()?.url===canonical)localStorage.removeItem(resumeKey)}catch{}};
  let scheduled=false;const queue=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;measure();persist()})};
  window.addEventListener('pagehide',persist);
  window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);if(typeof ResizeObserver==='function')new ResizeObserver(queue).observe(article);measure();
 }

 const library=document.querySelector('[data-saved-library]');
 if(library){
  const key='kian-journal-bookmarks-v1';
  const get=()=>{try{const data=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(data)?data.filter(v=>typeof v==='string').slice(0,200):[]}catch{return []}};
  const templates=new Map([...library.querySelectorAll('template[data-library-url]')].map(t=>[t.dataset.libraryUrl,t]));
  const render=()=>{for(const row of library.querySelectorAll('[data-saved-url]'))row.remove();let count=0;for(const url of new Set(get())){const t=templates.get(url);if(!t)continue;const row=document.createElement('div');row.dataset.savedUrl=url;row.append(t.content.cloneNode(true));library.append(row);count++}document.querySelector('[data-saved-count]').textContent=String(count);const empty=document.querySelector('[data-saved-empty]');if(empty)empty.hidden=count>0};
  library.addEventListener('click',e=>{const row=e.target.closest('[data-remove-saved]')?.closest('[data-saved-url]');if(!row)return;try{localStorage.setItem(key,JSON.stringify(get().filter(v=>v!==row.dataset.savedUrl)));render()}catch{}});
  window.addEventListener('storage',e=>{if(e.key===key)render()});render();
 }
})();
