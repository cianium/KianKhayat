import {BLOG} from './config.mjs';
import {esc} from './core.mjs';
import {assetPattern} from './article-format.mjs';
const authorId='https://kiankhayat.me/#person';
const websiteId=BLOG+'/#website';
const url=a=>BLOG+'/'+encodeURIComponent(a.language)+'/'+encodeURIComponent(a.slug)+'/';
export const xml=value=>String(value??'').toWellFormed().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const preciseDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(value)&&Number.isFinite(Date.parse(value))?value:undefined;
export function publicationDate(a){
 // Preserve original precision; a month-only archive has no exact original date.
 return preciseDate(a.original_published_at)||(!a.original_date?preciseDate(a.published_at):undefined);
}
export const modifiedDate=a=>preciseDate(a.updated_at)||preciseDate(a.original_updated_at)||publicationDate(a);
export function articleImage(a){
 const path=a?.cover_social||a?.cover;return path&&path.endsWith('.webp')&&assetPattern.test(path)&&path.startsWith('/article-media/'+a.id+'/')?BLOG+path:undefined;
}
const jsonScript=value=>'<script type="application/ld+json">'+JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')+'</script>';
const meta=(property,value,attr='property')=>value?'<meta '+attr+'="'+property+'" content="'+esc(value)+'">':'';
export function socialMetadata({title,description,canonical,language,article}){
 if(!canonical)return '';
 const dedicated=articleImage(article),locale=String(language||'en').split('-')[0],portfolio=locale==='fa'?'https://fa.kiankhayat.me':locale==='de'?'https://de.kiankhayat.me':'https://kiankhayat.me';
 const image=dedicated||portfolio+'/social/articles.png',alt=dedicated?(article.cover_social?article.cover_social_alt:article.cover_alt)||article.title:title;
 const published=article&&publicationDate(article),modified=article&&modifiedDate(article);
 const schema={'@context':'https://schema.org','@graph':[
  {'@type':'WebSite','@id':websiteId,url:BLOG+'/',name:'Kian Journal',publisher:{'@id':authorId}},
  {'@type':'Person','@id':authorId,name:'Kian Khayat',url:'https://kiankhayat.me/'},
  ...(article?[{'@type':'BlogPosting','@id':canonical+'#article',url:canonical,headline:article.title,description,inLanguage:article.language,mainEntityOfPage:{'@type':'WebPage','@id':canonical},author:{'@id':authorId},publisher:{'@id':authorId},isPartOf:{'@id':websiteId},...(published?{datePublished:published}:{}),...(modified?{dateModified:modified}:{}),...(image?{image:[image]}:{}),...(article.category?{articleSection:article.category}:{}),...(article.tags?{keywords:article.tags}:{})}]:[{'@type':'CollectionPage','@id':canonical+'#webpage',url:canonical,name:title,description,inLanguage:language,isPartOf:{'@id':websiteId}}])
 ]};
 return meta('og:site_name','Kian Journal')+meta('og:type',article?'article':'website')+meta('og:title',title)+meta('og:description',description)+meta('og:url',canonical)+meta('og:image',image)+meta('og:image:secure_url',image)+meta('og:image:type',dedicated?'image/webp':'image/png')+(!dedicated?meta('og:image:width','1200')+meta('og:image:height','630'):'')+meta('og:image:alt',alt)+meta('og:locale',({en:'en_US',de:'de_DE',fa:'fa_IR'}[locale]||language))+meta('article:published_time',published)+meta('article:modified_time',modified)+meta('twitter:card',image?'summary_large_image':'summary','name')+meta('twitter:title',title,'name')+meta('twitter:description',description,'name')+meta('twitter:image',image,'name')+meta('twitter:image:alt',alt,'name')+jsonScript(schema);
}
export function sitemap(rows){
 const groups=new Map();
 for(const a of rows){if(a.translation_group){const group=groups.get(a.translation_group)||[];group.push(a);groups.set(a.translation_group,group)}}
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">'+rows.map(a=>{
  const last=modifiedDate(a),group=groups.get(a.translation_group)||[a];
  return '<url><loc>'+xml(url(a))+'</loc>'+(last?'<lastmod>'+xml(last)+'</lastmod>':'')+group.map(r=>'<xhtml:link rel="alternate" hreflang="'+xml(r.language)+'" href="'+xml(url(r))+'"/>').join('')+'</url>';
 }).join('')+'</urlset>';
}
export function feed(rows,language=''){
 const channel=language?BLOG+'/rss/'+encodeURIComponent(language)+'.xml':BLOG+'/rss.xml';
 const items=rows.filter(a=>!language||a.language===language).slice(0,50).map(a=>{
  const date=publicationDate(a),link=url(a),image=articleImage(a);
  return '<item><title>'+xml(a.title)+'</title><link>'+xml(link)+'</link><guid isPermaLink="true">'+xml(link)+'</guid><description>'+xml(a.summary)+'</description><dc:language>'+xml(a.language)+'</dc:language>'+(date?'<pubDate>'+new Date(date).toUTCString()+'</pubDate>':'')+(a.category?'<category>'+xml(a.category)+'</category>':'')+(image?'<media:content url="'+xml(image)+'" medium="image" type="image/webp"><media:description>'+xml(a.cover_social?a.cover_social_alt:a.cover_alt)+'</media:description></media:content>':'')+'</item>';
 }).join('');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Kian Journal'+(language?' · '+xml(language):'')+'</title><link>'+BLOG+'/</link><description>Essays by Kian Khayat</description>'+(language?'<language>'+xml(language)+'</language>':'')+'<atom:link href="'+xml(channel)+'" rel="self" type="application/rss+xml"/>'+items+'</channel></rss>';
}
export function feedLinks(language){
 return '<link rel="alternate" type="application/rss+xml" title="Kian Journal RSS" href="'+BLOG+'/rss.xml">'+(language?'<link rel="alternate" type="application/rss+xml" title="Kian Journal RSS ('+esc(language)+')" href="'+BLOG+'/rss/'+encodeURIComponent(language)+'.xml">':'');
}
export const robots='User-agent: *\nAllow: /\nSitemap: '+BLOG+'/sitemap.xml\n';
