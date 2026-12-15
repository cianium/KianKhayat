// CI-only synthetic release, never deploy this output.
import {openStore} from './store.mjs';
import {collectLegacy} from './import-legacy.mjs';
import {exportPortfolio} from './portfolio-export.mjs';
import {projectInput} from './projects.mjs';
import {importLegacyArticles} from './blog-migration.mjs';
import sharp from 'sharp';
const out=process.argv[2];if(!out)throw Error('Provide new fixture directory');
const store=openStore(':memory:');
try{
 // Simulate an originally published legacy URL independently of today's drafts.
 const {records,media}=collectLegacy(new URL('../',import.meta.url).pathname);
 const original=records.find(r=>r.key==='learning-german-as-a-developer-a-systems-approach');
 original.data.draft=false;
 original.raw=Buffer.from(JSON.stringify(original.data));
 store.catalog.importBatch(records,media);
 const p=store.catalog.get('profile','owner');
 store.catalog.save('profile','owner',{...p.data,bio:{en:'Approved Studio biography',de:'Freigegebene Studio-Biografie',fa:'زندگی‌نامه تأییدشده'}},'draft',p.revision,'ci');
 const profile=store.catalog.get('profile','owner');
 const img=await sharp({create:{width:64,height:64,channels:3,background:'#557755'}}).webp().toBuffer();
 store.catalog.replaceProfileMedia('light',img,profile.revision,'ci');
 const archived=store.catalog.get('project','nightwalker-hub');
 store.catalog.save('project',archived.key,archived.data,'archived',archived.revision,'ci');
 // Exercise owner-approved link and label edits for an existing verified project.
 const personal=store.catalog.get('project','personal-hq'),form=new URLSearchParams();
 for(const k of ['title','summary','documentation','status','order','emoji','colorA','colorB','githubUrl','liveUrl'])form.set(k,String(personal.data[k]??''));
 form.set('tags',personal.data.tags.join(', '));form.set('featured',personal.data.featured?'1':'0');
 form.set('liveUrl','https://example.com/approved-demo');form.set('demoLabel','Approved Demo');
 const edited=projectInput(form,personal.data);
 store.catalog.save('project',personal.key,edited,'draft',personal.revision,'ci');
 const key='studio-fixture-project',data={slug:key,order:99,featured:true,title:'Studio fixture project',summary:'Synthetic release integration project',shortSummary:'Synthetic short card',frameworks:['Astro'],tags:['Astro'],status:'Planned',emoji:'🌐',colorA:'#DDB967',colorB:'#B08940',links:[],translations:{de:{title:'Studio-Testprojekt',summary:'Synthetisches Testprojekt',tags:['Astro'],status:'Geplant',links:[]},fa:{title:'پروژه آزمایشی استودیو',summary:'پروژه آزمایشی انتشار',tags:['Astro'],status:'برنامه‌ریزی شده',links:[]}}};
 store.catalog.save('project',key,data,'draft',0,'ci');
 store.catalog.replaceProjectCover(key,img,1,'ci');
 const cert='studio-fixture-diploma';
 store.catalog.save('certificate',cert,{slug:cert,order:99,name:'Studio fixture diploma',issuer:'Synthetic issuer',date:'Jan 2026',category:'studio',description:'Synthetic document',emoji:'🎓',translations:{de:{name:'Testzertifikat',issuer:'Testinstitut',date:'Jan. 2026',description:'Synthetisches Dokument',category:'studio'},fa:{name:'مدرک آزمایشی',issuer:'مؤسسه آزمایشی',date:'ژانویه ۲۰۲۶',description:'مدرک آزمایشی',category:'studio'}}},'draft',0,'ci');
 store.catalog.replaceCertificateMedia(cert,'image',img,1,'ci');
 const publicId=store.save({language:'en',slug:'public-studio-fixture',title:'Studio published fixture',summary:'Public integration summary',body:'Published article body',status:'draft'});
 const publicCover=store.addAsset(publicId,img,store.find(publicId).revision,'image/webp');
 const publicArticle=store.find(publicId);
 store.save({...publicArticle,cover:publicCover,cover_alt:'Published fixture cover',status:'published'},publicId,publicArticle.revision,'ci');
 store.save({language:'en',slug:'private-studio-fixture',title:'Private fixture',summary:'PRIVATE_FIXTURE_SECRET',body:'Private integration body',status:'draft'});
 await importLegacyArticles(store);
 const legacy=store.list().find(a=>a.slug==='learning-german-as-a-developer-a-systems-approach'&&a.language==='en');
 store.save({...store.find(legacy.id),status:'published'},legacy.id,legacy.revision,'ci');
 const id=store.portfolio.approve(store.portfolio.current().digest,'ci');
 console.log(await exportPortfolio(store,id,out));
}finally{store.close()}
