// Produce an operator-reviewed Nginx server-context include; not a public asset.
const slugPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function legacyRedirects(publicData){
 const entries=[];
 if(!publicData.active)return entries;
 for(const [slug,target] of Object.entries(publicData.legacyRedirects||{})){
  if(!slugPattern.test(slug)||slug.length>100||target.slug!==slug||typeof target.language!=='string'||!/^[A-Za-z0-9-]{1,35}$/.test(target.language)||Intl.getCanonicalLocales(target.language)[0]!==target.language||!publicData.articles.some(a=>a.slug===slug&&a.language===target.language))throw Error('Invalid legacy redirect');
  entries.push({old:'/articles/'+slug+'/',target:'https://blog.kiankhayat.me/'+target.language+'/'+slug+'/'});
 }
 return entries.sort((a,b)=>a.old.localeCompare(b.old));
}
export function nginxRedirects(entries){
 return '# Generated from approved published article mappings. Verify each target immediately before enabling.\n'+entries.map(r=>{
  if(!/^\/articles\/[a-z0-9-]+\/$/.test(r.old)||!/^https:\/\/blog\.kiankhayat\.me\/[A-Za-z0-9-]+\/[a-z0-9-]+\/$/.test(r.target))throw Error('Unsafe redirect');
  return 'location = '+r.old+' { return 301 '+r.target+'; }\nlocation = '+r.old.slice(0,-1)+' { return 301 '+r.target+'; }\n';
 }).join('');
}
