import sharp from 'sharp';
import {mediaType} from './catalog.mjs';
import {slugPattern} from './projects.mjs';
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function certificateInput(form,old={}){
 const field=(key,max,required=false)=>{const v=(form.get(key)||'').trim();if(v.length>max||(required&&!v))throw Error('Invalid '+key);return v};
 const slug=old.slug||field('slug',100,true);
 if(!slugPattern.test(slug)||slug.length>150)throw Error('Invalid slug');
 const order=field('order',6,true),date=field('date',20,true);
 if(!/^[0-9]{1,6}$/.test(order)||!new RegExp('^('+months.join('|')+') [0-9]{4}$').test(date)||Number(date.slice(-4))<1900)throw Error('Invalid date or order');
 const name=field('name',180,true),issuer=field('issuer',180,true),description=field('description',6000,true),category=field('category',80,true),emoji=field('emoji',24,true);
 const credentialUrl=field('credentialUrl',1000);
 if(credentialUrl){const url=new URL(credentialUrl);if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid verification URL')}
 const translations={...old.translations};
 for(const lang of ['fa','de']){
  const prev=translations[lang]||{},n=field('name_'+lang,180),i=field('issuer_'+lang,180),d=field('description_'+lang,6000),localizedDate=field('date_'+lang,80);
  if(!n&&!i&&!d&&!localizedDate&&!prev.name){delete translations[lang];continue}
  translations[lang]={...prev,name:n||name,issuer:i||issuer,description:d||description,date:localizedDate||(date===old.date?prev.date:undefined)||date,category,emoji};
 }
 return {...old,slug,order:Number(order),date,name,issuer,description,category,emoji,credentialUrl:credentialUrl||undefined,featured:form.get('featured')==='1',translations};
}
export function orderedCertificates(catalog){return catalog.list().filter(r=>r.kind==='certificate').map(r=>catalog.get('certificate',r.key)).sort((a,b)=>a.data.order-b.data.order||a.key.localeCompare(b.key))}
export async function prepareCertificateImage(bytes){
 if(bytes.length>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(mediaType(bytes)))throw Error('Invalid image');
 const image=sharp(bytes,{limitInputPixels:40_000_000,failOn:'error'});
 const meta=await image.metadata();
 if(!meta.width||!meta.height||meta.width*meta.height>40_000_000||(meta.pages||1)>1||!['jpeg','png','webp'].includes(meta.format))throw Error('Invalid image');
 return image.rotate().resize(2000,2000,{fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer();
}
