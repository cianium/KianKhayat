/* Owner-only writing workspace, adapted from the editorial workflow in Shayran.
   All HTML entering the editor is rendered by the existing server sanitizer.
   Clipboard and drag/drop never insert arbitrary HTML. Server validation remains authoritative. */
(() => {
 'use strict';
 window.KianWriter=form=>{
  const one=s=>form.querySelector(s),all=s=>[...form.querySelectorAll(s)];
  const body=form.elements.body,format=form.elements.format,language=form.elements.language;
  const editor=one('[data-rich-editor]'),mode=one('[data-writer-rich]'),status=one('[data-writer-mode-status]');
  if(!editor||!mode)return null;
  let active=false,busy=false,range=null,current='write',focus=false;
  const tabs=all('[data-writer-tab]'),panels=all('[data-writer-panel]'),focusButton=one('[data-writer-focus]');
  const changeTab=name=>{
   current=name;
   tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.writerTab===name)));
   panels.forEach(p=>p.hidden=p.dataset.writerPanel!==name);
  };
  one('[data-writer-controls]').hidden=false;one('[data-writer-mode]').hidden=false;
  tabs.forEach(b=>b.addEventListener('click',()=>changeTab(b.dataset.writerTab)));
  changeTab('write');
  const setFocus=value=>{
   focus=value;document.documentElement.classList.toggle('writer-focus',value);
   focusButton.setAttribute('aria-pressed',String(value));focusButton.textContent=value?'خروج از حالت تمرکز':'حالت تمرکز';
   if(value)changeTab('write');
  };
  focusButton.addEventListener('click',()=>setFocus(!focus));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&focus){setFocus(false);focusButton.focus()}});
  const updateSEO=()=>{
   const title=form.elements.seo_title.value.trim()||form.elements.title.value.trim();
   const description=form.elements.seo_description.value.trim()||form.elements.summary.value.trim();
   one('[data-seo-title]').textContent=title||'عنوان مقاله';
   one('[data-seo-description]').textContent=description||'توضیحات مقاله';
   one('[data-seo-length]').textContent='عنوان: '+title.length.toLocaleString('fa-IR')+' / ۶۵ · توضیحات: '+description.length.toLocaleString('fa-IR')+' / ۱۶۰';
   const raw=active?editor.textContent:body.value;
   let count=0;try{for(const x of new Intl.Segmenter(language.value||'fa',{granularity:'word'}).segment(raw))if(x.isWordLike)count++}catch{count=raw.trim().split(/\s+/).filter(Boolean).length}
   const words=one('[data-writer-words]');words.hidden=false;words.textContent=count.toLocaleString('fa-IR')+' واژه · حدود '+Math.max(1,Math.ceil(count/220)).toLocaleString('fa-IR')+' دقیقه مطالعه';
  };
  form.addEventListener('input',updateSEO);updateSEO();
  const allowed=new Set('p h2 h3 h4 h5 h6 blockquote ul ol li strong em b i u s del code pre br hr a img video div table thead tbody tr th td caption sup sub'.split(' '));
  const discard=new Set('script style iframe object embed svg math template noscript link meta input form button audio'.split(' '));
  const imagePath=src=>{const m=String(src||'').match(/^\/article-media\/([1-9][0-9]{0,11})\/[a-f0-9]{64}\.webp$/);return !!m&&m[1]===form.elements.article_id?.value};
  const videoPath=src=>{const m=String(src||'').match(/^\/article-media\/([1-9][0-9]{0,11})\/[a-f0-9]{64}\.mp4$/);return !!m&&m[1]===form.elements.article_id?.value};
  const linkPath=href=>typeof href==='string'&&!/[\u0000-\u0020\\]/.test(href)&&(/^(https?:\/\/|mailto:|#)/i.test(href)||/^\/(?!\/)/.test(href));
  // Copy nodes, rather than trusting HTML attributes created by contenteditable.
  const cleanNodes=source=>{
   const out=document.createElement('template');
   const copy=(nodes,parent)=>{
    for(const node of nodes){
     if(node.nodeType===Node.TEXT_NODE){parent.append(document.createTextNode(node.data));continue}
     if(node.nodeType!==Node.ELEMENT_NODE||discard.has(node.localName))continue;
     let tag=node.localName;if(tag==='h1')tag='h2';if(tag==='div'&&!node.querySelector('div,p,h1,h2,h3,h4,h5,h6,ul,ol,table,pre,blockquote'))tag='p';
     if(!allowed.has(tag)){copy(node.childNodes,parent);continue}
     const el=document.createElement(tag);
     if(tag==='a'){const href=node.getAttribute('href');if(linkPath(href))el.setAttribute('href',href);const title=node.getAttribute('title');if(title)el.title=title}
     if(tag==='img'){const src=node.getAttribute('src');if(!imagePath(src))continue;el.setAttribute('src',src);el.alt=node.getAttribute('alt')||'';el.loading='lazy'}
     if(tag==='video'){const src=node.getAttribute('src');if(!videoPath(src))continue;el.setAttribute('src',src);el.controls=true;el.playsInline=true;el.preload='none';el.setAttribute('aria-label',(node.getAttribute('aria-label')||'ویدیو').slice(0,300))}
     if(tag==='code'&&/^language-[a-z0-9-]+$/.test(node.className))el.className=node.className;
     if(tag==='div'&&node.classList.contains('article-ref'))el.className='article-ref';
     if(tag==='th'&&['col','row','colgroup','rowgroup'].includes(node.getAttribute('scope')))el.setAttribute('scope',node.getAttribute('scope'));
     if(tag==='ol'&&/^-?[0-9]{1,6}$/.test(node.getAttribute('start')||''))el.setAttribute('start',node.getAttribute('start'));
     copy(node.childNodes,el);parent.append(el);
    }
   };
   copy(source.childNodes,out.content);return out;
  };
  const sync=()=>{
   if(!active)return;
   const cleaned=cleanNodes(editor),html=cleaned.innerHTML;
   body.value=(cleaned.content.textContent.trim()||cleaned.content.querySelector('img,video'))?html:'';
   status.textContent=body.value.length>60000?'متن از حد مجاز ۶۰٬۰۰۰ نویسه بیشتر است.':'';
   body.setCustomValidity(body.value.length>60000?'متن بیش از حد مجاز است.':'');
   body.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const updateCovers=()=>{
   const paths=['cover','cover_mobile','cover_social','cover_video'];
   for(const name of paths){const value=form.elements[name].value.trim(),node=one('[data-cover-preview='+name+']'),empty=one('[data-cover-empty='+name+']'),valid=name==='cover_video'?videoPath(value):imagePath(value);if(!node)continue;
    if(valid){if(node.getAttribute('src')!==value)node.setAttribute('src',value);if(name==='cover_video'){const poster=form.elements.cover.value.trim();if(imagePath(poster))node.setAttribute('poster',poster);else node.removeAttribute('poster')}}else if(node.hasAttribute('src')){node.removeAttribute('src');if(name==='cover_video')node.load()}
    node.hidden=!valid;empty.hidden=valid;one('[data-clear-cover='+name+']').disabled=!value;
   }
  };
  all('[data-clear-cover]').forEach(button=>button.addEventListener('click',()=>{const name=button.dataset.clearCover;if(name==='cover'&&(form.elements.cover_mobile.value||form.elements.cover_video.value)&&!window.confirm('با حذف کاور اصلی، کاور موبایل و ویدیویی نیز از این مقاله جدا می‌شوند. ادامه می‌دهی؟'))return;form.elements[name].value='';if(name==='cover'){form.elements.cover_mobile.value='';form.elements.cover_video.value=''}updateCovers();form.dispatchEvent(new Event('input',{bubbles:true}))}));
  form.addEventListener('input',updateCovers);updateCovers();
  const setMode=value=>{
   active=value;editor.hidden=!value;body.closest('label').hidden=value;format.closest('label').hidden=value;
   // The visually hidden source textarea must not be a required, unfocusable control.
   body.required=!value;mode.setAttribute('aria-pressed',String(value));mode.textContent=value?'ویرایش سورس HTML':'ویرایش بصری';
   if(!value){body.setCustomValidity('');range=null}
   updateSEO();
  };
  const convert=async()=>{
   if(busy)return;
   if(active){sync();setMode(false);body.focus();return}
   if(body.value.trim()&&format.value!=='html'&&!window.confirm('متن به HTML تبدیل می‌شود. قالب منبع Markdown یا متن ساده پس از این تبدیل حفظ نمی‌شود. ادامه می‌دهی؟'))return;
   const originalBody=body.value,originalFormat=format.value;
   busy=true;mode.disabled=true;status.textContent='در حال آماده‌سازی…';
   try{
    let html='';
    if(originalBody.trim()){
     const data=new URLSearchParams({csrf:form.elements.csrf.value,body:originalBody,format:originalFormat});
     if(form.elements.article_id)data.set('article_id',form.elements.article_id.value);
     const response=await fetch('/articles/render',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:data});
     if(!response.ok)throw Error('تبدیل متن انجام نشد.');
     html=(await response.json()).html;
    }
    if(body.value!==originalBody||format.value!==originalFormat)throw Error('متن در زمان تبدیل تغییر کرد؛ دوباره تلاش کن.');
    if(typeof html!=='string'||html.length>60000)throw Error('خروجی HTML از حد مجاز بیشتر است.');
    const template=document.createElement('template');template.innerHTML=html;
    editor.replaceChildren(cleanNodes(template.content).content);
    format.value='html';format.dispatchEvent(new Event('change',{bubbles:true}));
    setMode(true);sync();editor.focus();status.textContent='';
   }catch(error){status.textContent=error.message}
   finally{busy=false;mode.disabled=false;body.dispatchEvent(new Event('input',{bubbles:true}))}
  };
  mode.addEventListener('click',convert);
  document.addEventListener('selectionchange',()=>{
   const sel=window.getSelection();
   if(active&&sel?.rangeCount&&editor.contains(sel.anchorNode)&&editor.contains(sel.focusNode))range=sel.getRangeAt(0).cloneRange();
  });
  const restore=()=>{
   editor.focus();const sel=window.getSelection();
   if(range&&editor.contains(range.commonAncestorContainer)){sel.removeAllRanges();sel.addRange(range)}
   else {const r=document.createRange();r.selectNodeContents(editor);r.collapse(false);sel.removeAllRanges();sel.addRange(r)}
  };
  const insertText=text=>{restore();document.execCommand('insertText',false,text);sync()};
  editor.addEventListener('paste',e=>{e.preventDefault();insertText(e.clipboardData?.getData('text/plain')||'')});
  editor.addEventListener('drop',e=>e.preventDefault());
  editor.addEventListener('beforeinput',e=>{if(['insertFromDrop','insertFromPasteAsQuotation'].includes(e.inputType))e.preventDefault()});
  editor.addEventListener('input',sync);
  form.querySelector('[data-format-toolbar]').addEventListener('mousedown',e=>{if(active&&e.target.closest('button'))e.preventDefault()});
  const insert=(kind,src)=>{
   if(!active||busy)return;
   restore();
   if(kind==='link'){
    const value=window.prompt('نشانی پیوند (HTTPS یا مسیر داخلی)','https://');
    if(!value||!linkPath(value))return;restore();
    if(window.getSelection().isCollapsed)document.execCommand('insertText',false,value);
    else document.execCommand('createLink',false,value);
   }else if(kind==='image'){
    if(!imagePath(src))return;
    const alt=window.prompt('متن جایگزین تصویر','');if(alt===null)return;
    const img=document.createElement('img');img.src=src;img.alt=alt.slice(0,300);restore();document.execCommand('insertHTML',false,img.outerHTML);
   }else if(kind==='video'){
    if(!videoPath(src))return;const label=window.prompt('توضیح ویدیو','');if(!label?.trim())return;const el=document.createElement('video');el.src=src;el.controls=true;el.playsInline=true;el.preload='none';el.setAttribute('aria-label',label.trim().slice(0,300));restore();document.execCommand('insertHTML',false,el.outerHTML+'<p><br></p>');
   }else if(kind==='table'){
    document.execCommand('insertHTML',false,'<table><thead><tr><th scope="col">عنوان</th><th scope="col">عنوان</th></tr></thead><tbody><tr><td>متن</td><td>متن</td></tr></tbody></table><p><br></p>');
   }else if(kind==='heading'||kind==='subheading'||kind==='quote'||kind==='code'){
    document.execCommand('formatBlock',false,{heading:'h2',subheading:'h3',quote:'blockquote',code:'pre'}[kind]);
   }else if(kind==='list')document.execCommand('insertUnorderedList',false);
   else if(['bold','italic','underline','strikeThrough','insertHorizontalRule','undo','redo','insertOrderedList'].includes(kind))document.execCommand(kind,false);
   sync();
  };
  // Move to the first invalid section before the browser tries to focus a field.
  form.addEventListener('invalid',e=>{const panel=e.target.closest('[data-writer-panel]');if(panel)changeTab(panel.dataset.writerPanel);if(active&&e.target===body){e.preventDefault();editor.focus()}},true);
  form.addEventListener('submit',e=>{
   if(busy){e.preventDefault();e.stopImmediatePropagation();return}
   if(active)sync();
   if(!body.value.trim()||body.value.length>60000){e.preventDefault();e.stopImmediatePropagation();changeTab('write');status.textContent='متن مقاله را کامل کن و محدودیت حجم را رعایت کن.';if(active)editor.focus();else body.focus()}
  },true);
  return {active:()=>active,busy:()=>busy,insert,showTab:changeTab,updateCovers};
 };
})();
