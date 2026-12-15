import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import sharp from 'sharp';
import {openStore} from './store.mjs';
import {createStudio} from './server.mjs';
import {prepareVideo,sendMedia} from './video.mjs';
import {articleHTML,referencedAssets} from './article-format.mjs';
import {articleImage} from './blog-seo.mjs';
const a={language:'en',slug:'video-article',title:'Video article',summary:'Description',body:'Body',format:'html',status:'draft'};
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'studio-mp4-test-'));
 try{const p=join(dir,'fixture.mp4');execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','color=c=black:s=64x64:d=0.5','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',p],{timeout:15000});return readFileSync(p)}finally{rmSync(dir,{recursive:true,force:true})}
}
test('real H264 MP4 validation; reject malformed and unsupported video inputs',async()=>{
 const bytes=fixture();assert.deepEqual(await prepareVideo(bytes),bytes);
 await assert.rejects(()=>prepareVideo(Buffer.from('not a video')));
 await assert.rejects(()=>prepareVideo(bytes.subarray(0,bytes.length-4)));
});
test('published-only media, valid video byte ranges, separate covers, featured and private analytics',async()=>{
 const db=openStore(':memory:');db.pin('owner');const session=db.login('owner'),csrf=db.session(session).csrf;
 const id=db.save(a),draft=db.save({...a,slug:'private-only',title:'PRIVATE ONLY',featured:1});
 const server=createStudio({owner:'owner@gmail.com',subject:''},db);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const request=(path,{host='blog.kiankhayat.me',method='GET',headers={},body}={})=>new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host,...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))});req.on('error',reject);req.end(body)
 });
 try{
  const bytes=fixture(),auth={Cookie:'__Host-studio-session='+session},upload=await request('/articles/'+id+'/assets?type=video',{host:'manage.kiankhayat.me',method:'POST',headers:{...auth,Origin:'https://manage.kiankhayat.me','X-Studio-CSRF':csrf,'X-Studio-Revision':'1','Content-Type':'application/octet-stream'},body:bytes});
  assert.equal(upload.status,200,upload.body.toString());const mp4=JSON.parse(upload.body).path;
  const image=async color=>sharp({create:{width:40,height:30,channels:3,background:color}}).webp().toBuffer();
  const cover=db.addAsset(id,await image('#445566'),1),mobile=db.addAsset(id,await image('#556677'),1),social=db.addAsset(id,await image('#667788'),1),privateImage=db.addAsset(id,await image('#778899'),1);
  assert.equal((await request(mp4)).status,404);
  assert.equal((await request(mp4,{host:'manage.kiankhayat.me'})).status,401);
  assert.equal((await request(mp4,{host:'manage.kiankhayat.me',headers:auth})).status,200);
  const data={...a,status:'published',featured:1,cover,cover_alt:'Poster',cover_mobile:mobile,cover_social:social,cover_social_alt:'Share image',cover_video:mp4,cover_video_label:'Demonstration',body:'<p>Text</p><video src="'+mp4+'" autoplay onerror="evil()" aria-label="Demo"></video><video src="https://evil.example/x.mp4"></video>'};
  db.save(data,id,1,'owner');
  assert.equal(articleImage(db.find(id)),'https://blog.kiankhayat.me'+social);
  const html=articleHTML(db.find(id));assert.match(html,/<video/);assert.doesNotMatch(html,/evil|autoplay/);
  assert.ok(referencedAssets(db.find(id)).has(mp4));assert.ok(referencedAssets(db.find(id)).has(social));
  const detail=await request('/en/video-article/');assert.equal(detail.status,200);assert.match(detail.body.toString(),/poster=/);assert.match(detail.body.toString(),new RegExp(social.replace(/[.*+?^$()|[\]\\]/g,'\\$&')));
  assert.equal((await request(privateImage)).status,404);
  assert.equal((await request(social)).status,200);assert.equal((await request(mobile)).status,200);
  const range=await request(mp4,{headers:{Range:'bytes=0-31'}});assert.equal(range.status,206);assert.equal(range.headers['content-type'],'video/mp4');assert.equal(range.headers['content-range'],'bytes 0-31/'+bytes.length);assert.deepEqual(range.body,bytes.subarray(0,32));
  assert.equal((await request(mp4,{headers:{Range:'bytes=999999999-'}})).status,416);
  assert.equal((await request(mp4,{headers:{Range:'bytes=0-1,4-5'}})).status,416);
  const head=await request(mp4,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.body.length,0);
  const root=await request('/');assert.equal(root.status,302);assert.equal(root.headers.location,'https://kiankhayat.me/articles/');
  const home=await request('/journal/');assert.equal(home.status,200);assert.match(home.body.toString(),/journal-featured/);assert.match(home.body.toString(),/picture/);assert.doesNotMatch(home.body.toString(),/PRIVATE ONLY/);
  const saved=await request('/saved/');assert.match(saved.body.toString(),/data-saved-library/);assert.doesNotMatch(saved.body.toString(),/PRIVATE ONLY/);assert.match(saved.body.toString(),/noindex,follow/);
  await request('/en/video-article/',{headers:{'User-Agent':'ExampleCrawler'}});
  const counts=db.analytics('2000-01-01');assert.equal(counts.articles[0].views,1);
  assert.equal((await request('/articles/analytics',{host:'manage.kiankhayat.me'})).status,401);
  assert.equal((await request('/articles/analytics',{host:'manage.kiankhayat.me',headers:auth})).status,200);
  assert.equal((await request('/articles/analytics')).status,404);
  db.save({...db.find(id),status:'draft'},id,2,'owner');assert.equal((await request(mp4,{headers:{Range:'bytes=0-31'}})).status,404);assert.equal((await request(social)).status,404);
  assert.equal(db.find(draft).status,'draft');
 }finally{await new Promise(r=>server.close(r));db.close()}
});

test('range and HEAD read only the required data after authorization',()=>{
 const reads=[],bytes=Buffer.alloc(1024,65),file={mime:'video/mp4',size:bytes.length,read:(start,length)=>{reads.push([start,length]);return bytes.subarray(start,start+length)}};
 const run=(method,range)=>{const response={writeHead(status,headers){this.status=status;this.headers=headers},end(data){this.body=data}};assert.equal(sendMedia({method,headers:range?{range}:{}},response,file,'mp4'),true);return response};
 assert.equal(run('HEAD').status,200);assert.deepEqual(reads,[]);
 assert.equal(run('GET','bytes=10-19').body.length,10);assert.deepEqual(reads,[[10,10]]);
 assert.equal(run('GET','bytes=-5').body.length,5);assert.deepEqual(reads.at(-1),[1019,5]);
 assert.equal(run('GET','bytes=2048-').status,416);assert.equal(reads.length,2);
 assert.equal(run('HEAD','bytes=0-31').status,206);assert.equal(reads.length,2);
});

test('Markdown inline MP4 keeps accessible labels and isolates other articles',()=>{
 const path='/article-media/13/'+'a'.repeat(64)+'.mp4';
 const post={id:13,format:'markdown',body:'قبل\n\n![دمو]('+path+')\n\nبعد'};
 assert.match(articleHTML(post),/قبل[\s\S]*<video [^>]*aria-label="دمو"[\s\S]*بعد/);
 assert.ok(referencedAssets(post).has(path));
 assert.doesNotMatch(articleHTML({...post,id:14}),/<video/);
});
