// Private export only. Run against an approved snapshot; never export the live database.
import {mkdirSync,writeFileSync,readFileSync,existsSync,rmSync,lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join,resolve,dirname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {openStore} from './store.mjs';
import {mediaType} from './catalog.mjs';
import {assetPattern} from './article-format.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const uploads=/^uploads\/([a-f0-9]{64})\.(webp|pdf)$/;
const legacyMedia=/^public\/media\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|avif|gif|pdf)$/i;
const locales=['en','de','fa'];
const select=(d,keys)=>Object.fromEntries(keys.filter(k=>d[k]!==undefined).map(k=>[k,d[k]]));
const string=(v,max=60000)=>{if(typeof v!=='string'||v.length>max)throw Error('Invalid public text');return v};
const url=v=>{if(typeof v!=='string'||v.length>2000)throw Error('Invalid public URL');const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password)throw Error('Public URLs must use HTTPS');return v};
const translated=d=>Object.fromEntries(['fa','de'].filter(l=>d.translations?.[l]).map(l=>[l,structuredClone(d.translations[l])]));
const canonicalLanguage=v=>{const lang=Intl.getCanonicalLocales(v)[0];if(!lang||lang.length>35||lang!==v)throw Error('Invalid language');return lang};
const safeRelative=p=>typeof p==='string'&&/^[A-Za-z0-9_./-]+$/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..');
function put(root,relative,bytes){
 if(!safeRelative(relative))throw Error('Invalid output path');
 const target=join(root,relative);
 if(!target.startsWith(root+sep))throw Error('Output escape');
 mkdirSync(dirname(target),{recursive:true,mode:0o700});
 writeFileSync(target,bytes,{mode:0o600,flag:'wx'});
}
const json=value=>JSON.stringify(value,null,2)+'\n';
export async function exportPortfolio(store,id,directory){
 const release=store.portfolio.get(id);
 if(!release)throw Error('Approved release not found');
 const root=resolve(directory);
 if(existsSync(root))throw Error('Export directory must not already exist');
 mkdirSync(root,{mode:0o700});
 const p=release.payload,files=[],pdfs=[];
 const write=(path,bytes)=>{const b=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);put(root,path,b);files.push({path,sha256:hash(b),bytes:b.length})};
 const source=(path,expected)=>{
  const row=store.catalog.mediaBySource(path);
  if(!row)throw Error('Missing media: '+path);
  const bytes=Buffer.from(row.bytes),mime=mediaType(bytes),match=path.match(uploads);
  if(mime!==row.mime||(expected&&mime!==expected)||(match&&hash(bytes)!==match[1]))throw Error('Invalid media: '+path);
  return {bytes,mime};
 };
 const publicMedia=(value,kind,field)=>{
  if(!value)return undefined;
  if(typeof value!=='string'||!value.startsWith('/'))throw Error('Invalid public media reference');
  const relative=value.slice(1),isUpload=uploads.test(relative),path=isUpload?relative:'public/'+relative;
  if(!isUpload&&!legacyMedia.test(path))throw Error('Unexpected public media source');
  const {bytes,mime}=source(path),isPdf=field==='pdf';
  if(isPdf?mime!=='application/pdf':!mime.startsWith('image/'))throw Error('Invalid media type');
  if(!isUpload)return value; // legacy paths already exist in trusted source checkout
  const target='public/media/'+kind+'/'+hash(bytes)+(isPdf?'.pdf':'.webp');
  if(!files.some(f=>f.path===target)){write(target,bytes);if(isPdf)pdfs.push(target)}
  return '/'+target.slice(7);
 };
 const checkLinks=d=>{
  for(const key of ['githubUrl','liveUrl','credentialUrl'])if(d[key])url(d[key]);
  for(const link of d.links||[]){string(link.label,180);url(link.url)}
 };
 try{
  const profile=p.profile.data,publicProfile={};
  for(const key of ['names','bio','focus','location'])publicProfile[key]=Object.fromEntries(locales.map(l=>[l,string(profile[key]?.[l],key==='bio'?4000:500)]));
  for(const l of locales)if(!publicProfile.names[l].trim()||!publicProfile.bio[l].trim())throw Error('Missing profile text');
  publicProfile.socials=Object.fromEntries(Object.entries(profile.socials||{}).filter(([,v])=>v).map(([k,v])=>[string(k,150),url(v)]));
  const portraitTargets={light:'src/assets/originals/15793.jpg',dark:'src/assets/originals/123.png'};
  for(const [slot,target] of Object.entries(portraitTargets)){
   const ref=profile.portraits?.[slot];
   if(ref===target)continue;
   if(!uploads.test(ref||'')||!ref.endsWith('.webp'))throw Error('Invalid portrait reference');
   const {bytes}=source(ref,'image/webp');
   const img=sharp(bytes,{limitInputPixels:40000000,failOn:'error'}).rotate().resize(720,720,{fit:'cover'});
   write(target,await (slot==='light'?img.jpeg({quality:93}):img.png()).toBuffer());
   if(slot==='light')write('src/assets/originals/photo.jpg',await sharp(bytes,{limitInputPixels:40000000,failOn:'error'}).jpeg({quality:92}).toBuffer());
  }
  if(profile.resume!=='public/Kian-Khayat-CV.pdf'){
   if(!uploads.test(profile.resume||'')||!profile.resume.endsWith('.pdf'))throw Error('Invalid résumé reference');
   const {bytes}=source(profile.resume,'application/pdf');
   write('public/Kian-Khayat-CV.pdf',bytes);pdfs.push('public/Kian-Khayat-CV.pdf');
  }
  for(const [records,folder,keys] of [
   [p.projects,'projects',['slug','order','featured','title','summary','tags','status','emoji','colorA','colorB','links','liveUrl','githubUrl','documentation','thumbnail','frameworks','shortSummary','coverAlt','sourceLabel','demoLabel','seoTitle','seoDescription']],
   [p.certificates,'certificates',['slug','order','featured','name','issuer','date','category','description','emoji','image','pdf','credentialUrl']],
   [p.featured,'featured',['slug','order','title','summary','url','image','emoji','published']]
  ]){
   for(const r of records){
    const d=r.data;if(!slug.test(r.key)||d.slug!==r.key)throw Error('Invalid release slug');
    const data=select(d,keys);
    data.translations=translated(d);
    checkLinks(data);for(const t of Object.values(data.translations))checkLinks(t);
    if(folder==='featured'){if(data.url.startsWith('/')){if(!/^\/(?:work|articles)\/[a-z0-9-]+\/$/.test(data.url))throw Error('Invalid Featured path')}else url(data.url)}
    for(const field of ['thumbnail','image','pdf'])if(data[field])data[field]=publicMedia(data[field],folder,field);
    // Materialize usable fallback translations, without claiming translation was generated.
    if(folder==='projects')for(const l of ['fa','de'])data.translations[l]={...select(data,['title','summary','tags','status','emoji','colorA','colorB','links','documentation']),...data.translations[l]};
    if(folder==='certificates')for(const l of ['fa','de'])data.translations[l]={...select(data,['name','issuer','date','category','description','emoji']),...data.translations[l]};
    write('src/content/'+folder+'/'+r.key+'.json',json(data));
   }
  }
  const articles=p.posts.map(a=>{
   if(!slug.test(a.slug)||a.slug.length>100)throw Error('Invalid article URL');
   const data={...select(a,['title','summary','category','published_at','original_date','original_published_at','tags','featured']),language:canonicalLanguage(a.language),slug:a.slug};
   for(const key of ['cover','cover_mobile'])if(a[key]){const match=String(a[key]).match(assetPattern);if(!match||match[3]!=='webp')throw Error('Invalid public article cover');data[key]=a[key];}
   if(data.cover&&a.cover_alt!==undefined)data.cover_alt=string(a.cover_alt,300);
   return data;
  });
  const legacyRedirects={};
  for(const [key,value] of Object.entries(p.legacyRedirects||{})){
   if(!slug.test(key)||key.length>100||value.slug!==key||!articles.some(a=>a.slug===key&&a.language===value.language))throw Error('Invalid legacy migration mapping');
   legacyRedirects[key]={slug:key,language:canonicalLanguage(value.language)};
  }
  write('src/data/studio-public.json',json({active:true,profile:publicProfile,articles,legacyRedirects}));
  writeFileSync(join(root,'manifest.json'),json({schema:1,id:release.id,digest:release.digest,files,pdfs}),{mode:0o600,flag:'wx'});
  return {id:release.id,digest:release.digest,files:files.length,pdfs:pdfs.length};
 }catch(error){rmSync(root,{recursive:true,force:true});throw error}
}
export function readBundle(directory){
 const root=realpathSync(directory),manifest=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
 if(manifest.schema!==1||!Number.isSafeInteger(manifest.id)||manifest.id<1||!/^[a-f0-9]{64}$/.test(manifest.digest)||!Array.isArray(manifest.files)||!Array.isArray(manifest.pdfs))throw Error('Invalid release manifest');
 const seen=new Set(),allowed=/^(?:src\/content\/(?:projects|certificates|featured)\/[a-z0-9]+(?:-[a-z0-9]+)*\.json|src\/data\/studio-public\.json|src\/assets\/originals\/(?:15793\.jpg|123\.png|photo\.jpg)|public\/Kian-Khayat-CV\.pdf|public\/media\/(?:projects|certificates|featured)\/[a-f0-9]{64}\.(?:webp|pdf))$/;
 const files=manifest.files.map(f=>{
  if(!allowed.test(f.path)||seen.has(f.path))throw Error('Unexpected bundle file');
  seen.add(f.path);const path=join(root,f.path);
  if(realpathSync(path)!==path||!lstatSync(path).isFile())throw Error('Unsafe bundle file');
  const bytes=readFileSync(path);if(bytes.length!==f.bytes||hash(bytes)!==f.sha256)throw Error('Bundle checksum mismatch');
  return {...f,bytes};
 });
 if(!seen.has('src/data/studio-public.json'))throw Error('Missing public manifest');
 const pdfs=files.filter(f=>f.path.endsWith('.pdf')).map(f=>f.path);
 if(JSON.stringify([...pdfs].sort())!==JSON.stringify([...manifest.pdfs].sort()))throw Error('PDF scan list mismatch');
 return {manifest,files,pdfs};
}
export function applyBundle(directory,workspace,{scanPdf}={}){
 const bundle=readBundle(directory),root=realpathSync(workspace);
 if(existsSync(join(root,'.git'))||!existsSync(join(root,'astro.config.mjs'))||!existsSync(join(root,'package-lock.json')))throw Error('Use an isolated source archive, never a Git checkout');
 if(bundle.pdfs.length&&!scanPdf)throw Error('New PDF requires malware scanning');
 for(const path of bundle.pdfs)scanPdf(join(realpathSync(directory),path));
 for(const folder of ['projects','certificates','featured']){
  const dir=join(root,'src/content',folder);
  if(realpathSync(dir)!==dir)throw Error('Unsafe workspace directory');
  for(const file of readdirSync(dir).filter(f=>f.endsWith('.json')))rmSync(join(dir,file));
 }
 for(const f of bundle.files){
  const target=join(root,f.path);mkdirSync(dirname(target),{recursive:true});
  if(realpathSync(dirname(target))!==dirname(target)||(existsSync(target)&&lstatSync(target).isSymbolicLink()))throw Error('Unsafe workspace path');
  writeFileSync(target,f.bytes);
 }
 return bundle.manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [id,out]=process.argv.slice(2);
 if(!process.env.STUDIO_DB||!/^[1-9][0-9]{0,11}$/.test(id||'')||!out)throw Error('Usage: STUDIO_DB=/private/db node portfolio-export.mjs RELEASE_ID NEW_PRIVATE_DIRECTORY');
 const store=openStore(process.env.STUDIO_DB);
 try{console.log(JSON.stringify(await exportPortfolio(store,Number(id),out)))}finally{store.close()}
}
