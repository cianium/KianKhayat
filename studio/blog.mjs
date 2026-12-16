import sanitizeHtml from 'sanitize-html';
import {esc} from './core.mjs';
import {BLOG} from './config.mjs';
import {articleHTML,readingMinutes,assetPattern} from './article-format.mjs';
import {socialMetadata,feedLinks} from './blog-seo.mjs';
import {portfolioArticles} from './blog-index.mjs';
import {renderSiteHeader,renderSiteFooter} from './site-chrome.mjs';
const dictionaries={
 en:{brand:'Journal',eyebrow:'INDEPENDENT NOTES / KIAN KHAYAT',title:'Ideas worth exploring.',intro:'Essays on technology, learning, design and building things that matter.',search:'Search articles',language:'Article language',category:'Category',tag:'Tag',all:'All',apply:'Filter',clear:'Clear filters',results:'Articles',empty:'No articles match your selection.',portfolio:'Portfolio',home:'All articles',read:'Read article',toc:'Contents',related:'Related articles',translations:'Read in another language',author:'Written by',name:'Kian Khayat',share:'Copy article link',copied:'Link copied',copyError:'Select the link below to copy it.',minutes:'min read',previous:'Previous',next:'Next',theme:'Toggle theme',notFound:'Article not found',missing:'This article may have moved or is not published.',original:'Originally published',skip:'Skip to content',bookmark:'Save article',bookmarked:'Remove saved article',savedArticles:'Saved articles',readingProgress:'Reading progress',savedEmpty:'No available saved articles. Saved articles are stored only in this browser.',featured:'Featured',privacy:'Article request counts are aggregated by day; bookmarks stay in this browser.'},
 de:{brand:'Journal',eyebrow:'NOTIZEN / KIAN KHAYAT',title:'Ideen, die sich lohnen.',intro:'Essays über Technologie, Lernen, Design und sinnvolle Projekte.',search:'Artikel suchen',language:'Artikelsprache',category:'Kategorie',tag:'Schlagwort',all:'Alle',apply:'Filtern',clear:'Filter löschen',results:'Artikel',empty:'Keine passenden Artikel gefunden.',portfolio:'Portfolio',home:'Alle Artikel',read:'Artikel lesen',toc:'Inhalt',related:'Ähnliche Artikel',translations:'In einer anderen Sprache lesen',author:'Geschrieben von',name:'Kian Khayat',share:'Artikellink kopieren',copied:'Link kopiert',copyError:'Link unten zum Kopieren auswählen.',minutes:'Min. Lesezeit',previous:'Zurück',next:'Weiter',theme:'Farbschema wechseln',notFound:'Artikel nicht gefunden',missing:'Dieser Artikel ist möglicherweise nicht veröffentlicht.',original:'Ursprünglich veröffentlicht',skip:'Zum Inhalt springen',bookmark:'Artikel merken',bookmarked:'Merkliste entfernen',savedArticles:'Gemerkt',readingProgress:'Lesefortschritt',savedEmpty:'Keine verfügbaren gemerkten Artikel. Die Merkliste bleibt in diesem Browser.',featured:'Empfohlen',privacy:'Artikelaufrufe werden täglich aggregiert; die Merkliste bleibt in diesem Browser.'},
 fa:{brand:'ژورنال',eyebrow:'یادداشت‌ها / کیان خیاط',title:'ایده‌هایی که ارزش کشف دارند.',intro:'مقاله‌هایی درباره فناوری، یادگیری، طراحی و ساختن چیزهایی که اهمیت دارند.',search:'جست‌وجوی مقاله',language:'زبان مقاله',category:'دسته‌بندی',tag:'برچسب',all:'همه',apply:'اعمال فیلتر',clear:'پاک‌کردن فیلترها',results:'مقاله‌ها',empty:'مقاله‌ای مطابق فیلترها یافت نشد.',portfolio:'پورتفولیو',home:'همه مقاله‌ها',read:'مطالعه مقاله',toc:'فهرست مطالب',related:'مقاله‌های مرتبط',translations:'مطالعه به زبان دیگر',author:'نویسنده',name:'کیان خیاط',share:'کپی لینک مقاله',copied:'لینک کپی شد',copyError:'لینک زیر را برای کپی انتخاب کن.',minutes:'دقیقه مطالعه',previous:'قبلی',next:'بعدی',theme:'تغییر تم',notFound:'مقاله پیدا نشد',missing:'ممکن است مقاله جابه‌جا شده یا هنوز منتشر نشده باشد.',original:'تاریخ انتشار اصلی',skip:'رفتن به محتوا',bookmark:'نشان‌کردن مقاله',bookmarked:'حذف نشان مقاله',savedArticles:'مقاله‌های نشان‌شده',readingProgress:'پیشرفت مطالعه',savedEmpty:'مقاله نشان‌شده قابل نمایش نیست. نشان‌ها فقط در همین مرورگر ذخیره می‌شوند.',featured:'ویژه',privacy:'تعداد درخواست‌های مقاله روزانه تجمیع می‌شود؛ نشان‌ها فقط در همین مرورگر می‌مانند.'}
};
const readerLabels={
 en:{continue:'Continue reading',search:'Search',settings:'Reading settings',saved:'Reading list',all:'All articles',dismiss:'Dismiss'},
 de:{continue:'Weiterlesen',search:'Suche',settings:'Leseeinstellungen',saved:'Leseliste',all:'Alle Artikel',dismiss:'Schließen'},
 fa:{continue:'ادامه مطالعه',search:'جست‌وجو',settings:'تنظیمات مطالعه',saved:'لیست مطالعه',all:'همه مقاله‌ها',dismiss:'بستن'}
};
const readerIcons={
 home:'<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 bookmark:'<path d="M6 3h12v18l-6-4-6 4z"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="8"/>'
};
const readerIcon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+readerIcons[name]+'</svg>';
function readerNav(ui,body){
 const l=readerLabels[ui],home=query({ui}),saved='/saved/?ui='+ui;
 const active=body.includes('data-saved-library')?'bookmark':body.includes('journal-detail')?'':'home';
 const items=[['home',home,l.all],['search',home+'#journal-search',l.search],['bookmark',saved,l.saved],['settings',home+'#journal-preferences',l.settings]];
 return '<nav class="reader-bottom-nav" lang="'+ui+'" dir="'+direction(ui)+'" aria-label="'+esc(dictionaries[ui].brand)+'">'+items.map(([icon,href,label])=>'<a href="'+esc(href)+'"'+(active===icon?' aria-current="page"':'')+'>'+readerIcon(icon)+'<span>'+esc(label)+'</span></a>').join('')+'</nav>';
}
const uiLang=value=>Object.hasOwn(dictionaries,String(value||'').split('-')[0].toLowerCase())?String(value).split('-')[0].toLowerCase():'en';
export function direction(lang){
 try{const locale=new Intl.Locale(lang),info=locale.getTextInfo?.()||locale.textInfo;if(info?.direction)return info.direction;
 const script=locale.maximize().script;return ['Arab','Hebr','Thaa','Nkoo','Adlm','Syrc','Rohg','Samr','Mand'].includes(script)?'rtl':'ltr'}catch{return 'ltr'}
}
const canonicalLang=value=>{try{return Intl.getCanonicalLocales(value)[0]||''}catch{return ''}};
export const articlePath=a=>'/'+encodeURIComponent(a.language)+'/'+encodeURIComponent(a.slug)+'/';
const siteFor=lang=>lang==='fa'?'https://fa.kiankhayat.me':lang==='de'?'https://de.kiankhayat.me':'https://kiankhayat.me';
const langName=(lang,ui='en')=>{try{return new Intl.DisplayNames([ui],{type:'language'}).of(lang)||lang}catch{return lang}};
const fmtDate=(date,lang)=>{if(!date)return '';try{const d=new Date(date);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeZone:'UTC'}).format(d)}catch{return ''}};
const displayDate=(a,ui)=>a.original_published_at?fmtDate(a.original_published_at,ui):a.original_date||fmtDate(a.published_at,ui);
const tags=a=>String(a.tags||'').split(',').map(t=>t.trim()).filter(Boolean);
const number=(n,lang)=>n.toLocaleString(lang);
const imagePath=(a,path,ext='webp')=>path&&assetPattern.test(path)&&path.endsWith('.'+ext)&&path.startsWith('/article-media/'+a.id+'/');
const cover=(a,detail=false)=>{
 if(!imagePath(a,a.cover))return '<div class="journal-cover journal-cover-art" aria-hidden="true"><span class="cover-art-orbit"></span><span class="cover-art-label">'+esc(a.category||'KIAN JOURNAL')+'</span></div>';
 if(detail&&imagePath(a,a.cover_video,'mp4'))return '<video class="journal-cover" src="'+esc(a.cover_video)+'" poster="'+esc(a.cover)+'" controls playsinline preload="none" aria-label="'+esc(a.cover_video_label||'Video')+'"></video>';
 const img='<img class="journal-cover" src="'+esc(a.cover)+'" alt="'+esc(a.cover_alt||a.title)+'" loading="'+(detail?'eager':'lazy')+'" width="1440" height="810">';
 return imagePath(a,a.cover_mobile)?'<picture class="journal-picture"><source media="(max-width: 600px)" srcset="'+esc(a.cover_mobile)+'">'+img+'</picture>':img;
};
const query=(params,changes={})=>{const out=new URLSearchParams(params);for(const [k,v] of Object.entries(changes)){if(v===null||v==='')out.delete(k);else out.set(k,String(v))}const s=out.toString();return '/journal/'+(s?'?'+s:'')};
const option=(v,label,selected)=>'<option value="'+esc(v)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
function shell(title,body,lang='en',{description='',contentLanguage=lang,canonical='',alternates=[],noindex=false,analytics=false,article=null,chrome={}}={}){
 const ui=uiLang(lang),t=dictionaries[ui];
 const languageHref=chrome.languageHref||((locale)=>query({ui:locale}));
 const header='<div class="journal-shared-chrome" lang="'+ui+'" dir="'+direction(ui)+'">'+renderSiteHeader({locale:ui,origin:siteFor(ui),page:'articles',includeHreflang:false,languageHref})+'</div>';
 const footer='<div class="journal-shared-chrome" lang="'+ui+'" dir="'+direction(ui)+'">'+renderSiteFooter({locale:ui,origin:siteFor(ui),includeHreflang:false,languageHref,socials:chrome.socials,rssHref:BLOG+'/rss.xml'})+'</div>';
 return '<!doctype html><html lang="'+esc(contentLanguage)+'" dir="'+direction(contentLanguage)+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-96x96.png" type="image/png" sizes="96x96"><link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180"><meta name="referrer" content="same-origin">'+(description?'<meta name="description" content="'+esc(description)+'">':'')+(noindex?'<meta name="robots" content="noindex,follow">':'')+(canonical?'<link rel="canonical" href="'+esc(canonical)+'">':'')+alternates.map(a=>'<link rel="alternate" hreflang="'+esc(a.language)+'" href="'+BLOG+articlePath(a)+'">').join('')+(noindex?'':socialMetadata({title,description,canonical,language:contentLanguage,article}))+feedLinks(article?.language)+'<title>'+esc(title)+' · Kian Khayat</title><link rel="stylesheet" href="/blog.css"><link rel="stylesheet" href="/portfolio-chrome.css"><link rel="stylesheet" href="/blog-chrome.css"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@300;400;500;600;700;800&amp;family=Inter:wght@300;400;500;600&amp;family=JetBrains+Mono:wght@400;500&amp;family=Vazirmatn:wght@300;400;500;600;700&amp;display=swap"><script src="/blog-ui.js" defer></script>'+(analytics?'<script src="/ga4-public.js" defer></script>':'')+'</head><body id="site-top" data-page="articles"'+(analytics?' data-ga4-public':'')+'><a class="skip" href="#main">'+t.skip+'</a>'+header+'<nav class="journal-utilities" lang="'+ui+'" dir="'+direction(ui)+'" aria-label="'+esc(t.brand)+'"><a href="'+query({ui})+'">'+t.results+'</a><a href="/saved/?ui='+ui+'">'+t.savedArticles+'</a></nav>'+body+readerNav(ui,body)+'<p class="journal-privacy-note" lang="'+ui+'" dir="'+direction(ui)+'">'+t.privacy+'</p>'+footer+'</body></html>';
}
function card(a,ui,saved=false){
 const t=dictionaries[ui],date=displayDate(a,ui),canonical=BLOG+articlePath(a);
 const bookmark='<button class="card-bookmark" type="button" '+(saved?'data-remove-saved':'data-card-bookmark data-bookmark-url="'+esc(canonical)+'" data-bookmark-label="'+esc(t.bookmark)+'" data-bookmarked-label="'+esc(t.bookmarked)+'" aria-pressed="false" hidden')+' aria-label="'+esc(saved?t.bookmarked:t.bookmark)+'" title="'+esc(saved?t.bookmarked:t.bookmark)+'">'+readerIcon('bookmark')+'</button>';
 return '<article class="journal-card" lang="'+esc(a.language)+'" dir="'+direction(a.language)+'">'+cover(a)+'<div class="card-copy"><div class="journal-meta"><span>'+esc(a.category||langName(a.language,ui))+'</span>'+(date?'<span>'+esc(date)+'</span>':'')+'<span>'+esc(langName(a.language,ui))+'</span>'+(a.featured?'<span class="journal-featured">'+t.featured+'</span>':'')+'</div><h2><a href="'+articlePath(a)+'">'+esc(a.title)+'</a></h2><p>'+esc(a.summary)+'</p><a class="read-link" href="'+articlePath(a)+'" aria-label="'+esc(t.read+': '+a.title)+'">'+t.read+' <span aria-hidden="true">↗</span></a><div class="card-author"><img src="/favicon.svg" alt="" width="22" height="22"><span>'+esc(t.name)+' · '+number(readingMinutes(a),ui)+' '+t.minutes+'</span></div></div>'+bookmark+'</article>';
}
export function blogHome(rows,params=new URLSearchParams(),chrome={}){
 const ui=uiLang(params.get('ui')),t=dictionaries[ui],q=(params.get('q')||'').slice(0,120).trim(),lang=canonicalLang((params.get('lang')||'').slice(0,35)),category=(params.get('category')||'').slice(0,100),tag=(params.get('tag')||'').slice(0,80);
 const languages=[...new Set(rows.map(a=>a.language))].sort(),categories=[...new Set(rows.map(a=>a.category).filter(Boolean))].sort(),allTags=[...new Set(rows.flatMap(tags))].sort();
 const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک');
 const needle=normalize(q);
 const filtered=rows.filter(a=>(!lang||a.language===lang)&&(!category||a.category===category)&&(!tag||tags(a).includes(tag))&&(!needle||[a.title,a.summary,a.category,a.tags].some(s=>normalize(s).includes(needle))));
 filtered.sort((a,b)=>Number(!!b.featured)-Number(!!a.featured));
 const perPage=9,maxPage=Math.max(1,Math.ceil(filtered.length/perPage)),rawPage=Number(params.get('page')||1),page=Number.isSafeInteger(rawPage)&&rawPage>=1?Math.min(rawPage,maxPage):1;
 const state={ui,q,lang,category,tag};
 const filters='<form class="journal-filters" method="get" action="/journal/"><input type="hidden" name="ui" value="'+ui+'"><label class="search-field">'+t.search+'<input id="journal-search" type="search" name="q" maxlength="120" value="'+esc(q)+'" dir="auto"></label><label>'+t.language+'<select name="lang">'+option('',t.all,!lang)+languages.map(l=>option(l,langName(l,ui),l===lang)).join('')+'</select></label><label>'+t.category+'<select name="category">'+option('',t.all,!category)+categories.map(c=>option(c,c,c===category)).join('')+'</select></label><label>'+t.tag+'<select name="tag">'+option('',t.all,!tag)+allTags.map(c=>option(c,c,c===tag)).join('')+'</select></label><button>'+t.apply+'</button><a class="read-link" href="'+query({ui})+'">'+t.clear+'</a></form>';
 const languageNav='<nav id="journal-preferences" class="ui-languages" aria-label="'+t.language+'">'+['en','de','fa'].map(l=>'<a href="'+esc(query(state,{ui:l}))+'" lang="'+l+'"'+(ui===l?' aria-current="page"':'')+'>'+({en:'English',de:'Deutsch',fa:'فارسی'}[l])+'</a>').join('')+'</nav>';
 const pagination=maxPage>1?'<nav class="journal-pagination" aria-label="'+t.results+'">'+(page>1?'<a href="'+esc(query(state,{page:page-1}))+'">'+t.previous+'</a>':'<span></span>')+'<span>'+number(page,ui)+' / '+number(maxPage,ui)+'</span>'+(page<maxPage?'<a href="'+esc(query(state,{page:page+1}))+'">'+t.next+'</a>':'<span></span>')+'</nav>':'';
 const l=readerLabels[ui];
 const categoryTabs='<nav class="journal-category-tabs" aria-label="'+esc(t.category)+'">'+['',...categories].map(c=>'<a href="'+esc(query(state,{category:c}))+'"'+(category===c?' aria-current="page"':'')+'>'+esc(c||l.all)+'</a>').join('')+'</nav>';
 const resume='<section class="continue-reading" data-continue-reading hidden><div class="continue-copy"><p>'+esc(l.continue)+'</p><a data-resume-link></a><div class="continue-meter"><progress max="100" value="0" data-resume-progress aria-label="'+esc(t.readingProgress)+'"></progress><span data-resume-percent></span></div></div><button type="button" data-resume-dismiss aria-label="'+esc(l.dismiss)+'" title="'+esc(l.dismiss)+'">×</button></section>';
 const main='<main id="main" class="journal-home"><section class="journal-intro"><p class="journal-kicker">'+t.eyebrow+'</p><h1>'+t.title+'</h1><p>'+t.intro+'</p>' +languageNav+'</section>'+resume+categoryTabs+filters+'<section class="journal-results"><h2 class="results-heading">'+t.results+' · '+number(filtered.length,ui)+'</h2><div class="journal-grid">'+(filtered.slice((page-1)*perPage,page*perPage).map(a=>card(a,ui)).join('')||'<p class="journal-empty">'+t.empty+'</p>')+'</div>'+pagination+'</section></main>';
 return shell(t.brand,main,ui,{description:t.intro,canonical:portfolioArticles(ui),noindex:true,analytics:true,chrome:{...chrome,languageHref:locale=>query(state,{ui:locale})}});
}
export function outline(a){
 let i=0;const headings=[];
 const html=articleHTML(a).replace(/<(h[2-6])>([\s\S]*?)<\/\1>/g,(_full,tag,inside)=>{
  const label=sanitizeHtml(inside,{allowedTags:[],allowedAttributes:{}}),id='section-'+(++i);
  if(label.trim())headings.push({id,label,level:Number(tag.slice(1))});
  return '<'+tag+' id="'+id+'">'+inside+'</'+tag+'>';
 });
 return {html,headings};
}
export function blogDetail(a,rows,chrome={}){
 const ui=uiLang(chrome.ui||a.language),t=dictionaries[ui],dir=direction(a.language),{html,headings}=outline(a);
 // A leading body image can also be the selected cover. Keep later references intact.
 const prose=imagePath(a,a.cover)?html.replace(/^\s*(?:<p>\s*)?<img\b[^>]*>(?:\s*<\/p>)?/,match=>{
  if(!match.includes('src="'+a.cover+'"'))return match;
  return match.includes('<p>')&&!match.includes('</p>')?'<p>':'';
 }):html;
 const translations=a.translation_group?rows.filter(r=>r.translation_group===a.translation_group):[];
 const related=rows.filter(r=>r.id!==a.id&&r.language===a.language&&(!a.translation_group||r.translation_group!==a.translation_group)).map(r=>({row:r,score:(a.category&&r.category===a.category?3:0)+tags(r).filter(tag=>tags(a).includes(tag)).length})).sort((x,y)=>y.score-x.score).slice(0,3).map(x=>x.row);
 const date=displayDate(a,ui),canonical=BLOG+articlePath(a);
 const translationNav=translations.length>1?'<nav class="translation-nav" aria-label="'+t.translations+'"><span>'+t.translations+'</span>'+translations.map(r=>'<a href="'+articlePath(r)+'" hreflang="'+esc(r.language)+'" lang="'+esc(r.language)+'"'+(r.id===a.id?' aria-current="page"':'')+'>'+esc(langName(r.language,r.language))+'</a>').join('')+'</nav>':'';
 const toc=headings.length?'<nav class="journal-toc" aria-label="'+t.toc+'"><h2>'+t.toc+'</h2><ol>'+headings.map(h=>'<li class="level-'+h.level+'"><a href="#'+h.id+'">'+h.label+'</a></li>').join('')+'</ol></nav>':'';
 const main='<main id="main" class="journal-detail"><progress class="reader-progress" data-reader-progress max="100" value="0" aria-label="'+esc(t.readingProgress)+'" hidden></progress><a class="back-link" lang="'+ui+'" href="'+portfolioArticles(ui)+'">'+t.home+' '+(ui==='fa'?'→':'←')+'</a><article lang="'+esc(a.language)+'" dir="'+dir+'"><header class="detail-title">'+cover(a,true)+'<div class="journal-meta">'+(a.category?'<a href="'+esc(query({ui,category:a.category}))+'">'+esc(a.category)+'</a>':'')+'<span>'+esc(langName(a.language,ui))+'</span></div><h1>'+esc(a.title)+'</h1><p class="journal-deck">'+esc(a.summary)+'</p><div class="author-line"><img class="author-mark" src="/favicon.svg" alt="" width="46" height="46"><div><a href="'+siteFor(ui)+'">'+t.name+'</a><div class="journal-meta">'+(date?'<span>'+esc(date)+'</span>':'')+'<span>'+number(readingMinutes(a),ui)+' '+t.minutes+'</span></div></div></div>'+translationNav+'<button class="reader-bookmark" type="button" data-reader-bookmark data-bookmark-label="'+esc(t.bookmark)+'" data-bookmarked-label="'+esc(t.bookmarked)+'" aria-pressed="false" hidden>'+t.bookmark+'</button></header><div class="reading-layout">'+toc+'<div class="journal-prose">'+prose+'</div></div><div class="article-tags">'+tags(a).map(tag=>'<a href="'+esc(query({ui,tag}))+'">'+esc(tag)+'</a>').join('')+'</div><section class="share-panel" lang="'+ui+'" dir="'+direction(ui)+'"><button type="button" data-copy-link data-success="'+esc(t.copied)+'" data-error="'+esc(t.copyError)+'" hidden>'+t.share+'</button><label>'+t.share+'<input readonly dir="ltr" data-share-url value="'+esc(canonical)+'"></label><p role="status" data-share-status></p></section><footer class="author-footer"><img class="author-mark" src="/favicon.svg" alt="" width="46" height="46"><div><p>'+t.author+'</p><a href="'+siteFor(ui)+'">'+t.name+'</a></div></footer></article>'+(related.length?'<section class="related"><h2>'+t.related+'</h2><div class="journal-grid">'+related.map(r=>card(r,ui)).join('')+'</div></section>':'')+'</main>';
 return shell(a.seo_title||a.title,main,ui,{description:a.seo_description||a.summary,contentLanguage:a.language,canonical,alternates:translations.length?translations:[a],analytics:true,article:a,chrome:{...chrome,languageHref:locale=>articlePath(translations.find(r=>r.language===locale)||a)+'?ui='+locale}});
}
export function blogNotFound(){const t=dictionaries.en;return shell(t.notFound,'<main id="main" class="journal-home"><section class="journal-intro"><h1>'+t.notFound+'</h1><p>'+t.missing+'</p><a class="read-link" href="'+portfolioArticles('en')+'">'+t.home+' ←</a></section></main>','en',{noindex:true})}

export function blogSaved(rows,params=new URLSearchParams(),chrome={}){
 const ui=uiLang(params.get('ui')),t=dictionaries[ui];
 const body='<main id="main" class="journal-home journal-saved"><section class="journal-intro"><h1>'+readerLabels[ui].saved+'</h1><p data-saved-empty>'+t.savedEmpty+'</p></section><p role="status" data-saved-count></p><div class="journal-grid" data-saved-library>'+rows.map(a=>'<template data-library-url="'+esc(BLOG+articlePath(a))+'">'+card(a,ui,true)+'</template>').join('')+'</div><a class="back-link" href="'+query({ui})+'">'+t.home+'</a></main>';
 return shell(t.savedArticles,body,ui,{description:t.savedEmpty,canonical:BLOG+'/saved/',noindex:true,chrome:{...chrome,languageHref:locale=>'/saved/?ui='+locale}});
}
