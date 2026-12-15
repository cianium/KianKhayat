import {assetPattern} from './article-format.mjs';

// A deliberately narrow public projection. Never serialize the article row or draft workspaces.
export const portfolioOrigins=Object.freeze({
 en:'https://kiankhayat.me',de:'https://de.kiankhayat.me',fa:'https://fa.kiankhayat.me'
});
export function portfolioArticles(language='en'){
 const locale=String(language).toLowerCase().split('-')[0];
 return (Object.hasOwn(portfolioOrigins,locale)?portfolioOrigins[locale]:portfolioOrigins.en)+'/articles/';
}
const image=(a,key)=>{
 const value=a[key],match=typeof value==='string'&&value.match(assetPattern);
 return match&&Number(match[1])===Number(a.id)&&match[3]==='webp'?value:undefined;
};
export function publicIndexEntry(a){
 const cover=image(a,'cover');
 return {
  language:a.language,slug:a.slug,title:a.title,summary:a.summary,category:a.category,
  published_at:a.published_at,original_date:a.original_date,original_published_at:a.original_published_at,
  tags:a.tags||'',featured:Boolean(a.featured),
  ...(cover?{cover,cover_alt:a.cover_alt||'',cover_mobile:image(a,'cover_mobile')}:{}),
 };
}
export function archiveRequest(params){
 return ['q','lang','category','tag','page'].some(key=>params.has(key));
}
