import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parseHTML, DOMParser} from 'linkedom';
import sharp from 'sharp';

const sites={en:'https://kiankhayat.me',de:'https://de.kiankhayat.me',fa:'https://fa.kiankhayat.me'};
const projects=fs.readdirSync('src/content/projects').filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(`src/content/projects/${f}`,'utf8'))).sort((a,b)=>a.order-b.order);
const articles=fs.readdirSync('src/content/articles').filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(`src/content/articles/${f}`,'utf8'))).filter(a=>!a.draft).sort((a,b)=>a.order-b.order);
const certificates=fs.readdirSync('src/content/certificates').filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(`src/content/certificates/${f}`,'utf8'))).sort((a,b)=>a.order-b.order||a.slug.localeCompare(b.slug));
const paths=['/','/work/','/certificates/','/articles/','/contact/','/privacy/',...certificates.map(c=>`/certificates/${c.slug}/`),...projects.map(project=>`/work/${project.slug}/`),...articles.map(article=>`/articles/${article.slug}/`)];
const studio=JSON.parse(fs.readFileSync('src/data/studio-public.json','utf8'));
const migrated=article=>{const target=studio.active&&article&&studio.legacyRedirects?.[article.slug];return target?'https://blog.kiankhayat.me/'+encodeURIComponent(target.language)+'/'+encodeURIComponent(target.slug)+'/':undefined};
const dictionaries=JSON.parse(fs.readFileSync('src/data/translations.json','utf8'));
const read=(lang,file)=>fs.readFileSync(`dist/${lang}/${file}`,'utf8');
const doc=(lang,path)=>parseHTML(read(lang,path==='/'?'index.html':path.slice(1)+'index.html')).document;
const normalize=s=>s.replace(/\s+/g,' ').trim();
const display=s=>s.replaceAll('کیان خیاط','Kian Khayat').replaceAll('کیان','Kian');
const textNodes=root=>{
  const result=[];
  const visit=node=>{for(const child of node.childNodes){
    if(child.nodeType===3 && normalize(child.textContent))result.push(normalize(child.textContent));
    else if(child.nodeType===1 && !child.matches('script,style,[data-no-translate]'))visit(child);
  }};
  visit(root);return result;
};
let pages=0,translatedNodes=0,collectionFields=0;
for(const [lang,origin] of Object.entries(sites)) {
  const titles=new Set();
  for(const path of paths) {
    const article=articles.find(a=>path===`/articles/${a.slug}/`);
    const document=doc(lang,path),canonical=migrated(article)??((article?(sites[(article.language||'en').split('-')[0]]||sites.en):origin)+path);
    assert.equal(document.documentElement.lang,lang);
    assert.equal(document.documentElement.dir,lang==='fa'?'rtl':'ltr');
    assert.equal(document.querySelectorAll('h1').length,1);
    assert.equal(document.querySelector('link[rel="canonical"]').href,canonical);
    assert.equal(document.querySelectorAll('link[hreflang]').length,article?0:4);
    if(!article)for(const [alternate,base] of Object.entries({...sites,'x-default':sites.en}))assert.equal(document.querySelector(`link[hreflang="${alternate}"]`).href,base+path);
    for(const [alternate,base] of Object.entries(sites))assert.equal(document.querySelector(`a[data-lang="${alternate}"]`).href,base+path);
    assert.equal(document.querySelector('meta[property="og:url"]').content,canonical);
    assert.equal(document.querySelector('meta[property="og:title"]').content,document.title);
    assert.equal(document.querySelector('meta[name="twitter:description"]').content,document.querySelector('meta[name="description"]').content);
    assert(!titles.has(document.title));titles.add(document.title);
    if(lang==='fa'&&!article&&!path.startsWith('/certificates/')||lang==='fa'&&path==='/certificates/')for(const el of document.querySelectorAll('title,meta[name="description"],meta[property="og:title"],meta[property="og:description"],meta[property="og:site_name"],meta[name="twitter:title"],meta[name="twitter:description"]'))assert(!/[a-z]/i.test(el.content||el.textContent),'Persian metadata contains Latin text: '+lang+path+' '+(el.getAttribute('name')||el.getAttribute('property')||el.tagName));
    const graph=JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
    assert.equal(graph.find(node=>node['@type']==='WebSite').inLanguage,lang);
    const page=graph.find(node=>['WebPage','ContactPage','ProfilePage'].includes(node['@type']));
    if(path==='/'){
      assert.equal(page.mainEntity['@id'],'https://kiankhayat.me/#person');
      assert.equal(document.querySelector('meta[property="og:image"]').content,origin+'/social/home-v2.png');
      assert(document.querySelector('meta[property="og:description"]').content.length<120);
    }
    const image=document.querySelector('meta[property="og:image"]').content;
    assert.match(image,/^https:\/\/(?:[a-z]+\.)?kiankhayat\.me\/social\/[a-z0-9-]+\.png$/);
    assert.equal(document.querySelector('meta[name="twitter:image"]').content,image);
    assert.equal(document.querySelector('meta[property="og:image:width"]').content,'1200');
    assert.equal(document.querySelector('meta[property="og:image:height"]').content,'630');
    const asset=new URL(image).pathname.slice(1);
    const info=await sharp(`dist/${lang}/${asset}`).metadata();assert.equal(info.width,1200);assert.equal(info.height,630);assert.equal(info.format,'png');
    assert(document.querySelector('link[rel="icon"][sizes="96x96"][href="/favicon-96x96.png?v=2"]'));
    assert(document.querySelector('link[rel="icon"][href="/favicon-site.svg"]'));
    assert(document.querySelector('.nav-logo img[src="/favicon.svg"]'));
    assert.equal(page.url,canonical);assert.equal(page.inLanguage,article?.language||lang);
    if(lang!=='en') {
      const original=textNodes(doc('en',path).body), translated=textNodes(document.body);
      assert.equal(translated.length,original.length,`${lang}${path}: text-node count`);
      original.forEach((text,index)=>{
        const expected=dictionaries[lang][text]??text;
        assert.equal(translated[index],lang==='fa'?display(expected):expected,`${lang}${path}: ${text}`);
        translatedNodes++;
      });
    }
    for(const [selector,collection,field] of [['.project-title','projects','title'],['.article-title','articles','title'],['.cert-name','certificates','name']]) {
      const entries=fs.readdirSync(`src/content/${collection}`).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(`src/content/${collection}/${f}`,'utf8'))).filter(item=>collection!=='articles'||!item.draft).sort((a,b)=>a.order-b.order);
      const elements=[...document.querySelectorAll(selector)];
      if(elements.length)assert.equal(elements.length,entries.length);
      elements.forEach((element,index)=>{
        const entry=collection==='certificates'?entries.find(item=>item.slug===element.closest('[data-cert]').dataset.cert):entries[index];
        const expected=collection==='articles'?entry[field]:entry.translations?.[lang]?.[field]??entry[field];
        assert.equal(element.textContent,lang==='fa'&&collection!=='articles'?display(expected):expected);collectionFields++;
      });
    }
    pages++;
  }
  const sitemap=new DOMParser().parseFromString(read(lang,'sitemap.xml'),'text/xml');
  const sitemapPaths=paths.filter(path=>{const article=articles.find(a=>path===`/articles/${a.slug}/`);return !article||(!migrated(article)&&(sites[(article.language||'en').split('-')[0]]||sites.en)===origin)});
  assert.deepEqual([...sitemap.querySelectorAll('loc')].map(el=>el.textContent),sitemapPaths.map(path=>origin+path));
  for(const [index,url] of [...sitemap.querySelectorAll('url')].entries()) {
    assert.equal(url.getElementsByTagName('xhtml:link').length,articles.some(a=>sitemapPaths[index]===`/articles/${a.slug}/`)?0:4);
    for(const link of url.getElementsByTagName('xhtml:link'))assert.equal(link.getAttribute('href'),(sites[link.getAttribute('hreflang')]??sites.en)+sitemapPaths[index]);
  }
  assert(read(lang,'robots.txt').includes(`Sitemap: ${origin}/sitemap.xml`));
  assert.equal(read(lang,'CNAME').trim(),new URL(origin).hostname);
  const manifest=JSON.parse(read(lang,'site.webmanifest'));assert.equal(manifest.lang,lang);
  assert(manifest.icons.some(i=>i.purpose==='maskable'&&i.sizes==='512x512'));
  for(const [file,size] of [['favicon-48x48.png',48],['favicon-96x96.png',96],['apple-touch-icon.png',180],['icon-192.png',192],['icon-512.png',512],['icon-maskable-512.png',512]]){const info=await sharp(`dist/${lang}/${file}`).metadata();assert.equal(info.width,size,file);assert.equal(info.height,size,file);}
  const ico=fs.readFileSync(`dist/${lang}/favicon.ico`);assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),3);for(let i=0;i<3;i++){const p=6+i*16;assert.equal(ico[p],[16,32,48][i]);assert.equal(ico[p+1],ico[p]);const start=ico.readUInt32LE(p+12),size=ico.readUInt32LE(p+8);const info=await sharp(ico.subarray(start,start+size)).metadata();assert.equal(info.width,ico[p]);assert.equal(info.height,ico[p]);}
  const error=parseHTML(read(lang,'404.html')).document;
  assert(error.querySelector('meta[name="robots"]').content.includes('noindex'));
  assert.equal(error.querySelectorAll('link[hreflang],link[rel="canonical"]').length,0);
  assert.equal(error.documentElement.lang,lang);
}
const report={passed:true,pages,translatedNodes,collectionFields,checks:['static translations','single H1','canonical article language or self-canonical page','reciprocal hreflang and x-default','localized social metadata','Persian site metadata; original-language article metadata','structured data','language navigation','per-language sitemap, robots, CNAME and manifest','noindex 404']};
fs.mkdirSync('docs/phase9',{recursive:true});fs.writeFileSync('docs/phase9/seo.json',JSON.stringify(report,null,2)+'\n');
console.log(report);
