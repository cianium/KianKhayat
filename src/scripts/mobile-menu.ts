export function initMobileMenu(){
 const menu=document.getElementById('mobile-menu'),button=document.getElementById('ham-btn');
 if(!menu||!button)return;
 const open=()=>menu.classList.contains('open');
 const close=(restore=false)=>{
  if(!open())return;
  const focused=menu.contains(document.activeElement);
  menu.classList.remove('open');button.setAttribute('aria-expanded','false');
  if(restore||focused)button.focus({preventScroll:true});
 };
 let initialY=window.scrollY;
 button.addEventListener('click',()=>{
  if(open()){close();return}
  initialY=window.scrollY;menu.classList.add('open');button.setAttribute('aria-expanded','true');
 });
 document.addEventListener('click',event=>{
  if(!open()||!(event.target instanceof Node))return;
  if(button.contains(event.target))return;
  if(!menu.contains(event.target)||event.target instanceof Element&&event.target.closest('a[href]'))close();
 });
 window.addEventListener('scroll',()=>{if(open()&&Math.abs(window.scrollY-initialY)>6)close()},{passive:true});
 document.addEventListener('wheel',event=>{if(open()&&event.target instanceof Node&&!menu.contains(event.target)&&Math.abs(event.deltaY)>6)close()},{passive:true});
 let touchY:number|undefined;
 document.addEventListener('touchstart',event=>{touchY=open()&&event.target instanceof Node&&!menu.contains(event.target)?event.touches[0]?.clientY:undefined},{passive:true});
 document.addEventListener('touchmove',event=>{if(touchY!==undefined&&Math.abs((event.touches[0]?.clientY??touchY)-touchY)>12){close();touchY=undefined}},{passive:true});
 document.addEventListener('touchend',()=>{touchY=undefined},{passive:true});
 document.addEventListener('touchcancel',()=>{touchY=undefined},{passive:true});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&open())close(true)});
 matchMedia('(min-width: 901px)').addEventListener('change',event=>{if(event.matches)close()});
 window.addEventListener('pageshow',()=>close());
}
