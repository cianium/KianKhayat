export const socialSections=['home','work','certificates','articles','contact','privacy','404'] as const;
export function socialKey(path:string){
 const parts=path.split('/').filter(Boolean);
 if(parts.length===0)return 'home-v2';
 if(parts.length===2&&['work','certificates','articles'].includes(parts[0])&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(parts[1]))return parts[0]+'-'+parts[1];
 return socialSections.find(key=>key===parts[0])||'404';
}
export const socialPath=(path:string)=>'/social/'+socialKey(path)+'.png';
export function compactDescription(value:string,limit=170){
 const clean=value.replace(/\s+/g,' ').trim();
 const chars=Array.from(clean);if(chars.length<=limit)return clean;
 const truncated=chars.slice(0,limit-1).join('');
 const boundary=truncated.lastIndexOf(' ');
 return (boundary>limit*.65?truncated.slice(0,boundary):truncated).trimEnd()+'…';
}
