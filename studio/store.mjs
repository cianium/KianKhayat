import {DatabaseSync} from 'node:sqlite';
import {hash,token} from './core.mjs';
import {initCatalog} from './catalog.mjs';
import {initArticles} from './articles.mjs';
import {initPortfolio} from './portfolio.mjs';
import {initPublicationJobs} from './publication-jobs.mjs';
export function openStore(path){
 const db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
 db.exec('CREATE TABLE IF NOT EXISTS owner (id INTEGER PRIMARY KEY CHECK(id=1), subject TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, subject TEXT NOT NULL, csrf TEXT NOT NULL, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS oauth (id TEXT PRIMARY KEY, state TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY, language TEXT NOT NULL, slug TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN (\'draft\',\'published\')), published_at TEXT, updated_at TEXT NOT NULL, UNIQUE(language,slug));');
 const catalog=initCatalog(db),articles=initArticles(db);
 const portfolio=initPortfolio(db,catalog,articles),publication=initPublicationJobs(db,portfolio);
 db.exec('CREATE TABLE IF NOT EXISTS auth_configuration(id INTEGER PRIMARY KEY CHECK(id=1), fingerprint TEXT NOT NULL)');
 const bindIdentity=config=>{
  const fingerprint=hash(JSON.stringify([config.owner,config.subject||'',config.clientId||'']));
  db.exec('BEGIN IMMEDIATE');
  try{const prior=db.prepare('SELECT fingerprint FROM auth_configuration WHERE id=1').get();
   if(prior?.fingerprint!==fingerprint){db.exec('DELETE FROM sessions; DELETE FROM oauth;');db.prepare('INSERT INTO auth_configuration VALUES(1,?) ON CONFLICT(id) DO UPDATE SET fingerprint=excluded.fingerprint').run(fingerprint)}
   db.exec('COMMIT');return prior?.fingerprint!==fingerprint;
  }catch(e){db.exec('ROLLBACK');throw e}
 };
 return {
  catalog,
  bindIdentity,
  ready:()=>db.prepare('SELECT 1 AS ok').get().ok===1,
  revokeAll:()=>{db.exec('DELETE FROM sessions; DELETE FROM oauth;')},
  portfolio,publication,
  close:()=>db.close(),
  owner:()=>db.prepare('SELECT subject FROM owner WHERE id=1').get()?.subject,
  pin:sub=>{db.prepare('INSERT OR IGNORE INTO owner VALUES(1,?)').run(sub);return db.prepare('SELECT subject FROM owner WHERE id=1').get()?.subject===sub},
  clean:()=>{db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());db.prepare('DELETE FROM oauth WHERE expires<=?').run(Date.now())},
  startOAuth:()=>{const id=token(),state=token(),verifier=token();db.prepare('INSERT INTO oauth VALUES(?,?,?,?)').run(hash(id),state,verifier,Date.now()+600000);return {id,state,verifier}},
  takeOAuth:id=>db.prepare('DELETE FROM oauth WHERE id=? AND expires>? RETURNING state,verifier').get(hash(id),Date.now()),
  login:sub=>{db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());const id=token();db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(id),sub,token(),Date.now()+28800000);return id},
  session:id=>db.prepare('SELECT subject,csrf FROM sessions WHERE id=? AND expires>?').get(hash(id),Date.now()),
  logout:id=>db.prepare('DELETE FROM sessions WHERE id=?').run(hash(id)),
  ...articles
 };
}
