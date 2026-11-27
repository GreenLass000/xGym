import test from 'node:test';
import assert from 'node:assert/strict';

test('personal space can record a vision independently of sport', async()=>{
 let module;
 try { module=await import('../src/personal/service.js'); } catch(error) { if(error.code!=='ERR_MODULE_NOT_FOUND') throw error; }
 assert.ok(module?.createPersonalService, 'personal service must be available');
});

test('personal records stay separate, retain versions, and filter by owner', async()=>{
 const {createPersonalService}=await import('../src/personal/service.js');
 const rows=[];let n=0;
 const transact=async build=>{const tx=build({entities:structuredClone(rows)});const results=tx.changes.map(c=>{const previous=rows.find(r=>r.collection===c.collection&&r.id===c.record.id);const value={...c.record,revision:c.expectedRevision+1};if(previous)previous.value=value;else rows.push({collection:c.collection,id:value.id,value});return value;});return tx.result(results);};
 const s=createPersonalService({ownerId:'alex',transact,newId:()=>`id${++n}`});
 await s.saveIdealSelf('alex',{area:'Aprender',horizon:'Años',statement:'Primera'});
 await s.saveIdealSelf('alex',{area:'Aprender',horizon:'Años',statement:'Segunda'});
 await s.saveGoal('alex',{area:'Aprender',result:'Leer',measure:'Un libro',due:'2026-12-01',milestone:'Primer capítulo',microaction:'Diez minutos',priority:'alta'});
 await s.addVictory('alex',{note:'He leído',date:'2026-11-01',category:'Aprender'});
 await s.saveJournalEntry('alex',{date:'2026-11-01',text:'Reflexión',learning:'Paciencia'});
 const records=await s.list('alex');
 assert.equal(records.filter(r=>r.kind==='vision').length,2);
 assert.equal(records.filter(r=>r.kind==='goal').length,1);
 assert.equal(records.filter(r=>r.kind==='victory').length,1);
 assert.equal(records.filter(r=>r.kind==='journal').length,1);
 assert.throws(()=>s.list('sam'),/Owner/);
 assert.equal((await s.metrics('alex','Aprender')).victories,1);
 assert.equal((await s.calendar('alex')).some(r=>r.date==='2026-12-01'),true);
});

test('empty entries are rejected and attachment failure retains journal text',async()=>{
 const {createPersonalService}=await import('../src/personal/service.js');
 const rows=[];let n=0;
 const transact=async build=>{const tx=build({entities:structuredClone(rows)});if(tx.changes.some(c=>c.collection==='personalAttachments'))throw new Error('quota');const result=tx.changes.map(c=>{const value={...c.record,revision:1};rows.push({collection:c.collection,id:value.id,value});return value;});return tx.result(result);};
 const s=createPersonalService({ownerId:'alex',transact,newId:()=>`id${++n}`});
 assert.throws(()=>s.saveJournalEntry('alex',{date:'2026-11-01',text:'  '}),/texto/i);
 const entry=await s.saveJournalEntry('alex',{date:'2026-11-01',text:'x'.repeat(30000)});
 await assert.rejects(s.addAttachment('alex',entry.id,{name:'a.png',type:'image/png',bytes:new Uint8Array([137,80,78,71,13,10,26,10])}),/quota/);
 assert.equal((await s.list('alex'))[0].text.length,30000);
});

test('attachment limits reject mismatched signatures, types and oversized data',async()=>{
 const {validateAttachment}=await import('../src/personal/service.js');
 assert.throws(()=>validateAttachment({name:'bad.png',type:'image/png',bytes:new Uint8Array([1,2,3])}),/Tipo/);
 assert.throws(()=>validateAttachment({name:'bad.svg',type:'image/svg+xml',bytes:new Uint8Array([1])}),/Tipo/);
 assert.throws(()=>validateAttachment({name:'big.png',type:'image/png',bytes:new Uint8Array([137,80,78,71,13,10,26,10])},7),/límite/);
});

test('weekly reviews reject reversed ranges and calendar ignores sport records',async()=>{
 const {createPersonalService,personalCalendar}=await import('../src/personal/service.js');
 const s=createPersonalService({ownerId:'alex',transact:async()=>{throw new Error('should not write');}});
 assert.throws(()=>s.buildWeeklyReview('alex',{start:'2026-11-08',end:'2026-11-01'},'calma'),/Rango/);
 assert.deepEqual(personalCalendar([{kind:'workout',date:'2026-11-01'},{kind:'event',id:'x',date:'2026-11-02',title:'Leer'}]),[{kind:'event',id:'x',date:'2026-11-02',label:'Leer'}]);
});
