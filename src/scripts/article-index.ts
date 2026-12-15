import {journalCover,journalPostURL,journalDirection,journalLanguage,journalDate} from '../data/journal-index';
import type {PublicPost} from '../data/studio-public';
const text=(value:unknown)=>typeof value==='string'?value:'';
const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک');
const element=<K extends keyof HTMLElementTagNameMap>(tag:K,className='',content='')=>{
 const node=document.createElement(tag);if(className)node.className=className;if(content)node.textContent=content;return node;
};
const validPost=(value:unknown):value is PublicPost=>{
 if(!value||typeof value!=='object')return false;
 const a=value as Record<string,unknown>;
 if(typeof a.language!=='string'||!/^[A-Za-z0-9-]{1,35}$/.test(a.language)||typeof a.slug!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.slug)||a.slug.length>100||typeof a.title!=='string'||typeof a.summary!=='string')return false;
 try{return Intl.getCanonicalLocales(a.language)[0]===a.language}catch{return false}
};
function card(a:PublicPost,locale:string,readLabel:string,featuredLabel:string){
 const url=journalPostURL(a),language=journalLanguage(a.language,locale);
 const article=element('article','journal-index-card editorial-card');
 article.lang=a.language;article.dir=journalDirection(a.language);
 article.dataset.articleFilterCard='';article.dataset.language=a.language;article.dataset.search=[a.title,a.summary,text(a.category),text(a.tags),language].join(' ');
 const coverLink=element('a','editorial-cover-link');coverLink.href=url;coverLink.tabIndex=-1;coverLink.setAttribute('aria-hidden','true');
 const frame=element('div','article-cover-frame'),art=element('div','article-cover-art');
 art.setAttribute('aria-hidden','true');art.append(element('span','cover-art-orbit'),element('span','cover-art-label',text(a.category)||language));frame.append(art);
 const cover=journalCover(text(a.cover)),mobile=journalCover(text(a.cover_mobile));
 if(cover){
  const picture=element('picture'),image=element('img','article-cover');
  if(mobile){const source=element('source');source.media='(max-width: 600px)';source.srcset=mobile;picture.append(source)}
  image.src=cover;image.alt=text(a.cover_alt)||a.title;image.loading='lazy';image.decoding='async';image.width=1440;image.height=810;
  image.addEventListener('error',()=>picture.hidden=true,{once:true});picture.append(image);frame.append(picture);
 }
 coverLink.append(frame);article.append(coverLink);
 const copy=element('div','editorial-copy'),cats=element('div','article-cats');
 cats.append(element('span','article-cat',language));if(text(a.category))cats.append(element('span','article-cat',a.category));
 if(a.featured===true){const feature=element('span','article-cat editorial-featured',featuredLabel);feature.lang=locale;cats.append(feature)}
 const title=element('h3','journal-index-title'),titleLink=element('a','',a.title);titleLink.href=url;title.append(titleLink);
 const meta=element('div','article-meta'),date=journalDate(a,locale);if(date)meta.append(element('span','',date));
 const actions=element('div','editorial-actions'),read=element('a','project-link primary',readLabel+' '),arrow=element('span','','↗');
 read.href=url;read.lang=locale;arrow.setAttribute('aria-hidden','true');read.append(arrow);actions.append(read);
 copy.append(cats,title,element('p','article-summary',a.summary),meta,actions);article.append(copy);return article;
}
export function initArticleIndex(){
 const root=document.querySelector<HTMLElement>('#page-articles');
 if(!root)return;
 const locale=root.dataset.indexLocale||'en',controls=root.querySelector<HTMLElement>('[data-index-controls]'),search=root.querySelector<HTMLInputElement>('[data-index-search]'),language=root.querySelector<HTMLSelectElement>('[data-index-language]'),grid=root.querySelector<HTMLElement>('[data-journal-grid]'),journal=root.querySelector<HTMLElement>('[data-journal-section]'),archive=root.querySelector<HTMLElement>('[data-archive-section]'),empty=root.querySelector<HTMLElement>('[data-index-empty]');
 if(!controls||!search||!language||!grid||!journal||!archive||!empty)return;
 const cards=()=>Array.from(root.querySelectorAll<HTMLElement>('[data-article-filter-card]'));
 const filter=()=>{
  const q=normalize(search.value.trim()),lang=language.value;
  for(const item of cards())item.hidden=Boolean((lang&&item.dataset.language!==lang)||(q&&!normalize(item.dataset.search||'').includes(q)));
  journal.hidden=!grid.querySelector('[data-article-filter-card]:not([hidden])');
  archive.hidden=!archive.querySelector('[data-article-filter-card]:not([hidden])');
  empty.hidden=!(journal.hidden&&archive.hidden);
 };
 const refresh=()=>{
  const previous=language.value,languages=[...new Set(cards().map(item=>item.dataset.language||'').filter(Boolean))].sort();
  language.replaceChildren(new Option(root.dataset.allLabel||'All languages',''),...languages.map(lang=>new Option(journalLanguage(lang,locale),lang)));
  if(languages.includes(previous))language.value=previous;
  controls.hidden=cards().length<2&&!search.value&&!language.value;
  language.parentElement!.hidden=languages.length<2&&!language.value;filter();
 };
 search.addEventListener('input',filter);language.addEventListener('change',filter);refresh();
 // The static approved listing is the no-JS/offline fallback. A successful response
 // replaces it with the current published catalog, including an authoritative empty list.
 void (async()=>{
  try{
   const response=await fetch('https://blog.kiankhayat.me/public/articles.json',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(6000)});
   if(!response.ok)return;
   const data=await response.json();
   if(data?.version!==1||!Array.isArray(data.articles)||!data.articles.every(validPost))return;
   const rows:PublicPost[]=data.articles;
   const sorted=[...rows].sort((a,b)=>Number(b.featured===true)-Number(a.featured===true));
   const fragment=document.createDocumentFragment();
   for(const a of sorted)fragment.append(card(a,locale,root.dataset.readLabel||'Read article',root.dataset.featuredLabel||'Featured'));
   grid.replaceChildren(fragment);
   refresh();
  }catch{/* Keep the approved snapshot and local archive available. */}
 })();
}
