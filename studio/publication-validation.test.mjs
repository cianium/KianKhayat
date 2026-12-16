import test from 'node:test';
import assert from 'node:assert/strict';
import {projectSeoIssues,publicationIssues,parsePublicationTime} from './publication-validation.mjs';
test('validates actual Persian metadata fallbacks without restricting brand names in body',()=>{
 const data={title:'Online Menu',translations:{fa:{title:'Online Menu',seoTitle:'منوی آنلاین',seoDescription:'معرفی منوی آنلاین'}}};
 assert.deepEqual(projectSeoIssues(data),[]);
 assert.deepEqual(projectSeoIssues({...data,translations:{fa:{title:'Online Menu'}}}).map(i=>i.field),['seoTitle_fa','seoDescription_fa']);
 assert.deepEqual(projectSeoIssues({...data,translations:{fa:{title:'منو',seoDescription:'QR Code'}}}).map(i=>i.field),['seoDescription_fa']);
 const issues=publicationIssues({projects:[{key:'one',data},{key:'two',data}]});
 assert(issues.some(i=>i.slug==='two'&&i.field==='seoTitle_fa'));
});
test('schedule is precise UTC, future and bounded',()=>{
 const now=Date.parse('2026-01-01T00:00:00.000Z');
 assert.equal(parsePublicationTime('',now),null);
 assert.equal(parsePublicationTime('2026-01-02T00:00:00.000Z',now),'2026-01-02T00:00:00.000Z');
 for(const bad of ['2026-02-30T00:00:00.000Z','2025-12-31T23:59:00.000Z','2026-06-01T00:00:00.000Z','2026-01-02T00:00','2026-01-02T00:00:00+01:00'])assert.throws(()=>parsePublicationTime(bad,now));
});
