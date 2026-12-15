// Operator-only backup/restore. Never expose the private database or backups over HTTP.
import {DatabaseSync,backup} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {createReadStream,existsSync,mkdirSync,writeFileSync,readFileSync,rmSync,statSync,lstatSync,copyFileSync,chmodSync,linkSync,constants} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
async function sha256(path){const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex')}
function verifyDatabase(path){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const result=db.prepare('PRAGMA integrity_check').all();
  if(result.length!==1||Object.values(result[0])[0]!=='ok'||db.prepare('PRAGMA foreign_key_check').all().length)throw Error('Database integrity check failed');
  for(const name of ['articles','catalog','owner','sessions','oauth','portfolio_releases'])if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))throw Error('Incomplete Studio database');
 }finally{db.close()}
}
function revokeCopy(path){
 const db=new DatabaseSync(path);
 try{db.exec('PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON; BEGIN IMMEDIATE; DELETE FROM sessions; DELETE FROM oauth; COMMIT; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE; VACUUM;')}
 finally{db.close()}
}
export async function createBackup(source,destination){
 const path=resolve(source),dir=resolve(destination);
 if(!lstatSync(path).isFile()||existsSync(dir))throw Error('Use an existing regular database and a new private backup directory');
 mkdirSync(dir,{mode:0o700});
 const target=join(dir,'studio.sqlite');
 try{
  const db=new DatabaseSync(path,{readOnly:true});
  try{await backup(db,target)}finally{db.close()}
  chmodSync(target,0o600);revokeCopy(target);verifyDatabase(target);
  const manifest={schema:1,created_at:new Date().toISOString(),bytes:statSync(target).size,sha256:await sha256(target),sessions_revoked:true};
  writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
  return manifest;
 }catch(e){rmSync(dir,{recursive:true,force:true});throw e}
}
export async function verifyBackup(directory){
 const dir=resolve(directory),target=join(dir,'studio.sqlite'),meta=join(dir,'manifest.json');
 if(!lstatSync(target).isFile()||!lstatSync(meta).isFile())throw Error('Invalid backup files');
 const m=JSON.parse(readFileSync(meta,'utf8'));
 if(m.schema!==1||m.sessions_revoked!==true||!Number.isSafeInteger(m.bytes)||m.bytes<=0||!/^[a-f0-9]{64}$/.test(m.sha256)||statSync(target).size!==m.bytes||await sha256(target)!==m.sha256)throw Error('Backup checksum mismatch');
 verifyDatabase(target);
 return m;
}
export async function restoreBackup(directory,destination){
 const dir=resolve(directory),target=resolve(destination);
 if(existsSync(target)||existsSync(target+'-wal')||existsSync(target+'-shm')||existsSync(target+'-journal'))throw Error('Restore requires a new unused database path');
 const manifest=await verifyBackup(dir),tmp=join(dirname(target),'.studio-restore-'+randomUUID());
 try{
  copyFileSync(join(dir,'studio.sqlite'),tmp,constants.COPYFILE_EXCL);chmodSync(tmp,0o600);
  if(await sha256(tmp)!==manifest.sha256)throw Error('Backup changed during restore');
  revokeCopy(tmp);verifyDatabase(tmp);
  linkSync(tmp,target);return {restored:true,path:target};
 }finally{for(const suffix of ['','-wal','-shm','-journal'])rmSync(tmp+suffix,{force:true})}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 process.umask(0o077);
 const [action,arg,target]=process.argv.slice(2);
 if(action==='create'&&arg&&process.env.STUDIO_DB)console.log(JSON.stringify(await createBackup(process.env.STUDIO_DB,arg)));
 else if(action==='verify'&&arg)console.log(JSON.stringify(await verifyBackup(arg)));
 else if(action==='restore'&&arg&&target)console.log(JSON.stringify(await restoreBackup(arg,target)));
 else throw Error('Usage: STUDIO_DB=/data/studio.sqlite node backup.mjs create NEW_DIRECTORY | verify BACKUP_DIRECTORY | restore BACKUP_DIRECTORY NEW_DATABASE');
}
