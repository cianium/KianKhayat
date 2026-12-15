(() => {
 const button=document.querySelector('[data-theme-toggle]'),root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
 let choice;try{choice=localStorage.getItem('journal-theme')}catch{}
 const apply=()=>{root.dataset.theme=choice==='dark'||choice==='light'?choice:system.matches?'dark':'light'};
 apply();if(button){button.hidden=false;button.addEventListener('click',()=>{choice=root.dataset.theme==='dark'?'light':'dark';apply();try{localStorage.setItem('journal-theme',choice)}catch{}})}
 system.addEventListener('change',()=>{if(!choice)apply()});
 const copy=document.querySelector('[data-copy-link]'),url=document.querySelector('[data-share-url]'),status=document.querySelector('[data-share-status]');
 if(copy&&url&&status){copy.hidden=false;copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url.value);status.textContent=copy.dataset.success}catch{url.focus();url.select();status.textContent=copy.dataset.error}})}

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
  let scheduled=false;const queue=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;measure()})};
  window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);if(typeof ResizeObserver==='function')new ResizeObserver(queue).observe(article);measure();
 }

 const library=document.querySelector('[data-saved-library]');
 if(library){
  const key='kian-journal-bookmarks-v1';
  const get=()=>{try{const data=JSON.parse(localStorage.getItem(key)||'[]');return Array.isArray(data)?data.filter(v=>typeof v==='string').slice(0,200):[]}catch{return []}};
  const templates=new Map([...library.querySelectorAll('template[data-library-url]')].map(t=>[t.dataset.libraryUrl,t]));
  const render=()=>{for(const row of library.querySelectorAll('[data-saved-url]'))row.remove();let count=0;for(const url of new Set(get())){const t=templates.get(url);if(!t)continue;const row=document.createElement('div');row.dataset.savedUrl=url;row.append(t.content.cloneNode(true));library.append(row);count++}document.querySelector('[data-saved-count]').textContent=String(count)};
  library.addEventListener('click',e=>{const row=e.target.closest('[data-remove-saved]')?.closest('[data-saved-url]');if(!row)return;try{localStorage.setItem(key,JSON.stringify(get().filter(v=>v!==row.dataset.savedUrl)));render()}catch{}});
  window.addEventListener('storage',e=>{if(e.key===key)render()});render();
 }
})();

(() => {
 const button=document.querySelector('[data-text-size]');
 const prose=document.querySelector('.journal-prose');
 if(!button||!prose)return;
 const key='journal-large-text';
 function setLarge(enabled){
  prose.classList.toggle('large-text',enabled);
  button.setAttribute('aria-pressed',String(enabled));
  window.dispatchEvent(new Event('resize'));
 }
 try{setLarge(localStorage.getItem(key)==='true')}catch{}
 button.hidden=false;
 button.addEventListener('click',()=>{
  const enabled=!prose.classList.contains('large-text');
  setLarge(enabled);
  try{localStorage.setItem(key,String(enabled))}catch{}
 });
})();

(() => {
 const toggle=document.querySelector('.more-filters');
 if(!toggle)return;
 const narrow=matchMedia('(max-width:760px)');
 const controls=[...toggle.form.querySelectorAll('select')];
 let expanded=controls.some(field=>field.value);
 function sync(){
  toggle.hidden=!narrow.matches;
  toggle.setAttribute('aria-expanded',String(!narrow.matches||expanded));
  for(const field of controls)field.closest('label').hidden=narrow.matches&&!expanded;
 }
 toggle.addEventListener('click',()=>{expanded=!expanded;sync()});
 narrow.addEventListener('change',sync);
 sync();
})();
