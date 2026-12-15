import {createHash} from 'node:crypto';
import {articleInput} from './core.mjs';
import {formats,assetPattern,referencedAssets} from './article-format.mjs';
import {mediaType} from './catalog.mjs';
const columns={format:"TEXT NOT NULL DEFAULT 'plain'",category:"TEXT NOT NULL DEFAULT ''",tags:"TEXT NOT NULL DEFAULT ''",seo_title:"TEXT NOT NULL DEFAULT ''",seo_description:"TEXT NOT NULL DEFAULT ''",translation_group:"TEXT NOT NULL DEFAULT ''",cover:"TEXT NOT NULL DEFAULT ''",cover_alt:"TEXT NOT NULL DEFAULT ''",scheduled_at:"TEXT",revision:"INTEGER NOT NULL DEFAULT 1",original_date:"TEXT NOT NULL DEFAULT ''",original_published_at:"TEXT NOT NULL DEFAULT ''",original_updated_at:"TEXT NOT NULL DEFAULT ''"};
export function editorialInput(form,{preview=false}={}){
 const action=form.get('status')||'draft';
 if(!['draft','published','scheduled'].includes(action))throw Error('Invalid status');
 const base=new URLSearchParams(form);base.set('status',action==='published'?'published':'draft');
 const a=articleInput(base),field=(key,max)=>{const v=(form.get(key)||'').trim();if(v.length>max)throw Error('Invalid '+key);return v};
 const format=field('format',12)||'plain';if(!formats.includes(format))throw Error('Invalid format');
 const category=field('category',100),tags=[...new Set(field('tags',1000).split(',').map(t=>t.trim()).filter(Boolean))];
 if(tags.length>20||tags.some(t=>t.length>80))throw Error('Invalid tags');
 const translation_group=field('translation_group',100);
 if(translation_group&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(translation_group))throw Error('Invalid translation group');
 const cover=field('cover',160),cover_alt=field('cover_alt',300);
 if(cover&&(!assetPattern.test(cover)||!cover_alt))throw Error('Invalid cover');
 let scheduled_at=null;
 if(action==='scheduled'&&!preview){
  const raw=field('scheduled_at',16);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw))throw Error('Invalid UTC schedule');
  const date=new Date(raw+':00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,16)!==raw||date.getTime()<=Date.now())throw Error('Schedule must be in future');
  scheduled_at=date.toISOString();
 }
 return {...a,format,category,tags:tags.join(', '),seo_title:field('seo_title',180),seo_description:field('seo_description',320),translation_group,cover,cover_alt,scheduled_at};
}
export function initArticles(db){
 const transact=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
 const find=id=>db.prepare('SELECT * FROM articles WHERE id=?').get(id);
 const snapshot=(row,actor)=>db.prepare('INSERT INTO article_revisions(article_id,revision,payload,actor,at) VALUES(?,?,?,?,?)').run(row.id,row.revision,JSON.stringify(row),actor,new Date().toISOString());
 transact(()=>{
  const existing=new Set(db.prepare('PRAGMA table_info(articles)').all().map(r=>r.name));
  for(const [name,type] of Object.entries(columns))if(!existing.has(name))db.exec('ALTER TABLE articles ADD COLUMN '+name+' '+type);
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS article_translation_unique ON articles(translation_group,language) WHERE translation_group!='';"+
   "CREATE TABLE IF NOT EXISTS article_revisions(article_id INTEGER NOT NULL REFERENCES articles(id),revision INTEGER NOT NULL,payload TEXT NOT NULL,actor TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(article_id,revision));"+
   "CREATE TABLE IF NOT EXISTS article_workspaces(article_id INTEGER PRIMARY KEY REFERENCES articles(id),base_revision INTEGER NOT NULL,payload TEXT NOT NULL,updated_at TEXT NOT NULL);"+
   "CREATE TABLE IF NOT EXISTS article_assets(article_id INTEGER NOT NULL REFERENCES articles(id),sha TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(article_id,sha));");
  db.exec("CREATE TABLE IF NOT EXISTS article_legacy_groups (source_key TEXT PRIMARY KEY, digest TEXT NOT NULL, imported_at TEXT NOT NULL)");
  for(const row of db.prepare('SELECT a.* FROM articles a WHERE NOT EXISTS(SELECT 1 FROM article_revisions r WHERE r.article_id=a.id AND r.revision=a.revision)').all())snapshot(row,'migration');
 });
 const asset=(id,sha)=>db.prepare('SELECT bytes FROM article_assets WHERE article_id=? AND sha=?').get(id,sha);
 const checkAssets=a=>{
  if(a.cover&&(!assetPattern.test(a.cover)||!a.id||Number(a.cover.match(assetPattern)[1])!==Number(a.id)))throw Error('Invalid cover');
  for(const path of referencedAssets(a)){const m=path.match(assetPattern);if(!asset(a.id,m[2]))throw Error('Missing media')}
 };
 const workspace=id=>{const row=db.prepare('SELECT * FROM article_workspaces WHERE article_id=?').get(id);return row&&{...row,data:JSON.parse(row.payload)}};
 const due=db.prepare("SELECT 1 FROM articles WHERE status='draft' AND scheduled_at IS NOT NULL AND scheduled_at<=? LIMIT 1");
 db.exec("CREATE INDEX IF NOT EXISTS article_due_index ON articles(scheduled_at) WHERE status='draft' AND scheduled_at IS NOT NULL");
 const publishDue=(now=new Date().toISOString())=>{
  if(!due.get(now))return 0;
  return transact(()=>{
  const rows=db.prepare("SELECT * FROM articles WHERE status='draft' AND scheduled_at IS NOT NULL AND scheduled_at<=?").all(now);
  for(const row of rows){
   db.prepare("UPDATE articles SET status='published',published_at=COALESCE(published_at,scheduled_at),scheduled_at=NULL,revision=revision+1,updated_at=? WHERE id=?").run(now,row.id);
   snapshot(find(row.id),'scheduler');
  }
  return rows.length;
  });
 };
 const save=(a,id,expected,actor='system')=>transact(()=>{
  const old=id?find(id):null;if(id&&!old)throw Error('Article not found');
  if(id&&expected!==undefined&&old.revision!==expected)throw Error('Revision conflict');
  if(old?.published_at&&(a.slug!==old.slug||a.language!==old.language))throw Error('Published URLs cannot be changed');
  if(a.scheduled_at&&old?.status==='published')throw Error('Unpublish before scheduling');
  const now=new Date().toISOString(),data={...Object.fromEntries(Object.keys(columns).filter(k=>k!=='revision').map(k=>[k,k==='scheduled_at'?null:k==='format'?'plain':''])),...a,...(old?{original_date:old.original_date,original_published_at:old.original_published_at,original_updated_at:old.original_updated_at}:{})};
  checkAssets({...data,id});
  const names=['language','slug','title','summary','body','status','published_at','updated_at',...Object.keys(columns).filter(k=>k!=='revision')];
  const values=names.map(k=>k==='published_at'?(old?.published_at||(a.status==='published'?now:null)):k==='updated_at'?now:data[k]);
  let saved=id;
  if(id)db.prepare('UPDATE articles SET '+names.map(k=>k+'=?').join(',')+',revision=revision+1 WHERE id=?').run(...values,id);
  else saved=Number(db.prepare('INSERT INTO articles('+names.join(',')+') VALUES('+names.map(()=>'?').join(',')+')').run(...values).lastInsertRowid);
  snapshot(find(saved),actor);db.prepare('DELETE FROM article_workspaces WHERE article_id=?').run(saved);
  return saved;
 });
 return {
  find,save,publishDue,workspace,
  importLegacyGroup:(key,digest,variants)=>transact(()=>{
   const prior=db.prepare('SELECT digest FROM article_legacy_groups WHERE source_key=?').get(key);
   if(prior){if(prior.digest!==digest)throw Error('Legacy group changed; manual review required');return 0}
   for(const v of variants){
    if(db.prepare('SELECT id FROM articles WHERE language=? AND slug=?').get(v.language,v.slug))throw Error('Article URL collision: '+v.language+'/'+v.slug);
    const now=new Date().toISOString();
    const names=['language','slug','title','summary','body','status','updated_at','format','category','tags','seo_title','seo_description','translation_group','cover_alt','original_date','original_published_at','original_updated_at'];
    const values=names.map(k=>k==='status'?'draft':k==='updated_at'?now:k==='format'?'html':v[k]||'');
    const id=Number(db.prepare('INSERT INTO articles('+names.join(',')+') VALUES('+names.map(()=>'?').join(',')+')').run(...values).lastInsertRowid);
    if(v.coverBytes){
     if(mediaType(v.coverBytes)!=='image/webp')throw Error('Invalid imported cover');
     const sha=createHash('sha256').update(v.coverBytes).digest('hex');
     db.prepare('INSERT INTO article_assets VALUES(?,?,?)').run(id,sha,v.coverBytes);
     db.prepare('UPDATE articles SET cover=? WHERE id=?').run('/article-media/'+id+'/'+sha+'.webp',id);
    }
    snapshot(find(id),'legacy-import');
   }
   db.prepare('INSERT INTO article_legacy_groups VALUES(?,?,?)').run(key,digest,new Date().toISOString());
   return variants.length;
  }),
  list:()=>db.prepare('SELECT id,language,slug,title,summary,status,published_at,updated_at,scheduled_at,category,tags,translation_group,revision FROM articles ORDER BY updated_at DESC,id DESC').all(),
  published:()=>db.prepare("SELECT id,language,slug,title,summary,published_at,updated_at,category,tags,translation_group,cover,cover_alt,original_date,original_published_at,original_updated_at FROM articles WHERE status='published' ORDER BY published_at DESC,id DESC").all(),
  publicArticle:(language,slug)=>db.prepare("SELECT * FROM articles WHERE language=? AND slug=? AND status='published'").get(language,slug),
  history:id=>db.prepare('SELECT revision,actor,at FROM article_revisions WHERE article_id=? ORDER BY revision DESC').all(id),
  version:(id,rev)=>{const row=db.prepare('SELECT payload FROM article_revisions WHERE article_id=? AND revision=?').get(id,rev);return row&&JSON.parse(row.payload)},
  saveWorkspace:(id,a,expected)=>transact(()=>{
   const row=find(id);if(!row||row.revision!==expected)throw Error('Revision conflict');
   if(row.published_at&&(row.slug!==a.slug||row.language!==a.language))throw Error('Published URLs cannot be changed');
   checkAssets({...a,id});
   db.prepare('INSERT INTO article_workspaces VALUES(?,?,?,?) ON CONFLICT(article_id) DO UPDATE SET base_revision=excluded.base_revision,payload=excluded.payload,updated_at=excluded.updated_at').run(id,expected,JSON.stringify({...a,status:'draft',scheduled_at:null}),new Date().toISOString());
  }),
  discardWorkspace:(id,expected)=>transact(()=>{if(find(id)?.revision!==expected)throw Error('Revision conflict');db.prepare('DELETE FROM article_workspaces WHERE article_id=?').run(id)}),
  asset,assetList:id=>db.prepare('SELECT sha,length(bytes) AS size FROM article_assets WHERE article_id=? ORDER BY sha').all(id),
  addAsset:(id,bytes,expected)=>transact(()=>{
   const row=find(id);if(!row||row.revision!==expected)throw Error('Revision conflict');
   if(mediaType(bytes)!=='image/webp')throw Error('Invalid image');
   const sha=createHash('sha256').update(bytes).digest('hex');
   if(!asset(id,sha)){
    const count=db.prepare('SELECT count(*) AS n FROM article_assets WHERE article_id=?').get(id).n;
    if(count>=20)throw Error('Image limit');
    db.prepare('INSERT INTO article_assets VALUES(?,?,?)').run(id,sha,bytes);
   }
   return '/article-media/'+id+'/'+sha+'.webp';
  }),
  publicAsset:(id,sha)=>{const a=find(id);return a?.status==='published'&&referencedAssets(a).has('/article-media/'+id+'/'+sha+'.webp')?asset(id,sha):undefined}
 };
}
