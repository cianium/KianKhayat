(() => {
 const button=document.querySelector('[data-theme-toggle]'),root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
 let choice;try{choice=localStorage.getItem('journal-theme')}catch{}
 const apply=()=>{root.dataset.theme=choice==='dark'||choice==='light'?choice:system.matches?'dark':'light'};
 apply();if(button){button.hidden=false;button.addEventListener('click',()=>{choice=root.dataset.theme==='dark'?'light':'dark';apply();try{localStorage.setItem('journal-theme',choice)}catch{}})}
 system.addEventListener('change',()=>{if(!choice)apply()});
 const copy=document.querySelector('[data-copy-link]'),url=document.querySelector('[data-share-url]'),status=document.querySelector('[data-share-status]');
 if(copy&&url&&status){copy.hidden=false;copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url.value);status.textContent=copy.dataset.success}catch{url.focus();url.select();status.textContent=copy.dataset.error}})}
})();