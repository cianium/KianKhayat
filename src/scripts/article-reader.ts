export function initStaticReader(){
 const article=document.querySelector<HTMLElement>('.article-detail'),progress=document.querySelector<HTMLProgressElement>('[data-static-reading-progress]');
 if(article&&progress){
  progress.hidden=false;
  const measure=()=>{const rect=article.getBoundingClientRect(),distance=Math.max(1,rect.height-innerHeight);progress.value=distance===1?(rect.bottom<=innerHeight?100:0):Math.max(0,Math.min(100,-rect.top/distance*100));};
  let scheduled=false;const queue=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;measure()})};
  window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);if(typeof ResizeObserver==='function')new ResizeObserver(queue).observe(article);measure();
 }
 const input=document.querySelector<HTMLInputElement>('[data-static-share-url]'),copy=document.querySelector<HTMLButtonElement>('[data-static-copy]'),status=document.querySelector<HTMLElement>('[data-static-share-status]');
 if(input&&copy&&status){
  const canonical=document.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href;
  if(canonical)input.value=canonical;
  copy.hidden=false;copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(input.value);status.textContent=copy.dataset.success||''}catch{input.focus();input.select();status.textContent=copy.dataset.error||''}});
 }
}
