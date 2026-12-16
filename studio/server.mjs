import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {configuration,MANAGE,BLOG} from './config.mjs';
import {openStore} from './store.mjs';
import {cookie,readCookie,equal,challenge,ownerAllowed,articleInput,formBody} from './core.mjs';
import * as view from './views.mjs';
import {blogHome,blogDetail,blogNotFound,blogSaved} from './blog.mjs';
import {archiveRequest,portfolioArticles,portfolioOrigins,publicIndexEntry} from './blog-index.mjs';
import {sitemap,feed,robots} from './blog-seo.mjs';
import {editorialInput} from './articles.mjs';
import {prepareVideo,MAX_VIDEO,sendMedia} from './video.mjs';
import {assetPattern,articleHTML} from './article-format.mjs';
import {projectInput,orderedProjects,prepareCover} from './projects.mjs';
import {certificateInput,orderedCertificates,prepareCertificateImage} from './certificates.mjs';
import {profileInput,revision,preparePortrait,prepareResume,readUpload} from './profile.mjs';
import {publicationIssues,parsePublicationTime} from './publication-validation.mjs';

const SESSION='__Host-studio-session', OAUTH='__Host-studio-oauth';
const callback=MANAGE+'/auth/callback';
const css=readFileSync(new URL('./studio.css',import.meta.url));
const brandFiles=new Map(['/favicon.svg','/favicon-96x96.png','/favicon.ico','/apple-touch-icon.png'].map(path=>{
 const file=path.slice(1);let bytes;
 try{bytes=readFileSync(new URL('./brand/'+file,import.meta.url))}catch{bytes=readFileSync(new URL('../public/'+file,import.meta.url))}
 return [path,{bytes,type:file.endsWith('.svg')?'image/svg+xml':file.endsWith('.ico')?'image/x-icon':'image/png'}];
}));
const blogCSS=readFileSync(new URL('./blog.css',import.meta.url));
const blogChromeCSS=readFileSync(new URL('./blog-chrome.css',import.meta.url));
const portfolioChromeCSS=Buffer.concat(['base.css','foundation.css','design.css','work.css','credentials.css','privacy-footer.css'].flatMap(file=>{
 let bytes;try{bytes=readFileSync(new URL('./portfolio-css/'+file,import.meta.url))}catch{bytes=readFileSync(new URL('../src/styles/'+file,import.meta.url))}
 return [bytes,Buffer.from('\n')];
}));
let ga4Script;try{ga4Script=readFileSync(new URL('./ga4-public.js',import.meta.url))}catch{ga4Script=readFileSync(new URL('../public/ga4-public.js',import.meta.url))}
const blogScript=readFileSync(new URL('./blog-ui.js',import.meta.url));
const writerScript=readFileSync(new URL('./writer-ui.js',import.meta.url));
const uiScript=readFileSync(new URL('./studio-ui.js',import.meta.url));
const headers=(res,admin)=>{
 res.setHeader('Strict-Transport-Security','max-age=31536000');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'"+(admin?'':' https://fonts.googleapis.com')+"; font-src 'self'"+(admin?'':' https://fonts.gstatic.com')+"; script-src 'self'"+(admin?'':' https://www.googletagmanager.com')+"; connect-src 'self'"+(admin?'':' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com')+"; img-src 'self'"+(admin?'':' https://*.google-analytics.com https://www.googletagmanager.com')+"; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
 res.setHeader('Cache-Control',admin?'private, no-store':'no-cache');
 if(admin)res.setHeader('X-Robots-Tag','noindex, nofollow');
};
function send(res,status,body,type='text/html; charset=utf-8'){res.writeHead(status,{'Content-Type':type});res.end(body)}
function redirect(res,to){res.writeHead(303,{Location:to});res.end()}
const plain=(res,status,body)=>send(res,status,body,'text/plain; charset=utf-8');
async function googleJSON(url,options={}){
 const response=await fetch(url,{...options,signal:AbortSignal.timeout(10000),redirect:'error'});
 if(!response.ok)throw Error('Google request failed');
 return response.json();
}
export function createStudio(config,store){
 let attempts=[],uploadBusy=false,activeVideo=0;
 const serveAsset=(req,res,match,publicOnly)=>{
  const ext=match[3];
  if(ext==='mp4'){
   if(activeVideo>=4)return plain(res,429,'Video busy');
   activeVideo++;let done=false;const release=()=>{if(!done){done=true;activeVideo--}};res.once('finish',release);res.once('close',release);
  }
  const file=store.mediaDescriptor(Number(match[1]),match[2],ext,publicOnly);
  if(sendMedia(req,res,file,ext))return;return plain(res,404,'Not found');
 };
 const server=http.createServer({requestTimeout:30000,headersTimeout:10000,maxHeaderSize:16384,keepAliveTimeout:5000},async(req,res)=>{
  try{
   const host=req.headers.host;
   if(host!==new URL(MANAGE).host&&host!==new URL(BLOG).host)return plain(res,421,'Unknown host');
   const admin=host===new URL(MANAGE).host;
   headers(res,admin);
   if((req.url||'').length>4096)return plain(res,414,'URI too long');
   if(!req.url?.startsWith('/')||req.url.startsWith('//'))return plain(res,400,'Invalid URL');
   const url=new URL(req.url,admin?MANAGE:BLOG), path=url.pathname;
   const get=req.method==='GET',post=req.method==='POST';
   if((get||req.method==='HEAD')&&brandFiles.has(path)){const file=brandFiles.get(path);return send(res,200,file.bytes,file.type)}
   if(!admin&&get&&path==='/blog.css')return send(res,200,blogCSS,'text/css; charset=utf-8');
   if(!admin&&get&&path==='/portfolio-chrome.css')return send(res,200,portfolioChromeCSS,'text/css; charset=utf-8');
   if(!admin&&get&&path==='/blog-chrome.css')return send(res,200,blogChromeCSS,'text/css; charset=utf-8');
   if(!admin&&get&&path==='/ga4-public.js')return send(res,200,ga4Script,'text/javascript; charset=utf-8');
    if(!admin&&get&&path==='/blog-ui.js')return send(res,200,blogScript,'text/javascript; charset=utf-8');
   if(admin&&get&&path==='/studio.css')return send(res,200,css,'text/css; charset=utf-8');
   if(admin&&get&&path==='/writer-ui.js')return send(res,200,writerScript,'text/javascript; charset=utf-8');
   if(admin&&get&&path==='/studio-ui.js')return send(res,200,uiScript,'text/javascript; charset=utf-8');
   if(get&&path==='/robots.txt')return plain(res,200,admin?'User-agent: *\nDisallow: /\n':robots);
   if(get&&path==='/healthz'){const ready=store.ready();return plain(res,ready?200:503,ready?'ok':'not ready')}
   const articleAsset=path.match(assetPattern);
   const publicChrome=()=>{
    try{const release=store.portfolio.list()[0];return release?{socials:store.portfolio.get(release.id)?.payload.profile.data.socials}:{}}
    catch{return {}}
   };
   if(!admin){
    if(!get&&!(req.method==='HEAD'&&articleAsset))return plain(res,405,'Method not allowed');
    store.publishDue();
    if(articleAsset)return serveAsset(req,res,articleAsset,true);
    if(path==='/sitemap.xml')return send(res,200,sitemap(store.published()),'application/xml; charset=utf-8');
    if(path==='/rss.xml')return send(res,200,feed(store.published()),'application/rss+xml; charset=utf-8');
    const feedMatch=path.match(/^\/rss\/([A-Za-z0-9-]{1,35})\.xml$/);
    if(feedMatch){
     let lang;try{lang=Intl.getCanonicalLocales(feedMatch[1])[0]}catch{return plain(res,404,'Not found')}
     if(lang!==feedMatch[1])return plain(res,404,'Not found');
     return send(res,200,feed(store.published(),lang),'application/rss+xml; charset=utf-8');
    }
    if(path==='/saved'){res.writeHead(308,{Location:'/saved/'+url.search});return res.end()}
    if(path==='/saved/')return send(res,200,blogSaved(store.published(),url.searchParams,publicChrome()));
    if(path==='/public/articles.json'){
     const origin=req.headers.origin;
     res.setHeader('Vary','Origin');
     if(typeof origin==='string'&&Object.values(portfolioOrigins).includes(origin))res.setHeader('Access-Control-Allow-Origin',origin);
     res.setHeader('Cache-Control','no-store');
     res.setHeader('X-Robots-Tag','noindex');
     return send(res,200,JSON.stringify({version:1,articles:store.published().map(publicIndexEntry)}),'application/json; charset=utf-8');
    }
    if(path==='/'&&!archiveRequest(url.searchParams)){
     res.writeHead(302,{Location:portfolioArticles(url.searchParams.get('ui')||'en')});return res.end();
    }
    if(path==='/journal'){res.writeHead(308,{Location:'/journal/'+url.search});return res.end()}
    if(path==='/journal/'||path==='/')return send(res,200,blogHome(store.published(),url.searchParams,publicChrome()));
    const match=path.match(/^\/([A-Za-z0-9-]{1,35})\/([a-z0-9-]{1,100})\/?$/);
    const article=match&&store.publicArticle(match[1],match[2]);
    if(article&&!path.endsWith('/')){res.writeHead(308,{Location:path+'/'});return res.end()}
    if(article){const html=blogDetail(article,store.published(),{...publicChrome(),ui:url.searchParams.get('ui')});if(!/bot|crawler|spider|preview/i.test(req.headers['user-agent']||'')&&!/prefetch|prerender/i.test((req.headers.purpose||'')+' '+(req.headers['sec-purpose']||'')))try{store.recordView(article.id)}catch{}return send(res,200,html)}
    return send(res,404,blogNotFound());
   }
   const sessionId=readCookie(req,SESSION);
   const session=sessionId&&store.session(sessionId);
   if(get&&path==='/auth/google'){
    attempts=attempts.filter(t=>t>Date.now()-600000);
    if(attempts.length>=30)return plain(res,429,'Try again later');
    attempts.push(Date.now());
    store.clean();
    const transaction=store.startOAuth();
    res.setHeader('Set-Cookie',cookie(OAUTH,transaction.id,600));
    const authorization=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorization.search=new URLSearchParams({client_id:config.clientId,redirect_uri:callback,response_type:'code',scope:'openid email',state:transaction.state,code_challenge:challenge(transaction.verifier),code_challenge_method:'S256',prompt:'select_account'}).toString();
    return redirect(res,authorization.href);
   }
   if(get&&path==='/auth/callback'){
    const id=readCookie(req,OAUTH),transaction=id&&store.takeOAuth(id);
    res.setHeader('Set-Cookie',cookie(OAUTH,'',0));
    if(!transaction||!equal(url.searchParams.get('state'),transaction.state)||!url.searchParams.get('code')||url.searchParams.get('code').length>2048)return plain(res,403,'Login denied');
    // The access token is obtained directly from Google's fixed TLS endpoint using the
    // authorization code, confidential client credentials, redirect URI and PKCE verifier.
    // Identity is read from Google's authenticated UserInfo endpoint, never browser claims.
    const result=await googleJSON('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:url.searchParams.get('code'),client_id:config.clientId,client_secret:config.secret,redirect_uri:callback,grant_type:'authorization_code',code_verifier:transaction.verifier})});
    if(typeof result.access_token!=='string'||!result.access_token)return plain(res,403,'Login denied');
    const user=await googleJSON('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+result.access_token}});
    if(!ownerAllowed(user,config,store.owner())||!store.pin(user.sub))return plain(res,403,'Account not authorized');
    if(sessionId)store.logout(sessionId);
    res.setHeader('Set-Cookie',[cookie(OAUTH,'',0),cookie(SESSION,store.login(user.sub),28800)]);
    return redirect(res,'/');
   }
   const authorized=session&&session.subject===store.owner()&&(!config.subject||session.subject===config.subject);
   if(!authorized)return get?send(res,401,view.login()):plain(res,401,'Authentication required');
   store.publishDue();
   if((get||req.method==='HEAD')&&articleAsset)return serveAsset(req,res,articleAsset,false);
   const assetUpload=path.match(/^\/articles\/([1-9][0-9]{0,11})\/assets$/);
   if(post&&assetUpload){
    if(req.headers.origin!==MANAGE||!equal(req.headers['x-studio-csrf'],session.csrf))return plain(res,403,'Invalid origin or CSRF token');
    if(uploadBusy)return plain(res,429,'Upload already running');uploadBusy=true;
    try{
     const expected=revision(req.headers['x-studio-revision']),id=Number(assetUpload[1]),a=store.find(id);
     if(!a||a.revision!==expected)return plain(res,409,'Revision conflict');
     const video=url.searchParams.get('type')==='video';
     const bytes=video?await prepareVideo(await readUpload(req,MAX_VIDEO)):await prepareCover(await readUpload(req,10*1024*1024));
     return send(res,200,JSON.stringify({path:store.addAsset(id,bytes,expected,video?'video/mp4':'image/webp')}),'application/json; charset=utf-8');
    }catch(error){return plain(res,error.message==='Revision conflict'?409:400,'Upload rejected')}finally{uploadBusy=false}
   }
   if(get&&path==='/')return send(res,200,view.dashboard(store.list(),session,store.catalog.list(),store.catalog.mediaList()));
   if(get&&path==='/portfolio'){let current;try{current=store.portfolio.current()}catch{}return send(res,200,view.portfolioPage(current,store.portfolio.list(),session,url.searchParams.get('approved'),{enabled:config.publicationEnabled===true,issues:current?publicationIssues(current.payload):[],jobs:store.publication.list().map(job=>({...job,targets:store.publication.targets(job.id),events:store.publication.events(job.id),recovery:store.publication.recovery(job.id)})),queued:url.searchParams.get('queued'),problem:url.searchParams.get('problem')}))}
   if(get&&path==='/inventory')return send(res,200,view.inventory(store.catalog.list(),store.catalog.mediaList(),session));
   if(get&&path==='/media')return send(res,200,view.mediaPage(store.catalog.mediaList(),session));
   if(get&&path==='/profile')return send(res,200,view.profilePage(store.catalog.get('profile','owner'),session,{saved:url.searchParams.get('saved')==='1'}));
   const mediaMatch=path.match(/^\/profile\/media\/(light|dark|resume)$/);
   if(mediaMatch){
    const slot=mediaMatch[1],record=store.catalog.get('profile','owner');
    if(!record)return plain(res,404,'Profile not found');
    if(get){
     const source=slot==='resume'?record.data.resume:record.data.portraits?.[slot];
     const file=source&&store.catalog.mediaBySource(source);
     if(!file)return plain(res,404,'Media not found');
     if(slot==='resume'){
      if(file.mime!=='application/pdf')return plain(res,404,'Not found');
      res.setHeader('Content-Disposition','attachment; filename="resume.pdf"');
      return send(res,200,Buffer.from(file.bytes),'application/pdf');
     }
     try{return send(res,200,file.mime==='image/webp'?Buffer.from(file.bytes):await preparePortrait(Buffer.from(file.bytes)),'image/webp')}catch{return plain(res,422,'Invalid image')}
    }
    if(post){
     if(req.headers.origin!==MANAGE||!equal(req.headers['x-studio-csrf'],session.csrf))return plain(res,403,'Invalid origin or CSRF token');
     let expected;try{expected=revision(req.headers['x-studio-revision'])}catch{return plain(res,400,'Invalid revision')}
     if(expected!==record.revision)return plain(res,409,'Revision conflict');
     if(uploadBusy)return plain(res,429,'Upload already running');
     uploadBusy=true;
     try{
      const bytes=await readUpload(req,slot==='resume'?20*1024*1024:10*1024*1024);
      const processed=slot==='resume'?prepareResume(bytes):await preparePortrait(bytes,url.searchParams.get('crop')||'centre');
      const next=store.catalog.replaceProfileMedia(slot,processed,expected,session.subject);
      return send(res,200,JSON.stringify({revision:next}),'application/json; charset=utf-8');
     }catch(error){return plain(res,error.message==='Revision conflict'?409:400,'Upload rejected')}
     finally{uploadBusy=false}
    }
    return plain(res,405,'Method not allowed');
   }
   if(get&&path==='/projects')return send(res,200,view.projectsPage(orderedProjects(store.catalog),session,{q:(url.searchParams.get('q')||'').slice(0,120),filter:url.searchParams.get('filter')||'active'}));
   const projectMatch=path.match(/^\/projects\/edit\/([a-z0-9]+(?:-[a-z0-9]+)*)(\/cover)?$/);
   const projectKey=projectMatch?.[1],project=projectKey&&store.catalog.get('project',projectKey);
   if(projectMatch&&!project)return plain(res,404,'Project not found');
   if(projectMatch?.[2]){
    if(get){
     const path=project.data.thumbnail;
     const source=typeof path==='string'?(path.startsWith('/uploads/')?path.slice(1):'public'+path):'';
     const file=source&&store.catalog.mediaBySource(source);
     if(!file)return plain(res,404,'Cover not found');
     try{return send(res,200,file.mime==='image/webp'?Buffer.from(file.bytes):await prepareCover(Buffer.from(file.bytes)),'image/webp')}catch{return plain(res,422,'Invalid image')}
    }
    if(post){
     if(req.headers.origin!==MANAGE||!equal(req.headers['x-studio-csrf'],session.csrf))return plain(res,403,'Invalid origin or CSRF token');
     let expected;try{expected=revision(req.headers['x-studio-revision'])}catch{return plain(res,400,'Invalid revision')}
     if(expected!==project.revision||project.status==='archived')return plain(res,409,'Revision conflict');
     if(uploadBusy)return plain(res,429,'Upload already running');uploadBusy=true;
     try{
      const processed=await prepareCover(await readUpload(req,10*1024*1024));
      const next=store.catalog.replaceProjectCover(projectKey,processed,expected,session.subject);
      return send(res,200,JSON.stringify({revision:next}),'application/json; charset=utf-8');
     }catch(error){return plain(res,error.message==='Revision conflict'?409:400,'Upload rejected')}finally{uploadBusy=false}
    }
    return plain(res,405,'Method not allowed');
   }
   if(get&&path==='/projects/new')return send(res,200,view.projectEditor(null,session,{order:orderedProjects(store.catalog).reduce((max,r)=>Math.max(max,r.data.order),-1)+1}));
   if(get&&project)return send(res,200,view.projectEditor(project,session,{saved:url.searchParams.get('saved')==='1'}));
   if(get&&path==='/certificates')return send(res,200,view.certificatesPage(orderedCertificates(store.catalog),session,{q:(url.searchParams.get('q')||'').slice(0,120),filter:url.searchParams.get('filter')||'active',category:(url.searchParams.get('category')||'').slice(0,80)}));
   const certMatch=path.match(/^\/certificates\/edit\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(image|pdf))?$/);
   const certKey=certMatch?.[1],cert=certKey&&store.catalog.get('certificate',certKey);
   if(certMatch&&!cert)return plain(res,404,'Certificate not found');
   if(certMatch?.[2]){
    const slot=certMatch[2];
    if(get){
     const path=cert.data[slot],source=typeof path==='string'?(path.startsWith('/uploads/')?path.slice(1):'public'+path):'';
     const file=source&&store.catalog.mediaBySource(source);
     if(!file)return plain(res,404,'Media not found');
     if(slot==='pdf'){
      if(file.mime!=='application/pdf')return plain(res,404,'Not found');
      res.setHeader('Content-Disposition','attachment; filename="certificate.pdf"');
      return send(res,200,Buffer.from(file.bytes),'application/pdf');
     }
     try{return send(res,200,file.mime==='image/webp'?Buffer.from(file.bytes):await prepareCertificateImage(Buffer.from(file.bytes)),'image/webp')}catch{return plain(res,422,'Invalid image')}
    }
    if(post){
     if(req.headers.origin!==MANAGE||!equal(req.headers['x-studio-csrf'],session.csrf))return plain(res,403,'Invalid origin or CSRF token');
     let expected;try{expected=revision(req.headers['x-studio-revision'])}catch{return plain(res,400,'Invalid revision')}
     if(expected!==cert.revision||cert.status==='archived')return plain(res,409,'Revision conflict');
     if(uploadBusy)return plain(res,429,'Upload already running');uploadBusy=true;
     try{
      const bytes=await readUpload(req,slot==='pdf'?20*1024*1024:10*1024*1024);
      const processed=slot==='pdf'?prepareResume(bytes):await prepareCertificateImage(bytes);
      const next=store.catalog.replaceCertificateMedia(certKey,slot,processed,expected,session.subject);
      return send(res,200,JSON.stringify({revision:next}),'application/json; charset=utf-8');
     }catch(error){return plain(res,error.message==='Revision conflict'?409:400,'Upload rejected')}finally{uploadBusy=false}
    }
    return plain(res,405,'Method not allowed');
   }
   if(get&&path==='/certificates/new')return send(res,200,view.certificateEditor(null,session,{order:orderedCertificates(store.catalog).reduce((max,r)=>Math.max(max,r.data.order),-1)+1}));
   if(get&&cert)return send(res,200,view.certificateEditor(cert,session,{saved:url.searchParams.get('saved')==='1'}));
   if(get&&path==='/articles/analytics')return send(res,200,view.articleAnalytics(store.analytics(new Date(Date.now()-29*86400000).toISOString().slice(0,10)),session));
   if(get&&path==='/articles'){
    const q=(url.searchParams.get('q')||'').slice(0,120).trim(),status=url.searchParams.get('status');
    return send(res,200,view.listing(store.list(),session,{q,status:['draft','published','scheduled'].includes(status)?status:'all'}));
   }
   const match=path.match(/^\/articles\/([1-9][0-9]{0,11})$/);
   const id=match?Number(match[1]):null;
   if(get&&path==='/articles/new')return send(res,200,view.editor({format:'markdown',translation_group:(url.searchParams.get('group')||'').slice(0,100)},session));
   if(get&&id){
    const a=store.find(id);if(!a)return plain(res,404,'Not found');
    const ws=store.workspace(id),requested=url.searchParams.get('version');
    let source=a,notice='';
    if(url.searchParams.get('recover')==='1'&&ws){source={...a,...ws.data,id:a.id,revision:a.revision,status:a.status,published_at:a.published_at,scheduled_at:a.scheduled_at};notice='نسخه ذخیره خودکار بارگذاری شد؛ برای اعمال نهایی ذخیره کن.'}
    if(requested&&/^[1-9][0-9]{0,12}$/.test(requested)){
     const historical=store.version(id,Number(requested));if(!historical)return plain(res,404,'Version not found');
     source={...historical,id:a.id,revision:a.revision,status:a.status,published_at:a.published_at,scheduled_at:a.scheduled_at};notice='نسخه قبلی بارگذاری شد؛ هنوز جایگزین نشده است.';
    }
    if(a.published_at){source.language=a.language;source.slug=a.slug}
    return send(res,200,view.editor(source,session,'',url.searchParams.get('saved')==='1',{history:store.history(id),workspace:ws,assets:store.assetList(id),notice,workspaceToken:url.searchParams.get('recover')==='1'&&!requested?ws?.token||'':''}));
   }
   if(post){
    if(req.headers.origin!==MANAGE)return plain(res,403,'Invalid origin');
    let form;try{form=await formBody(req)}catch(error){return plain(res,[413,415].includes(error.status)?error.status:400,'Invalid request')}
    if(!equal(form.get('csrf'),session.csrf))return plain(res,403,'Invalid CSRF token');
    if(path==='/articles/render'){
     try{
      const body=form.get('body')||'',format=form.get('format'),raw=form.get('article_id');
      if(body.length>60000||!['plain','markdown','html'].includes(format)||raw&&(!/^[1-9][0-9]{0,11}$/.test(raw)||!store.find(Number(raw))))return plain(res,400,'Invalid content');
      return send(res,200,JSON.stringify({html:articleHTML({body,format,id:raw?Number(raw):undefined})}),'application/json; charset=utf-8');
     }catch{return plain(res,400,'Invalid content')}
    }
    const workspaceMatch=path.match(/^\/articles\/([1-9][0-9]{0,11})\/(autosave|discard|workspace)$/);
    if(workspaceMatch){
     try{
      const id=Number(workspaceMatch[1]),expected=revision(form.get('revision'));
      if(workspaceMatch[2]==='discard'){store.discardWorkspace(id,expected,form.get('workspace_token')||'');return redirect(res,'/articles/'+id)}
      const token=store.saveWorkspace(id,editorialInput(form,{preview:true}),expected,form.get('workspace_token')||'');
      if(workspaceMatch[2]==='workspace')return redirect(res,'/articles/'+id+'?recover=1');
      return send(res,200,JSON.stringify({saved:true,token}),'application/json; charset=utf-8');
     }catch(error){return plain(res,['Revision conflict','Workspace conflict'].includes(error.message)?409:400,'Autosave rejected')}
    }
    if(path==='/articles/preview'){
     try{const a=editorialInput(form,{preview:true}),raw=form.get('article_id');
      if(raw&&(!/^[1-9][0-9]{0,11}$/.test(raw)||!store.find(Number(raw))))return plain(res,404,'Not found');
      return send(res,200,view.articlePreview({...a,id:raw?Number(raw):undefined}));
     }catch{return plain(res,400,'Preview requires valid article fields')}
    }
    if(path==='/certificates/new'||cert){
     const action=form.get('action')||'save';
     try{
      if(!['save','archive','restore','up','down','remove-image','remove-pdf'].includes(action)||(!cert&&action!=='save'))throw Error('Invalid action');
      const expected=cert?revision(form.get('revision')):0;
      if(cert&&cert.revision!==expected)throw Error('Revision conflict');
      if(action==='restore'||action==='archive'){
       if((action==='restore')!==(cert.status==='archived'))throw Error('Invalid transition');
       store.catalog.save('certificate',certKey,cert.data,action==='archive'?'archived':'draft',expected,session.subject);
       return redirect(res,'/certificates');
      }
      if(cert?.status==='archived')throw Error('Archived');
      if(action==='up'||action==='down'){store.catalog.moveCertificate(certKey,action,expected,session.subject);return redirect(res,'/certificates')}
      if(action.startsWith('remove-')){
       const data={...cert.data};delete data[action.slice(7)];
       store.catalog.save('certificate',certKey,data,'draft',expected,session.subject);
       return redirect(res,'/certificates/edit/'+certKey+'?saved=1');
      }
      const data=certificateInput(form,cert?.data);
      store.catalog.save('certificate',data.slug,data,'draft',expected,session.subject);
      return redirect(res,'/certificates/edit/'+data.slug+'?saved=1');
     }catch(error){
      const conflict=error.message==='Revision conflict';
      return send(res,conflict?409:400,view.certificateEditor(cert,session,{error:conflict?'نسخه جدیدتری وجود دارد یا شناسه تکراری است.':'اطلاعات یا عملیات معتبر نیست.',input:!conflict&&action==='save'?Object.fromEntries(form):null}));
     }
    }
    if(path==='/projects/new'||project){
     const action=form.get('action')||'save';
     try{
      if(!['save','archive','restore','feature','up','down'].includes(action))throw Error('Invalid action');
      if(!project&&action!=='save')throw Error('Invalid action');
      const expected=project?revision(form.get('revision')):0;
      if(project&&project.revision!==expected)throw Error('Revision conflict');
      if(action==='up'||action==='down'){store.catalog.moveProject(projectKey,action,expected,session.subject);return redirect(res,'/projects')}
      if(action==='archive'||action==='restore'||action==='feature'){
       if(action==='feature'&&project.status==='archived')throw Error('Archived');
       const data={...project.data,...(action==='feature'?{featured:!project.data.featured}:{})};
       store.catalog.save('project',projectKey,data,action==='archive'?'archived':'draft',expected,session.subject);
       return redirect(res,'/projects');
      }
      if(project?.status==='archived')throw Error('Archived');
      const data=projectInput(form,project?.data);
      store.catalog.save('project',data.slug,data,'draft',expected,session.subject);
      return redirect(res,'/projects/edit/'+data.slug+'?saved=1');
     }catch(error){
      return send(res,error.message==='Revision conflict'?409:400,view.projectEditor(project,session,{error:error.message==='Revision conflict'?'نسخه جدیدتری وجود دارد یا شناسه تکراری است. صفحه را بررسی کن.':'اطلاعات یا عملیات معتبر نیست.',input:action==='save'?Object.fromEntries(form):null}));
     }
    }
    if(path==='/portfolio'){
     if(form.get('confirm')!=='1')return plain(res,400,'Explicit approval required');
     const action=form.get('action')||'approve';
     if(!['approve','publish','schedule'].includes(action))return plain(res,400,'Invalid publication action');
     if(action!=='approve'&&config.publicationEnabled!==true)return plain(res,503,'Publication worker is not enabled');
     let scheduledAt=null;
     if(action!=='approve'){
      let current;try{current=store.portfolio.current()}catch{return plain(res,409,'Content unavailable')}
      if(current.digest!==form.get('digest'))return plain(res,409,'Content changed; review again');
      if(publicationIssues(current.payload).length)return redirect(res,'/portfolio?problem=validation');
      if(action==='schedule'){
       try{scheduledAt=parsePublicationTime(form.get('scheduled_utc')||'');if(!scheduledAt)throw Error('Missing schedule')}
       catch{return redirect(res,'/portfolio?problem=schedule')}
      }
     }
     let id;
     try{id=store.portfolio.approve(form.get('digest'),session.subject)}
     catch{return plain(res,409,'Content changed or import incomplete; review again')}
     if(action==='approve')return redirect(res,'/portfolio?approved='+id);
     try{const job=store.publication.enqueue(id,form.get('digest'),config.publicationCommit,session.subject,scheduledAt);return redirect(res,'/portfolio?queued='+job.id)}
     catch{return redirect(res,'/portfolio?approved='+id+'&problem=queue')}
    }
    if(path==='/portfolio/recover'){
     if(config.publicationEnabled!==true)return plain(res,503,'Publication worker is not enabled');
     const raw=form.get('job');
     if(form.get('confirm')!=='1'||!/^[1-9][0-9]{0,11}$/.test(raw||''))return plain(res,400,'Explicit recovery approval required');
     try{store.publication.requestRecovery(Number(raw),session.subject);return redirect(res,'/portfolio')}
     catch{return plain(res,409,'Recovery requires all three recorded baselines')}
    }
    if(path==='/portfolio/restore'){
     if(config.publicationEnabled!==true)return plain(res,503,'Publication worker is not enabled');
     const raw=form.get('release');
     if(form.get('confirm')!=='1'||!/^[1-9][0-9]{0,11}$/.test(raw||''))return plain(res,400,'Explicit restore approval required');
     try{
      const release=store.portfolio.get(Number(raw));
      if(!release||release.digest!==form.get('digest'))return plain(res,409,'Approved release mismatch');
      if(publicationIssues(release.payload).length)return redirect(res,'/portfolio?problem=restore-validation');
      const job=store.publication.enqueue(release.id,release.digest,config.publicationCommit,session.subject);
      return redirect(res,'/portfolio?queued='+job.id);
     }catch{return redirect(res,'/portfolio?problem=queue')}
    }
    if(path==='/portfolio/cancel'){
     const id=form.get('job');
     if(!/^[1-9][0-9]{0,11}$/.test(id||''))return plain(res,400,'Invalid job');
     try{store.publication.cancel(Number(id));return redirect(res,'/portfolio')}
     catch{return plain(res,409,'Only queued jobs may be cancelled')}
    }
    if(path==='/profile'){
     const old=store.catalog.get('profile','owner');
     if(!old)return plain(res,404,'Profile not found');
     let data;
     try{
      data=profileInput(form,old.data);
      store.catalog.save('profile','owner',data,'draft',revision(form.get('revision')),session.subject);
      return redirect(res,'/profile?saved=1');
     }catch(error){
      const conflict=error.message==='Revision conflict';
      return send(res,conflict?409:400,view.profilePage(old,session,{error:conflict?'نسخه جدیدتری ذخیره شده است. صفحه را تازه‌سازی کن و تغییرات را دوباره اعمال کن.':'اطلاعات معتبر نیست؛ مقادیر را بررسی کن.',input:conflict?null:data||Object.fromEntries(form)}));
     }
    }
    if(path==='/logout'){store.logout(sessionId);res.setHeader('Set-Cookie',cookie(SESSION,'',0));return redirect(res,'/')}
    if(path==='/articles/new'||id){
     if(id&&!store.find(id))return plain(res,404,'Not found');
     try{const saved=store.save(editorialInput(form),id,id?revision(form.get('revision')):undefined,session.subject,id?(form.get('workspace_token')||''):undefined);return redirect(res,'/articles/'+saved+'?saved=1')}
     catch(error){const old=id?store.find(id):null,conflict=['Revision conflict','Workspace conflict'].includes(error.message);
      return send(res,conflict?409:400,view.editor({...old,...Object.fromEntries(form),id,revision:conflict?Number(form.get('revision')):old?.revision,published_at:old?.published_at,status:old?.status||'draft'},session,conflict?'تغییر هم‌زمان شناسایی شد؛ متن ارسال‌شده حفظ شده است. آن را کپی کن و نسخه جدید را در زبانه دیگری بررسی کن.':'ذخیره انجام نشد؛ اطلاعات، تاریخ، شناسه و رسانه‌ها را بررسی کن.',false,{history:id?store.history(id):[],assets:id?store.assetList(id):[],workspace:id?store.workspace(id):null,workspaceToken:form.get('workspace_token')||''}));
     }
    }
   }
   return plain(res,404,'Not found');
  }catch(error){if(!res.headersSent)plain(res,[413,415].includes(error.status)?error.status:500,'Request failed');else res.end()}
 });
 server.maxConnections=128;server.maxRequestsPerSocket=100;
 return server;
}
if(process.argv[1]&&import.meta.url===new URL('file:'+process.argv[1]).href){
 process.umask(0o077);
 const config=configuration();mkdirSync(dirname(config.db),{recursive:true,mode:0o700});
 const store=openStore(config.db);store.bindIdentity(config);const server=createStudio(config,store);
 let lastPrune=0;const scheduler=setInterval(()=>{try{store.publishDue();store.clean();if(Date.now()-lastPrune>=86400000){store.pruneViews(new Date(Date.now()-90*86400000).toISOString().slice(0,10));lastPrune=Date.now()}}catch{console.error('Studio maintenance failed')}},15000);scheduler.unref();
 server.listen(config.port,'0.0.0.0',()=>console.log('Studio listening'));
 let stopping=false;const stop=()=>{if(stopping)return;stopping=true;clearInterval(scheduler);server.close(()=>{store.close();process.exit(0)});setTimeout(()=>{server.closeAllConnections()},10000).unref()};
 process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
