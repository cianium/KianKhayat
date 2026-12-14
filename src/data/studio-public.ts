import raw from './studio-public.json';
import type {Language} from './sites';
type PublicProfile={names:Record<Language,string>;bio:Record<Language,string>;focus:Record<Language,string>;location:Record<Language,string>;socials:Record<string,string>};
type PublicPost={language:string;slug:string;title:string;summary:string;category:string;published_at:string;original_date?:string;original_published_at?:string};
export const studioPublic=raw as {active:boolean;profile:PublicProfile|null;articles:PublicPost[]};
export const journalURL='https://blog.kiankhayat.me';
