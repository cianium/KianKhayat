import {createHash,randomUUID} from 'node:crypto';
import {articleInput} from './core.mjs';
import {formats,assetPattern,referencedAssets} from './article-format.mjs';
import {mediaType} from './catalog.mjs';
const columns={featured:'INTEGER NOT NULL DEFAULT 0',cover_mobile:"TEXT NOT NULL DEFAULT ''",cover_social:"TEXT NOT NULL DEFAULT ''",cover_social_alt:"TEXT NOT NULL DEFAULT ''",cover_video:"TEXT NOT NULL DEFAULT ''",cover_video_label:"TEXT NOT NULL DEFAULT ''",format:"TEXT NOT NULL DEFAULT 'plain'",category:"TEXT NOT NULL DEFAULT ''",tags:"TEXT NOT NULL DEFAULT ''",seo_title:"TEXT NOT NULL DEFAULT ''",seo_description:"TEXT NOT NULL DEFAULT ''",translation_group:"TEXT NOT NULL DEFAULT ''",cover:"TEXT NOT NULL DEFAULT ''",cover_alt:"TEXT NOT NULL DEFAULT ''",scheduled_at:"TEXT",revision:"INTEGER NOT NULL DEFAULT 1",original_date:"TEXT NOT NULL DEFAULT ''",original_published_at:"TEXT NOT NULL DEFAULT ''",original_updated_at:"TEXT NOT NULL DEFAULT ''"};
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
 if(cover&&(!assetPattern.test(cover)||!cover.endsWith('.webp')||!cover_alt))throw Error('Invalid cover');
 const cover_mobile=field('cover_mobile',160),cover_social=field('cover_social',160),cover_social_alt=field('cover_social_alt',300),cover_video=field('cover_video',160),cover_video_label=field('cover_video_label',300);
 if([cover_mobile,cover_social].some(v=>v&&(!assetPattern.test(v)||!v.endsWith('.webp')))||cover_mobile&&!cover||cover_social&&!cover_social_alt||cover_video&&(!assetPattern.test(cover_video)||!cover_video.endsWith('.mp4')||!cover||!cover_video_label))throw Error('Invalid cover variant');
 const featured=form.get('featured')==='1'?1:0;
 let scheduled_at=null;
 if(action==='scheduled'&&!preview){
  const raw=field('scheduled_at',16);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw))throw Error('Invalid UTC schedule');
  const date=new Date(raw+':00Z');
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,16)!==raw||date.getTime()<=Date.now())throw Error('Schedule must be in future');
  scheduled_at=date.toISOString();
 }
 return {...a,format,category,tags:tags.join(', '),seo_title:field('seo_title',180),seo_description:field('seo_description',320),translation_group,cover,cover_alt,cover_mobile,cover_social,cover_social_alt,cover_video,cover_video_label,featured,scheduled_at};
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
  const assetCols=new Set(db.prepare('PRAGMA table_info(article_assets)').all().map(r=>r.name));
  if(!assetCols.has('mime'))db.exec("ALTER TABLE article_assets ADD COLUMN mime TEXT NOT NULL DEFAULT 'image/webp'");
  const wsCols=new Set(db.prepare('PRAGMA table_info(article_workspaces)').all().map(r=>r.name));
  if(!wsCols.has('token')){db.exec("ALTER TABLE article_workspaces ADD COLUMN token TEXT NOT NULL DEFAULT ''");for(const row of db.prepare('SELECT article_id FROM article_workspaces').all())db.prepare('UPDATE article_workspaces SET token=? WHERE article_id=?').run(randomUUID(),row.article_id)}
  db.exec("CREATE TABLE IF NOT EXISTS article_daily_views(article_id INTEGER NOT NULL REFERENCES articles(id),day TEXT NOT NULL,views INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(article_id,day))");
  db.exec("CREATE TABLE IF NOT EXISTS article_legacy_groups (source_key TEXT PRIMARY KEY, digest TEXT NOT NULL, imported_at TEXT NOT NULL)");
  for(const row of db.prepare('SELECT a.* FROM articles a WHERE NOT EXISTS(SELECT 1 FROM article_revisions r WHERE r.article_id=a.id AND r.revision=a.revision)').all())snapshot(row,'migration');
 });
 const asset=(id,sha)=>db.prepare('SELECT bytes,mime FROM article_assets WHERE article_id=? AND sha=?').get(id,sha);
 // Read metadata without allocating the complete BLOB. A range is read synchronously
 // from the same authorized immutable asset; only the selected bytes enter JS.
 const assetMeta=(id,sha)=>db.prepare('SELECT mime,length(bytes) AS size FROM article_assets WHERE article_id=? AND sha=?').get(id,sha);
 const mediaDescriptor=(id,sha,ext,publicOnly)=>{
  if(publicOnly){const row=find(id);if(row?.status!=='published'||!referencedAssets(row).has('/article-media/'+id+'/'+sha+'.'+ext))return undefined}
  const meta=assetMeta(id,sha);
  if(!meta||meta.mime!==(ext==='mp4'?'video/mp4':'image/webp'))return undefined;
  return {...meta,read:(start,length)=>db.prepare('SELECT substr(bytes,?,?) AS bytes FROM article_assets WHERE article_id=? AND sha=?').get(start+1,length,id,sha)?.bytes};
 };
 const checkAssets=a=>{
  for(const key of ['cover','cover_mobile','cover_social','cover_video']){
   const path=a[key];if(!path)continue;const m=String(path).match(assetPattern);
   if(!m||Number(m[1])!==Number(a.id)||m[3]!== (key==='cover_video'?'mp4':'webp'))throw Error('Invalid cover');
  }
  for(const path of referencedAssets(a)){const m=path.match(assetPattern),file=assetMeta(a.id,m[2]);if(!file||file.mime!==(m[3]==='mp4'?'video/mp4':'image/webp'))throw Error('Missing media')}
 };
 const workspace=id=>{const row=db.prepare('SELECT * FROM article_workspaces WHERE article_id=?').get(id);return row&&{...row,data:JSON.parse(row.payload)}};
 const checkWorkspace=(id,expected)=>{if(expected!==undefined&&(workspace(id)?.token||'')!==expected)throw Error('Workspace conflict')};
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
 const save=(a,id,expected,actor='system',expectedWorkspace)=>transact(()=>{
  const old=id?find(id):null;if(id&&!old)throw Error('Article not found');
  if(id&&expected!==undefined&&old.revision!==expected)throw Error('Revision conflict');
  if(id)checkWorkspace(id,expectedWorkspace);
  if(old?.published_at&&(a.slug!==old.slug||a.language!==old.language))throw Error('Published URLs cannot be changed');
  if(a.scheduled_at&&old?.status==='published')throw Error('Unpublish before scheduling');
  const now=new Date().toISOString(),data={...Object.fromEntries(Object.keys(columns).filter(k=>k!=='revision').map(k=>[k,k==='scheduled_at'?null:k==='format'?'plain':k==='featured'?0:''])),...a,...(old?{original_date:old.original_date,original_published_at:old.original_published_at,original_updated_at:old.original_updated_at}:{})};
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
     db.prepare('INSERT INTO article_assets(article_id,sha,bytes) VALUES(?,?,?)').run(id,sha,v.coverBytes);
     db.prepare('UPDATE articles SET cover=? WHERE id=?').run('/article-media/'+id+'/'+sha+'.webp',id);
    }
    snapshot(find(id),'legacy-import');
   }
   db.prepare('INSERT INTO article_legacy_groups VALUES(?,?,?)').run(key,digest,new Date().toISOString());
   return variants.length;
  }),
  list:()=>db.prepare('SELECT id,language,slug,title,summary,status,published_at,updated_at,scheduled_at,category,tags,translation_group,featured,revision FROM articles ORDER BY updated_at DESC,id DESC').all(),
  published:()=>db.prepare("SELECT id,language,slug,title,summary,published_at,updated_at,category,tags,translation_group,cover,cover_alt,cover_mobile,cover_social,cover_social_alt,cover_video,cover_video_label,featured,original_date,original_published_at,original_updated_at FROM articles WHERE status='published' ORDER BY published_at DESC,id DESC").all(),
  publicArticle:(language,slug)=>db.prepare("SELECT * FROM articles WHERE language=? AND slug=? AND status='published'").get(language,slug),
  history:id=>db.prepare('SELECT revision,actor,at FROM article_revisions WHERE article_id=? ORDER BY revision DESC').all(id),
  version:(id,rev)=>{const row=db.prepare('SELECT payload FROM article_revisions WHERE article_id=? AND revision=?').get(id,rev);return row&&JSON.parse(row.payload)},
  saveWorkspace:(id,a,expected,expectedWorkspace)=>transact(()=>{
   const row=find(id);if(!row||row.revision!==expected)throw Error('Revision conflict');
   checkWorkspace(id,expectedWorkspace);
   if(row.published_at&&(row.slug!==a.slug||row.language!==a.language))throw Error('Published URLs cannot be changed');
   checkAssets({...a,id});
   const token=randomUUID();db.prepare('INSERT INTO article_workspaces(article_id,base_revision,payload,updated_at,token) VALUES(?,?,?,?,?) ON CONFLICT(article_id) DO UPDATE SET base_revision=excluded.base_revision,payload=excluded.payload,updated_at=excluded.updated_at,token=excluded.token').run(id,expected,JSON.stringify({...a,status:'draft',scheduled_at:null}),new Date().toISOString(),token);return token;
  }),
  discardWorkspace:(id,expected,expectedWorkspace)=>transact(()=>{if(find(id)?.revision!==expected)throw Error('Revision conflict');checkWorkspace(id,expectedWorkspace);db.prepare('DELETE FROM article_workspaces WHERE article_id=?').run(id)}),
  asset,mediaDescriptor,assetList:id=>db.prepare('SELECT sha,mime,length(bytes) AS size FROM article_assets WHERE article_id=? ORDER BY sha').all(id),
  addAsset:(id,bytes,expected,mime='image/webp')=>transact(()=>{
   const row=find(id);if(!row||row.revision!==expected)throw Error('Revision conflict');
   if(mime==='image/webp'){if(mediaType(bytes)!=='image/webp')throw Error('Invalid image')}else if(mime!=='video/mp4'||bytes.length>16*1024*1024||bytes.length<12||bytes.toString('ascii',4,8)!=='ftyp')throw Error('Invalid video');
   const sha=createHash('sha256').update(bytes).digest('hex');
   if(!assetMeta(id,sha)){
    const limits=db.prepare("SELECT count(*) AS n,COALESCE(SUM(length(bytes)),0) AS size,COALESCE(SUM(mime='video/mp4'),0) AS videos FROM article_assets WHERE article_id=?").get(id);
    if(limits.n>=20||limits.size+bytes.length>64*1024*1024||mime==='video/mp4'&&limits.videos>=4)throw Error('Media limit');
    db.prepare('INSERT INTO article_assets(article_id,sha,bytes,mime) VALUES(?,?,?,?)').run(id,sha,bytes,mime);
   }
   return '/article-media/'+id+'/'+sha+(mime==='video/mp4'?'.mp4':'.webp');
  }),
  publicAsset:(id,sha,ext='webp')=>{const a=find(id);return a?.status==='published'&&referencedAssets(a).has('/article-media/'+id+'/'+sha+'.'+ext)?asset(id,sha):undefined},
  recordView:(id,day=new Date().toISOString().slice(0,10))=>db.prepare("INSERT INTO article_daily_views(article_id,day,views) SELECT id,?,1 FROM articles WHERE id=? AND status='published' ON CONFLICT(article_id,day) DO UPDATE SET views=MIN(2147483647,views+1)").run(day,id),
  analytics:(since)=>({days:db.prepare('SELECT day,SUM(views) AS views FROM article_daily_views WHERE day>=? GROUP BY day ORDER BY day DESC').all(since),articles:db.prepare('SELECT a.id,a.title,a.language,a.status,SUM(v.views) AS views FROM article_daily_views v JOIN articles a ON a.id=v.article_id WHERE v.day>=? GROUP BY a.id ORDER BY views DESC,a.id LIMIT 100').all(since)}),
  pruneViews:(before)=>db.prepare('DELETE FROM article_daily_views WHERE day<?').run(before)
 };
}
