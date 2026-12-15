import http from 'node:http';
const checks=process.argv.includes('--full')?[
 ['manage.kiankhayat.me','/healthz',200],
 ['manage.kiankhayat.me','/',401],
 ['blog.kiankhayat.me','/',302],
 ['blog.kiankhayat.me','/journal/',200],
 ['blog.kiankhayat.me','/public/articles.json',200],
 ['blog.kiankhayat.me','/portfolio-chrome.css',200],
 ['blog.kiankhayat.me','/blog-chrome.css',200],
 ['blog.kiankhayat.me','/favicon.svg',200],
 ['manage.kiankhayat.me','/favicon.svg',200],
 ['blog.kiankhayat.me','/sitemap.xml',200],
 ['blog.kiankhayat.me','/portfolio',404],
 ['unknown.invalid','/',421]
]:[['manage.kiankhayat.me','/healthz',200]];
let failed=false;
for(const [host,path,expected] of checks){
 try{
  const result=await new Promise((resolve,reject)=>{
   const req=http.get({hostname:'127.0.0.1',port:Number(process.env.PORT||8080),path,headers:{Host:host,Connection:'close'},timeout:4000},res=>{
    res.resume();res.on('end',()=>resolve(res.statusCode));res.on('error',reject);
   });req.on('timeout',()=>req.destroy(Error('Probe timed out')));req.on('error',reject);
  });
  if(result!==expected){console.error('Probe failed: '+host+path+' expected '+expected+' got '+result);failed=true}
  else if(process.argv.includes('--full'))console.log('PASS '+host+path+' '+result);
 }catch(e){console.error('Probe failed: '+host+path+' '+e.message);failed=true}
}
if(process.getuid?.()===0){console.error('Refusing root runtime');failed=true}
process.exitCode=failed?1:0;
