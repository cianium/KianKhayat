import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(value).digest('hex');
export function initPortfolio(db,catalog,articles){
 db.exec("CREATE TABLE IF NOT EXISTS portfolio_releases(id INTEGER PRIMARY KEY,digest TEXT NOT NULL UNIQUE,payload TEXT NOT NULL,actor TEXT NOT NULL,approved_at TEXT NOT NULL);");
 const current=()=>{
  const records=catalog.list().filter(r=>['profile','project','certificate','featured'].includes(r.kind)).map(r=>{const row=catalog.get(r.kind,r.key);return {kind:row.kind,key:row.key,status:row.status,revision:row.revision,data:row.data}});
  const profile=records.find(r=>r.kind==='profile'&&r.key==='owner'&&r.status!=='archived');
  if(!profile)throw Error('Import profile before approving a release');
  const projects=records.filter(r=>r.kind==='project'&&r.status!=='archived'),certificates=records.filter(r=>r.kind==='certificate'&&r.status!=='archived'),projectKeys=new Set(records.filter(r=>r.kind==='project').map(r=>r.key));
  const featured=records.filter(r=>r.kind==='featured'&&r.status!=='archived'&&r.data.published!==false&&!projectKeys.has(r.key)&&!records.some(p=>p.kind==='project'&&r.data.url==='/work/'+p.key+'/'));
  // No article body, workspaces, credentials, sessions or unreferenced media are exported.
  const posts=articles.published().map(a=>({language:a.language,slug:a.slug,title:a.title,summary:a.summary,category:a.category,published_at:a.published_at,original_date:a.original_date,original_published_at:a.original_published_at}));
  // Only an imported, originally public, published original-language article
  // qualifies for a permanent legacy URL migration. Translations alone do not.
  const legacyRedirects={};
  for(const record of catalog.list().filter(r=>r.kind==='legacyArticle')){
   const old=catalog.get(record.kind,record.key).data;
   if(old.draft||record.key!==old.slug)continue;
   const original=Intl.getCanonicalLocales(old.language||'en')[0];
   const target=articles.published().find(a=>a.translation_group==='legacy-'+old.slug&&a.language===original&&a.slug===old.slug);
   if(target)legacyRedirects[old.slug]={language:target.language,slug:target.slug};
  }
  const payload={schema:1,profile,projects,certificates,featured,posts,legacyRedirects};
  return {payload,digest:digest(JSON.stringify(payload))};
 };
 const approve=(expected,actor)=>{
  db.exec('BEGIN IMMEDIATE');
  try{
   const next=current();if(next.digest!==expected)throw Error('Content changed; review again');
   db.prepare('INSERT OR IGNORE INTO portfolio_releases(digest,payload,actor,approved_at) VALUES(?,?,?,?)').run(next.digest,JSON.stringify(next.payload),actor,new Date().toISOString());
   const row=db.prepare('SELECT id FROM portfolio_releases WHERE digest=?').get(next.digest);
   db.exec('COMMIT');return row.id;
  }catch(error){db.exec('ROLLBACK');throw error}
 };
 return {current,approve,list:()=>db.prepare('SELECT id,digest,approved_at FROM portfolio_releases ORDER BY id DESC LIMIT 50').all(),get:id=>{const r=db.prepare('SELECT id,digest,payload,approved_at FROM portfolio_releases WHERE id=?').get(id);if(!r)return undefined;if(digest(r.payload)!==r.digest)throw Error('Snapshot integrity failure');return {...r,payload:JSON.parse(r.payload)}}};
}
