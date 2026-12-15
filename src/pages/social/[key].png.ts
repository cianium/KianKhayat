import type {APIRoute} from 'astro';
import {getCollection} from 'astro:content';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import sharp from 'sharp';
import {siteLanguage,siteOrigin} from '../../data/sites';
import {socialSections} from '../../data/social-card';
export const prerender=true;
type Card={key:string;section:string;title:string;cover?:string};
const sectionLabels={
 en:{home:'PERSONAL PORTFOLIO',work:'SELECTED PROJECTS',certificates:'CREDENTIALS',articles:'JOURNAL',contact:'CONNECT',privacy:'PRIVACY','404':'PORTFOLIO'},
 de:{home:'PERSÖNLICHES PORTFOLIO',work:'AUSGEWÄHLTE PROJEKTE',certificates:'ZERTIFIKATE',articles:'JOURNAL',contact:'KONTAKT',privacy:'DATENSCHUTZ','404':'PORTFOLIO'},
 fa:{home:'PORTFOLIO',work:'PROJECTS',certificates:'CREDENTIALS',articles:'JOURNAL',contact:'CONNECT',privacy:'PRIVACY','404':'PORTFOLIO'}
};
export async function getStaticPaths(){
 const cards:Card[]=socialSections.map(key=>({key,section:sectionLabels[siteLanguage][key],title:'Kian Khayat'}));
 for(const {data:p} of await getCollection('projects'))cards.push({key:'work-'+p.slug,section:sectionLabels[siteLanguage].work,title:(siteLanguage==='en'?p.title:p.translations[siteLanguage]?.title)||p.title,cover:p.thumbnail});
 // Certificate documents are intentionally not embedded in third-party previews.
 for(const {data:c} of await getCollection('certificates'))cards.push({key:'certificates-'+c.slug,section:sectionLabels[siteLanguage].certificates,title:(siteLanguage==='en'?c.name:c.translations[siteLanguage]?.name)||c.name});
 for(const {data:a} of await getCollection('articles',({data})=>!data.draft))cards.push({key:'articles-'+a.slug,section:sectionLabels[siteLanguage].articles,title:a.title,cover:a.cover});
 return cards.map(card=>({params:{key:card.key},props:{card}}));
}
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]||c));
function lines(value:string,max:number){
 const words=value.replace(/\s+/g,' ').trim().split(' '),rows:string[]=[];
 let row='';
 for(const word of words){
  if(row&&(row+' '+word).length>max){rows.push(row);row=''}
  row+=(row?' ':'')+word;
 }
 if(row)rows.push(row);
 const clipped=rows.slice(0,3).map(s=>Array.from(s).slice(0,max+4).join(''));
 if(rows.length>3||rows.slice(0,3).some((s,i)=>s!==clipped[i]))clipped[clipped.length-1]=clipped.at(-1)+'…';
 return clipped;
}
export const GET:APIRoute=async({props})=>{
 const card=props.card as Card;
 const root=resolve('public');
 const mark=await sharp(await readFile(resolve(root,'favicon.svg'))).resize(108,108).png().toBuffer();
 let cover:Buffer|undefined;
 if(card.cover&&card.cover.startsWith('/')&&!card.cover.startsWith('//')){
  const file=resolve(root,'.'+card.cover);
  if(file.startsWith(root+sep))cover=await sharp(file,{limitInputPixels:40000000}).rotate().resize(474,368,{fit:'contain',background:'#111c31'}).png().toBuffer();
 }
 const heading=lines(card.title,cover?24:32);
 const isRtl=/[\u0600-\u06ff]/.test(card.title);
 const textX=isRtl?(cover?584:1100):78;
 const title=heading.map((line,i)=>'<text x="'+textX+'" y="'+(270+i*63)+'" font-size="'+(cover?48:54)+'" font-weight="700" text-anchor="'+(isRtl?'end':'start')+'" direction="'+(isRtl?'rtl':'ltr')+'">'+esc(line)+'</text>').join('');
 const panel=cover?'<rect x="628" y="126" width="510" height="404" rx="26" fill="#111c31" stroke="#bca268" stroke-width="2"/>':'<g opacity=".8"><circle cx="1020" cy="320" r="205" fill="none" stroke="#bca268" stroke-width="1"/><circle cx="1020" cy="320" r="170" fill="none" stroke="#a7c957" stroke-width="2"/><path d="M898 320h244M1020 198v244" stroke="#bca268" opacity=".3"/></g>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="bg"><stop stop-color="#0a1128"/><stop offset="1" stop-color="#232c25"/></linearGradient><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity=".04"/></pattern></defs><rect width="1200" height="630" fill="url(#bg)"/><rect width="1200" height="630" fill="url(#grid)"/><rect x="26" y="26" width="1148" height="578" rx="28" fill="none" stroke="#bca268" stroke-width="2"/>'+panel+'<g font-family="DejaVu Sans, sans-serif" fill="#f8f4ec"><text x="202" y="115" font-size="28" font-weight="700">KIAN KHAYAT</text><text x="202" y="147" font-size="18" fill="#d9c18a">INDEPENDENT DEVELOPER</text><text x="78" y="210" font-size="19" font-weight="700" letter-spacing="2" fill="#a7c957">'+esc(card.section)+'</text>'+title+'<path d="M78 518H'+(cover?'574':'790')+'" stroke="#bca268" stroke-opacity=".7"/><text x="78" y="562" font-size="25" fill="#d9c18a">'+esc(new URL(siteOrigin).hostname)+'</text></g></svg>';
 const layers:sharp.OverlayOptions[]=[{input:mark,left:78,top:60}];
 if(cover)layers.push({input:cover,left:646,top:144});
 const png=await sharp(Buffer.from(svg)).composite(layers).png({compressionLevel:9}).toBuffer();
 return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png'}});
};
