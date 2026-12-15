import {journalURL,type PublicPost} from './studio-public';
export const journalCover=(path?:string)=>typeof path==='string'&&/^\/article-media\/[1-9][0-9]{0,11}\/[a-f0-9]{64}\.webp$/.test(path)?journalURL+path:undefined;
export function journalPostURL(post:Pick<PublicPost,'language'|'slug'>){
 return journalURL+'/'+encodeURIComponent(post.language)+'/'+encodeURIComponent(post.slug)+'/';
}
export function journalLanguage(language:string,locale:string){
 try{return new Intl.DisplayNames([locale],{type:'language'}).of(language)||language}catch{return language}
}
export function journalDirection(language:string){
 try{return ['Arab','Hebr','Thaa','Nkoo','Adlm','Syrc','Rohg','Mand'].includes(new Intl.Locale(language).maximize().script||'')?'rtl':'ltr'}catch{return 'ltr'}
}
export function journalDate(post:PublicPost,locale:string){
 if(post.original_date&&!post.original_published_at)return post.original_date;
 const value=post.original_published_at||post.published_at;
 if(!value)return '';
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'}).format(date);
}
