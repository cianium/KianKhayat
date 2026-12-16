import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Only public favicon output is updated; the existing shared header mark is untouched.
export async function generateSiteIcons(root){
 const source=await fs.readFile('public/favicon-site.svg');
 const png=async size=>sharp(source).resize(size,size).png().toBuffer();
 for(const [name,size] of [['favicon-48x48.png',48],['favicon-96x96.png',96],['apple-touch-icon.png',180],['icon-192.png',192]]){
  await fs.writeFile(path.join(root,name),await png(size));
 }
 const sizes=[16,32,48],images=await Promise.all(sizes.map(png));
 const header=Buffer.alloc(6+16*sizes.length);
 header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
 let offset=header.length;
 for(let i=0;i<sizes.length;i++){const pos=6+i*16;header[pos]=sizes[i];header[pos+1]=sizes[i];header.writeUInt16LE(1,pos+4);header.writeUInt16LE(32,pos+6);header.writeUInt32LE(images[i].length,pos+8);header.writeUInt32LE(offset,pos+12);offset+=images[i].length}
 await fs.writeFile(path.join(root,'favicon.ico'),Buffer.concat([header,...images]));
}
