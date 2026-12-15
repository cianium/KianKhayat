import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openStore} from './store.mjs';
import {editorialInput} from './articles.mjs';
import {articleHTML} from './article-format.mjs';
import {prepareCover} from './projects.mjs';
export async function importLegacyArticles(store){
 const records=store.catalog.list().filter(r=>r.kind==='legacyArticle');
 if(!records.length)throw Error('Run private catalog import first');
 let inserted=0;
 for(const r of records){
  const d=store.catalog.get(r.kind,r.key).data;
  const variants=[],sourceLanguage=Intl.getCanonicalLocales(d.language||'en')[0];
  const content=[[sourceLanguage,d],...Object.entries(d.translations||{}).filter(([lang])=>Intl.getCanonicalLocales(lang)[0]!==sourceLanguage)];
  let coverBytes;
  if(d.cover){
   const media=store.catalog.mediaBySource('public'+d.cover);
   if(!media)throw Error('Missing legacy cover: '+r.key);
   coverBytes=await prepareCover(Buffer.from(media.bytes));
  }
  for(const [language,v] of content){
   // The current four legacy articles have no inline images. Fail closed if a future
   // source introduces one; it requires explicit asset mapping rather than silent loss.
   if(/<img\b/i.test(v.body||''))throw Error('Inline media migration requires review: '+r.key);
   const fields=new URLSearchParams({language,slug:d.slug,title:v.title,summary:v.summary,body:v.body,status:'draft',format:'html',category:(v.categories||d.categories||[])[0]||'',tags:(v.categories||d.categories||[]).join(', '),seo_title:v.seoTitle||'',seo_description:v.seoDescription||'',translation_group:'legacy-'+d.slug});
   const a=editorialInput(fields);
   // Original source is retained verbatim in the private catalog; render via sanitizer.
   if(!articleHTML(a).trim())throw Error('Empty sanitized article: '+r.key);
   variants.push({...a,coverBytes,cover_alt:coverBytes?(v.coverAlt||d.coverAlt||v.title):'',original_date:v.date||d.date||'',original_published_at:d.publishedAt||'',original_updated_at:d.updatedAt||''});
  }
  const digest=createHash('sha256').update(JSON.stringify(d)).update(coverBytes||Buffer.alloc(0)).digest('hex');
  inserted+=store.importLegacyGroup(r.key,digest,variants);
 }
 return {groups:records.length,inserted};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(!process.env.STUDIO_DB)throw Error('Set STUDIO_DB to the private Studio database');
 const store=openStore(process.env.STUDIO_DB);
 try{console.log(JSON.stringify(await importLegacyArticles(store)))}finally{store.close()}
}
