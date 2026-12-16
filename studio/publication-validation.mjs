// Match the current Persian project metadata rules without changing public copy.
// This is an early check, not a substitute for the full Astro/SEO build checks.
export function projectSeoIssues(project){
 const fa=project.translations?.fa||{};
 const title=fa.seoTitle??fa.title??project.title;
 const description=fa.seoDescription??('معرفی، فناوری‌ها، مستندات و پیوندهای پروژهٔ '+title+' از کیان خیاط.');
 const issues=[];
 if(typeof title!=='string'||!title.trim()||/[a-z]/i.test(title))issues.push({field:'seoTitle_fa',message:'عنوان سئو فارسی باید بدون حروف لاتین باشد.'});
 if(typeof description!=='string'||!description.trim()||/[a-z]/i.test(description))issues.push({field:'seoDescription_fa',message:'توضیح سئو فارسی باید بدون حروف لاتین باشد.'});
 return issues;
}
export function publicationIssues(payload){
 const issues=[];
 for(const record of payload.projects||[]){
  for(const issue of projectSeoIssues(record.data))issues.push({...issue,slug:record.key});
 }
 const titles=new Map();
 for(const record of payload.projects||[]){
  const d=record.data,fa=d.translations?.fa||{};
  for(const [language,title] of [['fa',fa.seoTitle??fa.title??d.title],['en',d.seoTitle??d.title],['de',d.translations?.de?.seoTitle??d.translations?.de?.title??d.title]]){
   const key=language+':'+title;
   if(titles.has(key))issues.push({slug:record.key,field:'seoTitle'+(language==='en'?'':'_'+language),message:'عنوان سئو این زبان با پروژه دیگری تکراری است.'});
   titles.set(key,record.key);
  }
 }
 return issues;
}
export function parsePublicationTime(value,now=Date.now()){
 if(value===undefined||value===null||value==='')return null;
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(value))throw Error('Use an exact UTC date and time');
 const n=Date.parse(value);
 if(!Number.isFinite(n)||new Date(n).toISOString()!==value||n<=now||n>now+90*86400000)throw Error('Schedule must be within the next 90 days');
 return value;
}
