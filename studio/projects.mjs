import sharp from 'sharp';
import {mediaType} from './catalog.mjs';
export const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const projectStatuses=['Live','In Progress','Building','Planned'];
const localizedStatus={fa:{Live:'زنده','In Progress':'در حال توسعه',Building:'در حال ساخت',Planned:'برنامه‌ریزی شده'},de:{Live:'Live','In Progress':'In Arbeit',Building:'In Entwicklung',Planned:'Geplant'}};
export function projectInput(form,old={}){
 const field=(key,max,required=false)=>{const v=(form.get(key)||'').trim();if(v.length>max||(required&&!v))throw Error('Invalid '+key);return v};
 const link=key=>{const value=field(key,1000);if(!value)return undefined;const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid URL');return value};
 const slug=old.slug||field('slug',100,true);
 if(!slugPattern.test(slug)||slug.length>150)throw Error('Invalid slug');
 const orderRaw=field('order',6,true);
 if(!/^[0-9]{1,6}$/.test(orderRaw))throw Error('Invalid order');
 const status=field('status',20,true);if(!projectStatuses.includes(status))throw Error('Invalid project status');
 const title=field('title',180,true),summary=field('summary',12000,true),documentation=field('documentation',40000);
 const list=(key,max=40)=>{const values=field(key,2000).split(',').map(s=>s.trim()).filter(Boolean);if(values.length>max||values.some(s=>s.length>80))throw Error('Invalid '+key);return values};
 const tags=list('tags');
 const frameworks=form.has('frameworks')?list('frameworks',20):old.frameworks;
 const presentation=(previous,suffix='')=>Object.fromEntries(Object.entries({shortSummary:360,coverAlt:300,sourceLabel:60,demoLabel:60,seoTitle:180,seoDescription:320}).map(([key,max])=>[key,form.has(key+suffix)?field(key+suffix,max)||undefined:previous[key]]));
 const githubUrl=link('githubUrl'),liveUrl=link('liveUrl'),featured=form.get('featured')==='1';
 if(githubUrl&&!/^\/[^/]+\/[^/]+\/?$/.test(new URL(githubUrl).pathname))throw Error('Use a repository URL');
 if(status==='Live'&&!liveUrl)throw Error('Live projects require a demo URL');
 const emoji=field('emoji',24,true),colorA=field('colorA',7,true),colorB=field('colorB',7,true);
 if(![colorA,colorB].every(s=>/^#[0-9a-f]{6}$/i.test(s)))throw Error('Invalid color');
 const sameURL=(a,b)=>{if(!a||!b)return false;try{return new URL(a).href===new URL(b).href}catch{return a===b}};
 const linksFor=(previous,lang)=>{
  const prior=Array.isArray(previous)?previous:[],oldGithub=old.githubUrl,oldLive=old.liveUrl;
  const labels={en:['Source Code','Live Demo'],fa:['کد منبع','دموی زنده'],de:['Quellcode','Live-Demo']}[lang];
  const choices=[[oldGithub,githubUrl,labels[0],false],[oldLive,liveUrl,labels[1],true]];
  const seen=new Set(),out=[];
  for(const l of prior){
   const index=choices.findIndex(([before,after])=>sameURL(l.url,before)||sameURL(l.url,after));
   if(index<0){out.push(l);continue}
   const [before,after]=choices[index];seen.add(index);
   if(after&&!out.some(x=>sameURL(x.url,after)))out.push({...l,url:sameURL(before,after)?l.url:after});
  }
  choices.forEach(([before,after,label,primary],i)=>{
   // Preserve the absence of an unchanged optional action in imported content.
   if(after&&!seen.has(i)&&!sameURL(before,after)&&!out.some(x=>sameURL(x.url,after)))out.push({label,url:after,...(primary?{primary:true}:{})});
  });
  if(out.length&&!out.some(l=>l.primary===true))out[0]={...out[0],primary:true};
  if(out.filter(l=>l.primary===true).length>1){const preferred=out.findIndex(l=>sameURL(l.url,liveUrl));const index=preferred<0?out.findIndex(l=>l.primary===true):preferred;return out.map((l,i)=>({...l,primary:i===index}));}
  return out;
 };
 const translations={...old.translations};
 for(const lang of ['fa','de']){
  const prev=translations[lang]||{};
  const localeField=(key,max)=>form.has(key+'_'+lang)?field(key+'_'+lang,max):prev[key]||'';
  const t=localeField('title',180),s=localeField('summary',12000),doc=localeField('documentation',40000);
  const localStatus=field('status_'+lang,180);
  const explicitStatus=localStatus&&(status===old.status||localStatus!==prev.status);
  if(!t&&!s&&!doc&&!prev.title&&!Object.values(presentation(prev,'_'+lang)).some(Boolean)&&!field('tags_'+lang,2000)&&!field('status_'+lang,180)){delete translations[lang];continue}
  translations[lang]={...prev,...presentation(prev,'_'+lang),title:t||title,summary:s||summary,documentation:doc||undefined,
   tags:form.has('tags_'+lang)&&field('tags_'+lang,2000)?list('tags_'+lang):JSON.stringify(tags)===JSON.stringify(old.tags)?prev.tags??tags:tags,
   status:explicitStatus?localStatus:status===old.status?prev.status??localizedStatus[lang][status]:localizedStatus[lang][status],
   links:linksFor(prev.links,lang),emoji:emoji===old.emoji?prev.emoji??emoji:emoji,
   colorA:colorA===old.colorA?prev.colorA??colorA:colorA,colorB:colorB===old.colorB?prev.colorB??colorB:colorB};
 }
 return {...old,...presentation(old),slug,order:Number(orderRaw),featured,title,summary,documentation:documentation||undefined,tags,frameworks,status,emoji,colorA,colorB,githubUrl,liveUrl,links:linksFor(old.links,'en'),translations};
}
export function orderedProjects(catalog){return catalog.list().filter(r=>r.kind==='project').map(r=>catalog.get('project',r.key)).sort((a,b)=>a.data.order-b.data.order||a.key.localeCompare(b.key))}
export async function prepareCover(bytes){
 if(bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(mediaType(bytes)))throw Error('Invalid cover');
 const image=sharp(bytes,{limitInputPixels:40_000_000,failOn:'error'});
 const meta=await image.metadata();
 if(!meta.width||!meta.height||meta.width*meta.height>40_000_000||(meta.pages||1)>1||!['jpeg','png','webp'].includes(meta.format))throw Error('Invalid cover');
 return image.rotate().resize(1440,810,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
}
