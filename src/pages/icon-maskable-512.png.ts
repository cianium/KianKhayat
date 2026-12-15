import type {APIRoute} from 'astro';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
export const prerender=true;
export const GET:APIRoute=async()=>{
 const mark=await sharp(await readFile('public/favicon.svg')).resize(352,352).png().toBuffer();
 const png=await sharp({create:{width:512,height:512,channels:4,background:'#0a1128'}}).composite([{input:mark,left:80,top:80}]).png().toBuffer();
 return new Response(new Uint8Array(png),{headers:{'Content-Type':'image/png'}});
};
