import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export const MAX_VIDEO=16*1024*1024;
const execute=promisify(execFile);
// Validate container structure first; no remote fetching, no transcoding.
export async function prepareVideo(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<24||bytes.length>MAX_VIDEO||bytes.toString('ascii',4,8)!=='ftyp')throw Error('Invalid MP4');
 let offset=0,boxes=0;const types=new Set();
 while(offset<bytes.length){
  if(offset+8>bytes.length||++boxes>256)throw Error('Invalid MP4 boxes');
  let size=bytes.readUInt32BE(offset);const type=bytes.toString('ascii',offset+4,offset+8);let header=8;
  if(size===1){if(offset+16>bytes.length)throw Error('Invalid MP4 box');const wide=bytes.readBigUInt64BE(offset+8);if(wide>BigInt(bytes.length))throw Error('Invalid MP4 box');size=Number(wide);header=16}
  if(size<header||offset+size>bytes.length||!['ftyp','moov','mdat','free','skip','wide','pdin'].includes(type))throw Error('Unsupported MP4 box');
  if(['ftyp','moov'].includes(type)&&types.has(type))throw Error('Duplicate MP4 box');
  types.add(type);offset+=size;
 }
 if(!['ftyp','moov','mdat'].every(t=>types.has(t)))throw Error('Incomplete MP4');
 const dir=mkdtempSync(join(tmpdir(),'studio-video-')),path=join(dir,'input.mp4');
 try{
  writeFileSync(path,bytes,{mode:0o600});
  const {stdout}=await execute('ffprobe',['-v','error','-max_alloc','33554432','-probesize','2000000','-analyzeduration','2000000','-protocol_whitelist','file','-enable_drefs','0','-use_absolute_path','0','-show_entries','format=duration:stream=codec_type,codec_name,width,height,pix_fmt:stream_disposition=attached_pic','-of','json','-f','mov','-i',path],{timeout:10000,maxBuffer:65536,env:{PATH:process.env.PATH||'/usr/bin:/bin',LANG:'C'}});
  const data=JSON.parse(stdout),streams=data.streams||[],videos=streams.filter(s=>s.codec_type==='video'),audio=streams.filter(s=>s.codec_type==='audio'),seconds=Number(data.format?.duration);
  if(!Number.isFinite(seconds)||seconds<=0||seconds>180||videos.length!==1||audio.length>1||streams.length!==videos.length+audio.length)throw Error('Invalid MP4 streams');
  const v=videos[0];if(v.codec_name!=='h264'||v.disposition?.attached_pic||!Number.isInteger(v.width)||!Number.isInteger(v.height)||v.width<=0||v.height<=0||v.width*v.height>1920*1080||!['yuv420p','yuvj420p'].includes(v.pix_fmt)||audio.some(a=>a.codec_name!=='aac'))throw Error('Unsupported video codec or dimensions');
  return bytes;
 }catch{throw Error('Video rejected; use H.264/AAC MP4 within 16 MiB and three minutes')}
 finally{rmSync(dir,{recursive:true,force:true})}
}
// Single bounded byte range; permissions are checked before this function.
export function sendMedia(req,res,file,ext){
 const mime=ext==='mp4'?'video/mp4':'image/webp';
 if(!file||file.mime!==mime)return false;
 const length=file.size;
 if(!Number.isSafeInteger(length)||length<=0)return false;
 const load=(start,count)=>{const bytes=file.read(start,count);if(!bytes||bytes.byteLength!==count)throw Error('Media read failed');return Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)};
 const headers={'Content-Type':mime,'Content-Length':length};
 if(ext==='mp4'){
  headers['Accept-Ranges']='bytes';
  if(req.headers.range){
   const match=String(req.headers.range).match(/^bytes=(\d*)-(\d*)$/);
   let start,end;
   if(match&&(match[1]||match[2])){
    if(!match[1]){const n=Number(match[2]);if(Number.isSafeInteger(n)&&n>0){start=Math.max(0,length-n);end=length-1}}
    else{start=Number(match[1]);end=match[2]?Math.min(Number(match[2]),length-1):length-1}
   }
   if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=length||end<start){res.writeHead(416,{'Content-Range':'bytes */'+length,'Accept-Ranges':'bytes'});res.end();return true}
   const payload=req.method==='HEAD'?undefined:load(start,end-start+1);
   res.writeHead(206,{...headers,'Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+length});res.end(payload);return true;
  }
 }
 const payload=req.method==='HEAD'?undefined:load(0,length);
 res.writeHead(200,headers);res.end(payload);return true;
}
