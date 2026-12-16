(() => {
 const root=document.documentElement;
 const buttons=document.querySelectorAll('[data-theme-toggle]');
 const system=matchMedia('(prefers-color-scheme: dark)');
 let preference;try{preference=localStorage.getItem('studio-theme')}catch{}
 const apply=value=>{root.dataset.theme=value;buttons.forEach(b=>{b.hidden=false;b.setAttribute('aria-label',value==='dark'?'فعال‌کردن تم روشن':'فعال‌کردن تم تاریک')})};
 apply(preference==='light'||preference==='dark'?preference:system.matches?'dark':'light');
 buttons.forEach(b=>b.addEventListener('click',()=>{preference=root.dataset.theme==='dark'?'light':'dark';apply(preference);try{localStorage.setItem('studio-theme',preference)}catch{}}));
 system.addEventListener('change',()=>{if(!preference)apply(system.matches?'dark':'light')});
 const toggle=document.querySelector('[data-nav-toggle]'),menu=document.getElementById('sidebar-content');
 if(toggle&&menu){
  const mobile=matchMedia('(max-width: 820px)');
  const set=expanded=>{menu.hidden=!expanded;toggle.setAttribute('aria-expanded',String(expanded))};
  const sync=()=>{toggle.hidden=!mobile.matches;set(!mobile.matches)};
  sync();mobile.addEventListener('change',sync);
  toggle.addEventListener('click',()=>set(menu.hidden));
  menu.addEventListener('keydown',e=>{if(e.key==='Escape'&&mobile.matches){set(false);toggle.focus()}});
 }
 const body=document.querySelector('[data-body]'),counter=document.querySelector('[data-count]');
 if(body&&counter){const update=()=>{counter.textContent=body.value.length.toLocaleString('fa-IR')+' / ۶۰٬۰۰۰ نویسه'};counter.hidden=false;body.addEventListener('input',update);update()}

 const forms=[...document.querySelectorAll('[data-profile-upload]')];
 let uploading=false;
 for(const form of forms){
  form.hidden=false;
  const input=form.elements.file,crop=form.elements.crop,canvas=form.parentElement.querySelector('[data-crop-preview]'),img=form.parentElement.querySelector('[data-current]'),status=form.querySelector('[data-upload-status]');
  let bitmap=null,generation=0;
  const render=()=>{
   if(!bitmap||!canvas)return;
   const side=Math.min(bitmap.width,bitmap.height),p=crop.value;
   const x=p==='west'?0:p==='east'?bitmap.width-side:(bitmap.width-side)/2;
   const y=p==='north'?0:p==='south'?bitmap.height-side:(bitmap.height-side)/2;
   const ctx=canvas.getContext('2d');ctx.clearRect(0,0,360,360);ctx.drawImage(bitmap,x,y,side,side,0,0,360,360);
   canvas.hidden=false;if(img)img.hidden=true;
  };
  input.addEventListener('change',async()=>{
   const current=++generation;bitmap?.close();bitmap=null;if(canvas)canvas.hidden=true;if(img)img.hidden=false;status.textContent='';
   const file=input.files[0];if(!file||!canvas)return;
   if(file.size>10*1024*1024){status.textContent='حجم رسانه بیش از حد مجاز است.';return}
   try{const next=await createImageBitmap(file);if(current!==generation){next.close();return}if(next.width*next.height>40000000){next.close();throw Error('oversize')}bitmap=next;render()}catch{status.textContent='پیش‌نمایش تصویر ممکن نیست؛ فایل را بررسی کن.'}
  });
  crop?.addEventListener('change',render);
  form.addEventListener('submit',async e=>{
   e.preventDefault();if(uploading)return;
   const file=input.files[0];if(!file)return;
   const slot=form.dataset.slot;
   if(file.size>(slot==='resume'?20:10)*1024*1024){status.textContent='حجم فایل بیش از حد مجاز است.';return}
   uploading=true;forms.forEach(f=>f.querySelector('button').disabled=true);status.textContent='در حال ذخیره فایل…';
   try{
    const res=await fetch('/profile/media/'+slot+(crop?'?crop='+encodeURIComponent(crop.value):''),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Studio-CSRF':form.dataset.csrf,'X-Studio-Revision':form.dataset.revision},body:file});
    if(!res.ok)throw Error(res.status===409?'نسخه جدیدتری وجود دارد؛ صفحه را تازه‌سازی کن.':'فایل ذخیره نشد. نوع، اندازه و اتصال را بررسی کن.');
    const {revision}=await res.json();
    forms.forEach(f=>f.dataset.revision=String(revision));document.querySelector('[data-profile-revision]').value=String(revision);
    ++generation;bitmap?.close();bitmap=null;input.value='';if(canvas)canvas.hidden=true;if(img){img.src='/profile/media/'+slot+'?v='+revision;img.hidden=false}
    status.textContent='فایل ذخیره شد.';
   }catch(error){status.textContent=error.message||'خطا در ذخیره فایل.'}
   finally{uploading=false;forms.forEach(f=>f.querySelector('button').disabled=false)}
  });
 }

 const projectUpload=document.querySelector('[data-project-upload]');
 if(projectUpload){
  projectUpload.hidden=false;
  projectUpload.addEventListener('submit',async e=>{
   e.preventDefault();const file=projectUpload.elements.file.files[0],status=projectUpload.querySelector('[data-upload-status]'),button=projectUpload.querySelector('button');
   if(!file||button.disabled)return;
   if(file.size>10*1024*1024){status.textContent='حجم فایل بیش از حد مجاز است.';return}
   button.disabled=true;status.textContent='در حال ذخیره کاور…';
   try{
    const response=await fetch(projectUpload.dataset.url,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Studio-CSRF':projectUpload.dataset.csrf,'X-Studio-Revision':projectUpload.dataset.revision},body:file});
    if(!response.ok)throw Error(response.status===409?'نسخه جدیدتری وجود دارد؛ صفحه را تازه‌سازی کن.':'ذخیره کاور ناموفق بود.');
    const {revision}=await response.json();projectUpload.dataset.revision=String(revision);document.querySelector('[data-project-revision]').value=String(revision);
    let img=document.querySelector('[data-project-image]');
    if(!img){img=document.createElement('img');img.className='project-cover';img.alt='کاور فعلی';img.dataset.projectImage='';document.querySelector('[data-project-placeholder]')?.replaceWith(img)}
    img.src=projectUpload.dataset.url+'?v='+revision;projectUpload.elements.file.value='';status.textContent='کاور ذخیره شد.';
   }catch(error){status.textContent=error.message}finally{button.disabled=false}
  });
 }

 const certUploads=[...document.querySelectorAll('[data-cert-upload]')];
 let certBusy=false;
 for(const form of certUploads){
  form.hidden=false;
  form.addEventListener('submit',async e=>{
   e.preventDefault();const file=form.elements.file.files[0],slot=form.dataset.slot,status=form.querySelector('[data-upload-status]');
   if(!file||certBusy)return;
   if(file.size>(slot==='pdf'?20:10)*1024*1024){status.textContent='حجم فایل بیش از حد مجاز است.';return}
   certBusy=true;certUploads.forEach(f=>f.querySelector('button').disabled=true);status.textContent='در حال ذخیره…';
   try{
    const response=await fetch(form.dataset.url,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Studio-CSRF':form.dataset.csrf,'X-Studio-Revision':form.dataset.revision},body:file});
    if(!response.ok)throw Error(response.status===409?'نسخه جدیدتری وجود دارد؛ صفحه را تازه‌سازی کن.':'فایل ذخیره نشد.');
    const {revision}=await response.json();
    certUploads.forEach(f=>f.dataset.revision=String(revision));document.querySelectorAll('[data-cert-revision]').forEach(e=>e.value=String(revision));
    if(slot==='image'){
     let img=document.querySelector('[data-cert-preview=image]');
     if(!img){img=document.createElement('img');img.className='cert-image';img.alt='تصویر مدرک فعلی';img.dataset.certPreview='image';document.querySelector('[data-cert-placeholder]')?.replaceWith(img)}
     img.src=form.dataset.url+'?v='+revision;
    }else document.querySelector('[data-cert-pdf]').hidden=false;
    form.elements.file.value='';status.textContent='فایل ذخیره شد.';
   }catch(error){status.textContent=error.message}finally{certBusy=false;certUploads.forEach(f=>f.querySelector('button').disabled=false)}
  });
 }

 const articleForm=document.querySelector('[data-article-form]');
 if(articleForm){
  const format=articleForm.elements.format,body=articleForm.elements.body,toolbar=articleForm.querySelector('[data-format-toolbar]'),status=articleForm.querySelector('[data-autosave-status]');
  const sync=()=>{toolbar.hidden=format.value==='plain'};
  format.addEventListener('change',sync);sync();
  let timer,dirty=false,saving=false,submitting=false,uploadingArticle=false,pendingSubmit=null;
  const writer=window.KianWriter?.(articleForm);
  window.addEventListener('beforeunload',event=>{if((dirty||saving||uploadingArticle)&&!submitting){event.preventDefault();event.returnValue=''}});
  const queue=()=>{dirty=true;clearTimeout(timer);if(articleForm.elements.article_id&&!submitting)timer=setTimeout(autosave,1600)};
  const autosave=async()=>{
   if(!dirty||saving||submitting||uploadingArticle||writer?.busy()||!articleForm.checkValidity())return;
   saving=true;dirty=false;status.hidden=false;status.textContent='در حال ذخیره خودکار خصوصی…';
   try{const data=new URLSearchParams(new FormData(articleForm));data.set('status','draft');
    const r=await fetch('/articles/'+articleForm.elements.article_id.value+'/autosave',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:data});
    if(!r.ok)throw Error(r.status===409?'تغییر هم‌زمان شناسایی شد؛ متن را کپی کن و نسخه جدید را در زبانه دیگری بررسی کن.':'ذخیره خودکار انجام نشد.');
    const result=await r.json();if(typeof result.token!=='string')throw Error('پاسخ ذخیره نامعتبر است.');articleForm.elements.workspace_token.value=result.token;
    status.textContent='نسخه خصوصی به‌صورت خودکار ذخیره شد.';
   }catch(error){dirty=true;pendingSubmit=null;status.textContent=error.message;return}
   finally{saving=false}
   if(pendingSubmit){const button=pendingSubmit;pendingSubmit=null;if(button)articleForm.requestSubmit(button);else articleForm.requestSubmit();return}
   if(dirty&&!submitting)timer=setTimeout(autosave,1600);
  };
  articleForm.addEventListener('input',queue);
  articleForm.addEventListener('submit',e=>{if(e.submitter?.formTarget==='_blank')return;if(saving){e.preventDefault();pendingSubmit=e.submitter;return}if(uploadingArticle){e.preventDefault();status.hidden=false;status.textContent='ابتدا بارگذاری رسانه را کامل کن.';return}if(e.submitter?.textContent.trim()==='لغو انتشار'&&!window.confirm('مقاله از دسترس عمومی خارج شود؟')){e.preventDefault();return}submitting=true;clearTimeout(timer)});
  const insert=(kind,src)=>{
   if(writer?.active()){writer.insert(kind,src);return}
   if(kind==='undo'||kind==='redo'){body.focus();document.execCommand(kind);return}
   if(format.value==='plain'){format.value='markdown';sync()}
   if(kind==='video'||kind==='image'){
    const video=kind==='video',label=window.prompt(video?'توضیح ویدیو':'متن جایگزین تصویر','');
    if(label===null||(video&&!label.trim()))return;
    const el=document.createElement(video?'video':'img');el.src=src;
    el.setAttribute(video?'aria-label':'alt',label.trim().slice(0,300));
    if(video){el.controls=true;el.playsInline=true;el.preload='none'}
    const caption=label.replace(/[\r\n\]]/g,' ').slice(0,300);
    const markup=format.value==='html'?el.outerHTML:'!['+caption+']('+src+')';
    body.focus();body.setSelectionRange(body.selectionStart,body.selectionStart);
    if(!document.execCommand('insertText',false,'\n\n'+markup+'\n\n')){
     body.setRangeText('\n\n'+markup+'\n\n',body.selectionStart,body.selectionEnd,'end');
     body.dispatchEvent(new Event('input',{bubbles:true}));
    }
    return;
   }
   const start=body.selectionStart,end=body.selectionEnd,selected=body.value.slice(start,end),t=selected||'متن';
   const html=format.value==='html',fence=String.fromCharCode(96).repeat(3),safe=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
   const h={subheading:'<h3>'+safe(t)+'</h3>',insertOrderedList:'<ol><li>'+safe(t)+'</li></ol>',strikeThrough:'<del>'+safe(t)+'</del>',insertHorizontalRule:'<hr>',heading:'<h2>'+safe(t)+'</h2>',bold:'<strong>'+safe(t)+'</strong>',italic:'<em>'+safe(t)+'</em>',quote:'<blockquote>'+safe(t)+'</blockquote>',list:'<ul><li>'+safe(t)+'</li></ul>',code:'<pre><code>'+safe(t)+'</code></pre>',table:'<table><thead><tr><th>عنوان</th><th>عنوان</th></tr></thead><tbody><tr><td>متن</td><td>متن</td></tr></tbody></table>',link:'<a href="https://example.com">'+safe(t)+'</a>',image:'<img src="'+safe(src||'')+'" alt="توضیح تصویر">'};
   const m={subheading:'\n### '+t+'\n',insertOrderedList:'\n1. '+t+'\n',strikeThrough:'~~'+t+'~~',insertHorizontalRule:'\n\n---\n\n',heading:'\n## '+t+'\n',bold:'**'+t+'**',italic:'*'+t+'*',quote:'\n> '+t+'\n',list:'\n- '+t+'\n',code:'\n'+fence+'\n'+t+'\n'+fence+'\n',table:'\n| عنوان | عنوان |\n| --- | --- |\n| متن | متن |\n',link:'['+t+'](https://example.com)',image:'\n![توضیح تصویر]('+src+')\n'};
   body.focus();const value=(html?h:m)[kind];
   if(!document.execCommand('insertText',false,value)){body.setRangeText(value,start,end,'end');body.dispatchEvent(new Event('input',{bubbles:true}))}
  };
  toolbar.addEventListener('click',e=>{const button=e.target.closest('[data-insert]');if(button)insert(button.dataset.insert)});
  const assets=document.querySelector('[data-article-assets]');
  const media=document.querySelector('#writer-media'),picker=document.createElement('dialog');
  if(media){
   picker.className='writer-picker';picker.setAttribute('aria-label','رسانه‌های مقاله');
   const close=document.createElement('button');close.type='button';close.textContent='بستن ×';
   close.onclick=()=>picker.close();picker.append(close);media.before(picker);
   toolbar.querySelector('[data-open-media]').onclick=()=>{picker.append(media);picker.showModal()};
   picker.onclose=()=>picker.after(media);
  }
  assets?.addEventListener('click',e=>{
   const image=e.target.closest('[data-asset-insert]'),cover=e.target.closest('[data-asset-cover]'),video=e.target.closest('[data-asset-video]'),slot=e.target.closest('[data-asset-slot]');
   if(picker.open&&(image||video||slot||cover))picker.close();
   if(image){writer?.showTab('write');insert('image',image.dataset.assetInsert)}
   if(video){writer?.showTab('write');insert('video',video.dataset.assetVideo)}
   if(slot&&['cover_mobile','cover_social','cover_video'].includes(slot.dataset.assetSlot)){articleForm.elements[slot.dataset.assetSlot].value=slot.dataset.assetSrc;writer?.updateCovers();writer?.showTab('publish');queue();status.hidden=false;status.textContent='رسانه انتخاب شد؛ تنظیمات انتشار را بررسی کن.';articleForm.querySelector('[data-writer-controls]').scrollIntoView({block:'start'})}
   if(cover){articleForm.elements.cover.value=cover.dataset.assetCover;writer?.updateCovers();writer?.showTab('publish');queue();status.hidden=false;status.textContent='کاور انتخاب شد؛ توضیح کاور را در تنظیمات انتشار وارد کن.';articleForm.querySelector('[data-writer-controls]').scrollIntoView({block:'start'})}
  });
  const upload=document.querySelector('[data-article-upload]');
  if(upload){
   upload.hidden=false;
   upload.addEventListener('submit',async e=>{
    e.preventDefault();const file=upload.elements.file.files[0],button=upload.querySelector('button'),msg=upload.querySelector('[data-upload-status]');
    if(!file||button.disabled)return;const video=file.type==='video/mp4'||/\.mp4$/i.test(file.name);if(file.size>(video?16:10)*1024*1024){msg.textContent='حجم تصویر بیش از حد مجاز است.';return}
    button.disabled=true;uploadingArticle=true;msg.textContent='در حال بارگذاری…';
    try{const r=await fetch('/articles/'+upload.dataset.id+'/assets'+(video?'?type=video':''),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Studio-CSRF':upload.dataset.csrf,'X-Studio-Revision':upload.dataset.revision},body:file});if(!r.ok)throw Error('بارگذاری ناموفق بود.');
     const {path}=await r.json();if(!/^\/article-media\/[0-9]+\/[a-f0-9]{64}\.(webp|mp4)$/.test(path))throw Error('Invalid response');
     if(![...assets.querySelectorAll('[data-asset-insert],[data-asset-video]')].some(b=>b.dataset.assetInsert===path||b.dataset.assetVideo===path)){
      const item=document.createElement('div');item.className='asset-item';const media=document.createElement(video?'video':'img');media.src=path;if(video){media.controls=true;media.preload='none';media.playsInline=true;media.setAttribute('aria-label','پیش‌نمایش ویدیو')}else media.alt='';item.append(media);
      const add=(key,label,slot)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.dataset[key]=slot||path;if(slot)b.dataset.assetSrc=path;b.textContent=label;item.append(b)};
      if(video){add('assetVideo','درج ویدیو');add('assetSlot','کاور ویدیویی','cover_video')}
      else{add('assetInsert','درج در متن');add('assetCover','انتخاب کاور');add('assetSlot','کاور موبایل','cover_mobile');add('assetSlot','کاور اجتماعی','cover_social')}
      assets.append(item);
     }
     upload.elements.file.value='';msg.textContent=video?'ویدیو ذخیره شد.':'تصویر ذخیره شد.';
    }catch(error){msg.textContent=error.message}finally{button.disabled=false;uploadingArticle=false;if(dirty&&!submitting)timer=setTimeout(autosave,1600)}
   });
  }
 }
})();