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
 await assert.rejects(s.addAttachment('alex',entry.id,{name:'a.png',type:'image/png',bytes:Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'))}),/quota/);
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

test('weekly review templates have distinct prompts and preserve their answers',async()=>{
 const {reviewTemplates,createPersonalService}=await import('../src/personal/service.js');
 assert.notDeepEqual(reviewTemplates.calma.questions,reviewTemplates.aprendizajes.questions);
 const rows=[];const transact=async build=>{const tx=build({entities:rows});const results=tx.changes.map(c=>{const value={...c.record,revision:1};rows.push({collection:c.collection,id:value.id,value});return value;});return tx.result(results);};
 const s=createPersonalService({ownerId:'alex',transact,newId:()=> 'review'});
 await s.buildWeeklyReview('alex',{start:'2026-11-01',end:'2026-11-07'},'aprendizajes',{answers:['Prueba','Lección','Aplicar']});
 assert.deepEqual((await s.list('alex'))[0].answers,['Prueba','Lección','Aplicar']);
});

test('calendar includes independently dated milestones and microactions',async()=>{
 const {personalCalendar}=await import('../src/personal/service.js');
 assert.deepEqual(personalCalendar([{id:'goal',kind:'goal',result:'Leer',due:'2026-12-01',milestone:'Capítulo',milestoneDate:'2026-11-20',microaction:'Diez minutos',microactionDate:'2026-11-15'}]).map(x=>[x.date,x.label]),[['2026-11-15','Diez minutos'],['2026-11-20','Capítulo'],['2026-12-01','Leer']]);
});

test('personal evolution sorts by date and filters all entries by area',async()=>{
 const {personalEvolution}=await import('../src/personal/service.js');
 assert.deepEqual(personalEvolution([{id:'b',kind:'victory',category:'A',date:'2026-11-03'},{id:'a',kind:'victory',category:'A',date:'2026-11-01'},{id:'c',kind:'victory',category:'B',date:'2026-11-02'}],'A').map(r=>r.id),['a','b']);
});

test('editing a vision creates a later version even when record IDs sort backwards',async()=>{
 const {createPersonalService,personalEvolution}=await import('../src/personal/service.js');
 const rows=[];let n=0;const ids=['z','a'];const transact=async build=>{const tx=build({entities:structuredClone(rows)});const saved=tx.changes.map(c=>{const value={...c.record,revision:1};rows.push({collection:c.collection,id:value.id,value});return value;});return tx.result(saved);};
 const s=createPersonalService({ownerId:'alex',transact,newId:()=>ids[n++]});
 const first=await s.saveIdealSelf('alex',{area:'A',horizon:'Años',statement:'Antes'});
 await s.saveIdealSelf('alex',{id:first.id,area:'A',horizon:'Años',statement:'Después'});
 const versions=personalEvolution((await s.list('alex')).reverse());
 assert.deepEqual(versions.map(v=>v.statement),['Antes','Después']);
 assert.equal(versions[1].previousVisionId,first.id);
});

test('stored personal goal and review require valid dates and answer shapes',async()=>{
 const {validateRecord}=await import('../src/domain/model.js');const {envelope}=await import('../src/data/migration.js');
 assert.throws(()=>validateRecord('personalRecords',{...envelope('alex','bad'),kind:'goal',area:'A',result:'B',measure:'C',due:'',done:false}),/date|due/i);
 assert.throws(()=>validateRecord('personalRecords',{...envelope('alex','bad2'),kind:'review',start:'2026-11-01',end:'2026-11-07',templateId:'calma',answers:['only one']}),/answer/i);
});

test('backup rejects orphan attachments while preserving files under a lowered upload cap',async()=>{
 const {validateBackup}=await import('../src/data/backup.js');const {envelope}=await import('../src/data/migration.js');
 const attachment={...envelope('alex','file'),recordId:'missing',name:'a.png',type:'image/png',size:68,data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
 const snapshot={version:1,ownerId:'alex',storeVersion:0,entities:[{ownerId:'alex',collection:'personalAttachments',id:'file',value:attachment}],events:[],queue:[],meta:[]};
 assert.throws(()=>validateBackup('alex',snapshot),/attachment|adjunto/i);
 const entry={...envelope('alex','missing'),kind:'journal',date:'2026-11-01',text:'hi'};snapshot.entities.push({ownerId:'alex',collection:'personalRecords',id:'missing',value:entry});
 assert.equal(validateBackup('alex',snapshot,{attachmentLimit:7}).entities.length,2);
});

test('attachment rejects header-only image or document and weekly review cannot span more than seven days',async()=>{
 const {validateAttachment,createPersonalService}=await import('../src/personal/service.js');
 assert.throws(()=>validateAttachment({name:'a.png',type:'image/png',bytes:new Uint8Array([137,80,78,71,13,10,26,10])}),/contenido|adjunto/i);
 const s=createPersonalService({ownerId:'alex',transact:async()=>{throw new Error('should not write');}});
 assert.throws(()=>s.buildWeeklyReview('alex',{start:'2026-11-01',end:'2026-11-08'},'calma'),/semana|rango/i);
});

test('goal preserves independent milestone and microaction completion',async()=>{
 const {createPersonalService}=await import('../src/personal/service.js');const rows=[];
 const s=createPersonalService({ownerId:'alex',newId:()=> 'goal',transact:async build=>{const tx=build({entities:rows});const values=tx.changes.map(c=>c.record);return tx.result(values);}});
 const goal=await s.saveGoal('alex',{area:'A',result:'B',measure:'C',due:'2026-12-01',done:false,microaction:'Leer',microactionDone:true});assert.equal(goal.microactionDone,true);assert.equal(goal.done,false);
});

test('backup rejects vision lineage through another kind or area and cycles',async()=>{
 const {validateBackup}=await import('../src/data/backup.js');const {envelope}=await import('../src/data/migration.js');
 const make=(id,value)=>({ownerId:'alex',collection:'personalRecords',id,value:{...envelope('alex',id),...value}});
 const vision=(area,order,previousVisionId)=>({kind:'vision',area,horizon:'Años',statement:'Visión',visionOrder:order,...(previousVisionId?{previousVisionId}:{})});
 const snapshot={version:1,ownerId:'alex',storeVersion:0,entities:[make('v',vision('A',2,'parent')),make('parent',{kind:'journal',date:'2026-11-01',text:'Texto'})],events:[],queue:[],meta:[]};
 assert.throws(()=>validateBackup('alex',snapshot),/vision/i);
 snapshot.entities[1]=make('parent',vision('B',1));assert.throws(()=>validateBackup('alex',snapshot),/vision/i);
 snapshot.entities[1]=make('parent',vision('A',1,'v'));assert.throws(()=>validateBackup('alex',snapshot),/vision/i);
});

test('lowering upload cap does not invalidate an existing attachment backup',async()=>{
 const {validateBackup}=await import('../src/data/backup.js');const {envelope}=await import('../src/data/migration.js');
 const entry={...envelope('alex','entry'),kind:'journal',date:'2026-11-01',text:'Saved'};
 const attachment={...envelope('alex','file'),recordId:'entry',name:'a.png',type:'image/png',size:68,data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='};
 const snapshot={version:1,ownerId:'alex',storeVersion:0,entities:[{ownerId:'alex',collection:'personalRecords',id:'entry',value:entry},{ownerId:'alex',collection:'personalAttachments',id:'file',value:attachment}],events:[],queue:[],meta:[]};
 assert.equal(validateBackup('alex',snapshot,{attachmentLimit:67}).entities.length,2);
});
