import raw from './studio-public.json';
import type {Language} from './sites';
type PublicProfile={names:Record<Language,string>;bio:Record<Language,string>;focus:Record<Language,string>;location:Record<Language,string>;socials:Record<string,string>};
export type PublicPost={language:string;slug:string;title:string;summary:string;category?:string;published_at?:string;original_date?:string;original_published_at?:string;tags?:string;featured?:boolean;cover?:string;cover_alt?:string;cover_mobile?:string};
export const studioPublic=raw as {active:boolean;profile:PublicProfile|null;articles:PublicPost[];legacyRedirects?:Record<string,{language:string;slug:string}>};
export const journalURL='https://blog.kiankhayat.me';

export function legacyJournalURL(slug:string){
 const target=studioPublic.active&&studioPublic.legacyRedirects?.[slug];
 return target?journalURL+'/'+encodeURIComponent(target.language)+'/'+encodeURIComponent(target.slug)+'/':undefined;
}
