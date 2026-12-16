import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import sharp from 'sharp';
const esc=(v)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]||c));
function lines(value,max){
 const words=value.replace(/\s+/g,' ').trim().split(' '),rows=[];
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
// The homepage preview uses the existing dark hero portrait, never a generated likeness.
const homeCopy={
  "en": {
    "title": "Kian Khayat | Software Developer",
    "description": "Independent software projects, live demos and applied AI solutions.",
    "name": "Kian Khayat",
    "role": "Software Developer · Independent Builder",
    "lines": [
      "Building independent software products",
      "and applied AI solutions."
    ],
    "nav": "Portfolio · Articles · Projects · Contact"
  },
  "de": {
    "title": "Kian Khayat | Softwareentwickler",
    "description": "Unabhängige Softwareprojekte, Live-Demos und praxisnahe KI-Lösungen.",
    "name": "Kian Khayat",
    "role": "Softwareentwickler · Unabhängiger Entwickler",
    "lines": [
      "Unabhängige Softwareprojekte",
      "und praxisnahe KI-Lösungen."
    ],
    "nav": "Portfolio · Artikel · Projekte · Kontakt"
  },
  "fa": {
    "title": "کیان خیاط | توسعه‌دهنده نرم‌افزار",
    "description": "پروژه‌های مستقل نرم‌افزاری، دموهای زنده و راهکارهای کاربردی هوش مصنوعی.",
    "name": "کیان خیاط",
    "role": "توسعه‌دهنده نرم‌افزار · توسعه‌دهنده مستقل",
    "lines": [
      "توسعه پروژه‌های مستقل نرم‌افزاری",
      "و راهکارهای کاربردی هوش مصنوعی."
    ],
    "nav": "نمونه‌کارها · مقالات · پروژه‌ها · تماس"
  }
};
async function renderHomeCard(siteOrigin){
 const hostname=new URL(siteOrigin).hostname,locale=hostname.startsWith('fa.')?'fa':hostname.startsWith('de.')?'de':'en',copy=homeCopy[locale],rtl=locale==='fa';
 const portraitSize=390, portraitX=755,portraitY=116;
 const mask=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="390" height="390"><circle cx="195" cy="195" r="195" fill="white"/></svg>');
 const photo=await sharp(await readFile(resolve('src/assets/originals/123.png'))).rotate().resize(portraitSize,portraitSize,{fit:'cover'}).ensureAlpha().composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
 const bg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="navy"><stop stop-color="#08172c"/><stop offset="1" stop-color="#040a15"/></linearGradient><radialGradient id="glow"><stop stop-color="#184d80" stop-opacity=".48"/><stop offset="1" stop-color="#184d80" stop-opacity="0"/></radialGradient><linearGradient id="gold"><stop stop-color="#f7e7ce"/><stop offset=".55" stop-color="#d4af37"/><stop offset="1" stop-color="#996515"/></linearGradient></defs><rect width="1200" height="630" fill="url(#navy)"/><ellipse cx="70" cy="20" rx="480" ry="260" fill="url(#glow)"/><ellipse cx="1150" cy="600" rx="380" ry="230" fill="url(#glow)"/><circle cx="950" cy="311" r="252" fill="none" stroke="#bca268" stroke-opacity=".22"/><circle cx="950" cy="311" r="218" fill="none" stroke="#bca268" stroke-opacity=".48"/><circle cx="950" cy="311" r="198" fill="none" stroke="url(#gold)" stroke-width="4"/><path d="M78 320h88M78 548H660" stroke="#cda858" stroke-width="3" stroke-linecap="round"/></svg>');
 const logo=await sharp(await readFile(resolve('public/favicon.svg'))).resize(78,78).png().toBuffer();
 const layers=[{input:bg,left:0,top:0},{input:photo,left:portraitX,top:portraitY},{input:logo,left:78,top:50}];
 // Pango shapes Persian text correctly; fit each line without clipping.
 async function line(value,y,size,color,bold=false,forceLTR=false){
  const maxWidth=650;
  let input=await sharp({text:{text:'<span foreground="'+color+'">'+esc(value)+'</span>',font:'DejaVu Sans '+(bold?'Bold ':'')+size,rgba:true,dpi:72}}).png().toBuffer();
  let meta=await sharp(input).metadata();
  if(meta.width>maxWidth){input=await sharp(input).resize({width:maxWidth}).png().toBuffer();meta=await sharp(input).metadata()}
  layers.push({input,left:rtl&&!forceLTR?78+maxWidth-meta.width:78,top:y});
 }
 await line(copy.name,150,76,'#f8f4ec',true);
 await line(copy.role,250,27,'#edc477',true);
 await line(copy.lines[0],354,31,'#f8f4ec');
 await line(copy.lines[1],402,31,'#f8f4ec');
 await line(copy.nav,484,20,'#b9c3d6');
 await line(hostname,565,24,'#edc477',false,true);
 return new Uint8Array(await sharp({create:{width:1200,height:630,channels:4,background:'#040a15'}}).composite(layers).flatten({background:'#040a15'}).png({compressionLevel:9}).toBuffer());
}
export async function renderSocialCard(card,siteOrigin){
 if(card.key==='home'||card.key==='home-v2')return renderHomeCard(siteOrigin);
 const root=resolve('public');
 const mark=await sharp(await readFile(resolve(root,'favicon.svg'))).resize(108,108).png().toBuffer();
 let cover;
 if(card.cover&&card.cover.startsWith('/')&&!card.cover.startsWith('//')){
  const file=resolve(root,'.'+card.cover);
  if(file.startsWith(root+sep))cover=await sharp(file,{limitInputPixels:40000000}).rotate().resize(474,368,{fit:'contain',background:'#111c31'}).png().toBuffer();
 }
 const heading=lines(card.title,cover?19:28);
 const isRtl=/[\u0600-\u06ff]/.test(card.title);
 const textX=isRtl?(cover?584:795):78;
 const title=heading.map((line,i)=>'<text x="'+textX+'" y="'+(270+i*63)+'" font-size="'+(cover?40:48)+'" font-weight="700" text-anchor="'+(isRtl?'end':'start')+'" direction="'+(isRtl?'rtl':'ltr')+'">'+esc(line)+'</text>').join('');
 const panel=cover?'<rect x="628" y="126" width="510" height="404" rx="26" fill="#111c31" stroke="#bca268" stroke-width="2"/>':'<g opacity=".8"><circle cx="1020" cy="320" r="205" fill="none" stroke="#bca268" stroke-width="1"/><circle cx="1020" cy="320" r="170" fill="none" stroke="#a7c957" stroke-width="2"/><path d="M898 320h244M1020 198v244" stroke="#bca268" opacity=".3"/></g>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="bg"><stop stop-color="#0a1128"/><stop offset="1" stop-color="#232c25"/></linearGradient><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity=".04"/></pattern></defs><rect width="1200" height="630" fill="url(#bg)"/><rect width="1200" height="630" fill="url(#grid)"/><rect x="26" y="26" width="1148" height="578" rx="28" fill="none" stroke="#bca268" stroke-width="2"/>'+panel+'<g font-family="DejaVu Sans, sans-serif" fill="#f8f4ec"><text x="202" y="115" font-size="28" font-weight="700">KIAN KHAYAT</text><text x="202" y="147" font-size="18" fill="#d9c18a">INDEPENDENT DEVELOPER</text><text x="78" y="210" font-size="19" font-weight="700" letter-spacing="2" fill="#a7c957">'+esc(card.section)+'</text>'+title+'<path d="M78 518H'+(cover?'574':'790')+'" stroke="#bca268" stroke-opacity=".7"/><text x="78" y="562" font-size="25" fill="#d9c18a">'+esc(new URL(siteOrigin).hostname)+'</text></g></svg>';
 const layers=[{input:mark,left:78,top:60}];
 if(cover)layers.push({input:cover,left:646,top:144});
 const png=await sharp(Buffer.from(svg)).composite(layers).png({compressionLevel:9}).toBuffer();
 return new Uint8Array(png);
}

export async function renderMaskableIcon(){
 const mark=await sharp(await readFile('public/favicon.svg')).resize(352,352).png().toBuffer();
 const png=await sharp({create:{width:512,height:512,channels:4,background:'#0a1128'}}).composite([{input:mark,left:80,top:80}]).png().toBuffer();
 return new Uint8Array(png);
}
