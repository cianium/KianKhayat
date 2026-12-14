import sharp from 'sharp';
import {mediaType} from './catalog.mjs';
export const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const projectStatuses=['Live','In Progress','Building','Planned'];
const localizedStatus={fa:{Live:'زنده','In Progress':'در حال توسعه',Building:'در حال ساخت',Planned:'برنامه‌ریزی شده'},de:{Live:'Live','In Progress':'In Arbeit',Building:'In Entwicklung',Planned:'Geplant'}};
export function projectInput(form,old={}){
 const field=(key,max,required=false)=>{const v=(form.get(key)||'').trim();if(v.length>max||(required&&!v))throw Error('Invalid '+key);return v};
 const link=key=>{const value=field(key,1000);if(!value)return undefined;const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid URL');return value};
 const slug=old.slug||field('slug',100,true);
 if(!slugPattern.test(slug)||slug.length>150)throw Error('Invalid slug');
 const orderRaw=field('order',6,true);
 if(!/^[0-9]{1,6}$/.test(orderRaw))throw Error('Invalid order');
 const status=field('status',20,true);if(!projectStatuses.includes(status))throw Error('Invalid project status');
 const title=field('title',180,true),summary=field('summary',12000,true),documentation=field('documentation',40000);
 const tags=field('tags',2000).split(',').map(s=>s.trim()).filter(Boolean);
 if(tags.length>40||tags.some(s=>s.length>80))throw Error('Invalid tags');
 const githubUrl=link('githubUrl'),liveUrl=link('liveUrl'),featured=form.get('featured')==='1';
 const emoji=field('emoji',24,true),colorA=field('colorA',7,true),colorB=field('colorB',7,true);
 if(![colorA,colorB].every(s=>/^#[0-9a-f]{6}$/i.test(s)))throw Error('Invalid color');
 const linksFor=(previous,lang)=>{
  const prior=Array.isArray(previous)?previous:[],oldGithub=old.githubUrl,oldLive=old.liveUrl;
  const retained=prior.filter(l=>l.url!==oldGithub&&l.url!==oldLive&&l.url!==githubUrl&&l.url!==liveUrl);
  const labels={en:['Source Code','Live Demo'],fa:['کد منبع','دموی زنده'],de:['Quellcode','Live-Demo']}[lang];
  return [...retained,...(githubUrl?[{label:labels[0],url:githubUrl}]:[]),...(liveUrl?[{label:labels[1],url:liveUrl,primary:true}]:[])];
 };
 const translations={...old.translations};
 for(const lang of ['fa','de']){
  const prev=translations[lang]||{},t=field('title_'+lang,180),s=field('summary_'+lang,12000),doc=field('documentation_'+lang,40000);
  if(!t&&!s&&!doc&&!prev.title){delete translations[lang];continue}
  translations[lang]={...prev,title:t||title,summary:s||summary,documentation:doc||undefined,tags,status:localizedStatus[lang][status],links:linksFor(prev.links,lang),emoji,colorA,colorB};
 }
 return {...old,slug,order:Number(orderRaw),featured,title,summary,documentation:documentation||undefined,tags,status,emoji,colorA,colorB,githubUrl,liveUrl,links:linksFor(old.links,'en'),translations};
}
export function orderedProjects(catalog){return catalog.list().filter(r=>r.kind==='project').map(r=>catalog.get('project',r.key)).sort((a,b)=>a.data.order-b.data.order||a.key.localeCompare(b.key))}
export async function prepareCover(bytes){
 if(bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(mediaType(bytes)))throw Error('Invalid cover');
 const image=sharp(bytes,{limitInputPixels:40_000_000,failOn:'error'});
 const meta=await image.metadata();
 if(!meta.width||!meta.height||meta.width*meta.height>40_000_000||(meta.pages||1)>1||!['jpeg','png','webp'].includes(meta.format))throw Error('Invalid cover');
 return image.rotate().resize(1440,810,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
}
