import sanitizeHtml from 'sanitize-html';
import {esc} from './core.mjs';
export const formats=['plain','markdown','html'];
export const assetPattern=/^\/article-media\/([1-9][0-9]{0,11})\/([a-f0-9]{64})\.(webp|mp4)$/;
const validAsset=(src,id,ext)=>{const m=String(src||'').match(assetPattern);return m&&Number(m[1])===Number(id)&&(!ext||m[3]===ext)};
const safeHref=url=>typeof url==='string'&&!/[\u0000-\u0020\\]/.test(url)&&(/^(https?:\/\/|mailto:|#)/i.test(url)||/^\/(?!\/)/.test(url));
function inline(source){
 const pattern=/\x60([^\x60]+)\x60|!\[([^\]\n]*)\]\(([^)\s]+)\)|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~/g;
 let out='',last=0;
 for(const m of source.matchAll(pattern)){
  out+=esc(source.slice(last,m.index));last=m.index+m[0].length;
  if(m[1]!==undefined)out+='<code>'+esc(m[1])+'</code>';
  else if(m[2]!==undefined&&m[3].endsWith('.mp4'))out+='<video src="'+esc(m[3])+'" aria-label="'+esc(m[2])+'"></video>';
  else if(m[2]!==undefined)out+='<img src="'+esc(m[3])+'" alt="'+esc(m[2])+'">';
  else if(m[4]!==undefined)out+=safeHref(m[5])?'<a href="'+esc(m[5])+'">'+esc(m[4])+'</a>':esc(m[0]);
  else if(m[6]!==undefined)out+='<strong>'+esc(m[6])+'</strong>';
  else if(m[7]!==undefined)out+='<em>'+esc(m[7])+'</em>';
  else out+='<del>'+esc(m[8])+'</del>';
 }
 return out+esc(source.slice(last));
}
export function markdownHTML(source){
 const lines=source.replace(/\r\n?/g,'\n').split('\n'),out=[];
 const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
 const tableRule=line=>/^\s*\|?[\s:-]+(?:\|[\s:-]+)+\|?\s*$/.test(line||'')&&cells(line).every(c=>/^:?-{3,}:?$/.test(c));
 let i=0;
 while(i<lines.length){
  const line=lines[i];if(!line.trim()){i++;continue}
  const fence=line.match(/^ {0,3}\x60{3}([a-z0-9-]*)\s*$/i);
  if(fence){const block=[];i++;while(i<lines.length&&!/^ {0,3}\x60{3}\s*$/.test(lines[i]))block.push(lines[i++]);if(i<lines.length)i++;out.push('<pre><code'+(fence[1]?' class="language-'+esc(fence[1].toLowerCase())+'"':'')+'>'+esc(block.join('\n'))+'</code></pre>');continue}
  const h=line.match(/^ {0,3}(#{1,6})\s+(.+)$/);
  if(h){const level=Math.max(2,h[1].length);out.push('<h'+level+'>'+inline(h[2])+'</h'+level+'>');i++;continue}
  if(/^\s*(---+|\*\*\*+)\s*$/.test(line)){out.push('<hr>');i++;continue}
  if(line.includes('|')&&tableRule(lines[i+1])){
   const head=cells(line),rows=[];i+=2;
   if(head.length>30)throw Error('Table too wide');
   while(i<lines.length&&lines[i].includes('|')&&lines[i].trim())rows.push(cells(lines[i++]));
   out.push('<table><thead><tr>'+head.map(c=>'<th scope="col">'+inline(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+head.map((_,j)=>'<td>'+inline(r[j]||'')+'</td>').join('')+'</tr>').join('')+'</tbody></table>');continue
  }
  if(/^>\s?/.test(line)){const quote=[];while(i<lines.length&&/^>\s?/.test(lines[i]))quote.push(lines[i++].replace(/^>\s?/,''));out.push('<blockquote><p>'+inline(quote.join(' '))+'</p></blockquote>');continue}
  const list=line.match(/^\s*([-*+]|\d+\.)\s+(.+)$/);
  if(list){const ordered=/\d/.test(list[1]),tag=ordered?'ol':'ul',items=[];while(i<lines.length){const m=lines[i].match(/^\s*([-*+]|\d+\.)\s+(.+)$/);if(!m||/\d/.test(m[1])!==ordered)break;items.push('<li>'+inline(m[2])+'</li>');i++}out.push('<'+tag+'>'+items.join('')+'</'+tag+'>');continue}
  const para=[line];i++;
  while(i<lines.length&&lines[i].trim()&&!/^\s*(#{1,6}\s|>|[-*+]\s|\d+\.\s|\x60{3}|---)/.test(lines[i])&&!(lines[i].includes('|')&&tableRule(lines[i+1])))para.push(lines[i++]);
  out.push('<p>'+inline(para.join(' '))+'</p>');
 }
 return out.join('\n');
}
export function articleHTML(a){
 const source=String(a.body||'');
 if(a.format==='plain'||!a.format)return esc(source).split(/\n\s*\n/).map(p=>'<p>'+p+'</p>').join('');
 const html=a.format==='markdown'?markdownHTML(source):source;
 return sanitizeHtml(html,{
  allowedTags:['p','h2','h3','h4','h5','h6','blockquote','ul','ol','li','strong','em','b','i','u','s','del','code','pre','br','hr','a','img','video','div','table','thead','tbody','tr','th','td','caption','sup','sub'],
  allowedAttributes:{a:['href','title','rel'],img:['src','alt','loading'],video:['src','controls','playsinline','preload','aria-label'],code:['class'],div:['class'],th:['scope'],ol:['start']},
  allowedClasses:{code:[/^language-[a-z0-9-]+$/],div:['article-ref']},
  allowedSchemes:['https','http','mailto'],allowProtocolRelative:false,
  transformTags:{
   a:(_tag,attrs)=>({tagName:'a',attribs:{...(safeHref(attrs.href)?{href:attrs.href}:{}),...(attrs.title?{title:attrs.title}:{}),rel:'noopener noreferrer'}}),
   img:(_tag,attrs)=>validAsset(attrs.src,a.id,'webp')?{tagName:'img',attribs:{src:attrs.src,alt:attrs.alt||'',loading:'lazy'}}:{tagName:'span',attribs:{}},
   video:(_tag,attrs)=>validAsset(attrs.src,a.id,'mp4')?{tagName:'video',attribs:{src:attrs.src,controls:'',playsinline:'',preload:'none','aria-label':String(attrs['aria-label']||'Video').slice(0,300)}}:{tagName:'span',attribs:{}}
  }
 });
}
export function referencedAssets(a){
 const refs=new Set();
 for(const key of ['cover','cover_mobile','cover_social','cover_video'])if(validAsset(a[key],a.id))refs.add(a[key]);
 for(const m of articleHTML(a).matchAll(/<(?:img|video)\b[^>]*\bsrc="([^"]+)"/g))if(validAsset(m[1],a.id))refs.add(m[1]);
 return refs;
}
export function readingMinutes(a){
 const text=sanitizeHtml(articleHTML(a),{allowedTags:[],allowedAttributes:{}}).replace(/&[a-z0-9#]+;/gi,' ');
 let count=0;try{for(const part of new Intl.Segmenter(a.language,{granularity:'word'}).segment(text))if(part.isWordLike)count++}catch{count=text.trim().split(/\s+/).filter(Boolean).length}
 return Math.max(1,Math.ceil(count/220));
}
