import test from 'node:test';
import assert from 'node:assert/strict';

test('coverage keeps missing days unknown rather than assuming rest', async () => {
  const module = await import('../src/imports/coverage.js').catch(() => null);
  assert.ok(module, 'coverage service must exist');
  assert.deepEqual(module.calculateCoverage([{sessionDate:'2025-10-01', coverage:'activity'}], {start:'2025-10-01',end:'2025-10-03'}).map(x=>x.status), ['activity','unknown','unknown']);
});

test('preview and commit retain immutable revisions and do not duplicate repeated source', async () => {
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');
 let snapshot={entities:[]}; let serial=0;
 const transact=async builder=>{const tx=builder(structuredClone(snapshot)); for(const c of tx.changes){const row=snapshot.entities.find(x=>x.collection===c.collection&&x.id===c.record.id);const value={...c.record,revision:c.expectedRevision+1};if(row)row.value=value;else snapshot.entities.push({collection:c.collection,id:value.id,value});}return tx.result(tx.changes.map(c=>({...c.record,revision:c.expectedRevision+1})));};
 const service=createHarbizImportService({ownerId:'owner',transact,newId:()=>String(++serial)});
 const source={schemaVersion:1,batchId:'batch',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'Europe/Madrid',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:'one',sourceLocator:'row/1',sessionDate:'2025-10-01',coverage:'activity',exercises:[]}]};
 let preview=await service.previewImport('owner',source,{start:source.rangeStart,end:source.rangeEnd});
 let report=await service.commitImport('owner',preview.id,'op1'); assert.equal(report.created,1);
 preview=await service.previewImport('owner',source,{start:source.rangeStart,end:source.rangeEnd}); report=await service.commitImport('owner',preview.id,'op2'); assert.equal(report.duplicates,1);
 source.records[0].note='correction';preview=await service.previewImport('owner',source,{start:source.rangeStart,end:source.rangeEnd});report=await service.commitImport('owner',preview.id,'op3');assert.equal(report.updated,1);
 assert.equal(snapshot.entities.filter(x=>x.collection==='sourceRecords').length,2);
});

test('completed source becomes separately identified canonical history with null measurements', async () => {
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');
 let snapshot={entities:[{collection:'appStates',id:'current',value:{id:'current',ownerId:'o',revision:1,extensions:{},historyIds:[]}}]};let n=0;
 const transact=async build=>{const tx=build(structuredClone(snapshot));for(const c of tx.changes){const value={...c.record,revision:c.expectedRevision+1};const row=snapshot.entities.find(x=>x.collection===c.collection&&x.id===value.id);if(row)row.value=value;else snapshot.entities.push({collection:c.collection,id:value.id,value});}return tx.result(tx.changes.map(c=>c.record));};
 const service=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});
 const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'Europe/Madrid',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:'a',sourceLocator:'1',sessionDate:'2025-10-01',coverage:'activity',completed:true,exercises:[{name:'Sentadilla',sets:[{prescribed:{reps:8,kg:null},performed:{reps:null,kg:0}}]}]}]};
 const p=await service.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await service.commitImport('o',p.id,'op');
 const session=snapshot.entities.find(x=>x.collection==='workoutSessions').value;assert.equal(session.origin,'harbiz');assert.equal(session.status,'completed');assert.deepEqual(snapshot.entities.find(x=>x.collection==='workoutSets').value.actual,{reps:null,kg:0});assert.ok(snapshot.entities[0].value.historyIds.includes(session.id));
});

test('retrying the same operation returns the original report without another batch', async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};
 const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)}),file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[]};const p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});const a=await s.commitImport('o',p.id,'op');const b=await s.commitImport('o',p.id,'op');assert.deepEqual(b,a);assert.equal(snapshot.entities.length,1);
});

test('observed envelope retains instant, configured civil date, and raw measurements', async()=>{
 const {normalizeSource}=await import('../src/imports/normalization.js');const raw={_id:'synthetic',date:{$date:Date.parse('2025-10-01T23:30:00Z')},completed:true,workout:{exercises:[{name_provisional:'Ejemplo',target:'8',result:{sets:[{reps:'7',weight:'0'}]}}]}};
 const f={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'observed-envelope',capturedAt:'2025-10-08T00:00:00Z',timezone:'Europe/Madrid',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',payload:{ok:true,result:[raw]}};const r=normalizeSource(f).records[0];assert.equal(r.sessionDate,'2025-10-02');assert.equal(r.dateProvenance.instant,'2025-10-01T23:30:00.000Z');assert.equal(r.exercises[0].sets[0].performed.kg,null);assert.deepEqual(r.sourceSnapshot,raw);
});

test('raw planned series and provisional video survive missing result arrays', async()=>{
 const {normalizeSource}=await import('../src/imports/normalization.js');const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'observed-envelope',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',payload:{ok:true,result:[{_id:'s',date:{$date:Date.parse('2025-10-01T12:00:00Z')},completed:false,workout:{exercises:[{name_provisional:'Ejemplo',url:'',url_provisional:'https://example.invalid/v',sets:'3',target:'8',rest:'90',notes:'nota'}]}}]}};const e=normalizeSource(file).records[0].exercises[0];assert.equal(e.videoUrl,'https://example.invalid/v');assert.equal(e.sets.length,3);assert.equal(e.sets[0].performed.reps,null);assert.equal(e.rawExercise.notes,'nota');
});

test('a changed record without a source ID requires review instead of merging by locator', async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:null,sourceLocator:'row/1',sessionDate:null,coverage:'activity'}]};let p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'a');file.records[0].note='changed';p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await assert.rejects(s.commitImport('o',p.id,'b'),/revisión/i);
});

test('observed cardio row is retained without inventing a workout session', async()=>{
 const {normalizeSource}=await import('../src/imports/normalization.js');const f={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'observed-envelope',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',payload:{ok:true,result:[{_id:'cardio',date:{$date:1759320000000},completed:true,resultCardio:{}}]}};assert.equal(normalizeSource(f).records[0].kind,'cardio');
});

test('a source reverting to an older value is a new correction, not a duplicate',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:'a',sourceLocator:'r',sessionDate:null,coverage:'activity',note:'a'}]};let p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'1');file.records[0].note='b';p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'2');file.records[0].note='a';p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});assert.equal((await s.commitImport('o',p.id,'3')).updated,1);
});

test('commit blocks expansion beyond one week while pilot remains unapproved',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');const s=createHarbizImportService({ownerId:'o',transact:async f=>f({entities:[]}).result([]),newId:()=> 'p'});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-11-01T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-31',records:[]};const p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await assert.rejects(s.commitImport('o',p.id,'op'),/piloto/i);
});

test('another week cannot bypass the unapproved expansion gate',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-11-01T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-31',records:[]};let p=await s.previewImport('o',file,{start:'2025-10-01',end:'2025-10-07'});await s.commitImport('o',p.id,'a');p=await s.previewImport('o',file,{start:'2025-10-08',end:'2025-10-14'});await assert.rejects(s.commitImport('o',p.id,'b'),/piloto/i);
});

test('a pilot refuses an unsliced source containing dates outside the reviewed week',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');const s=createHarbizImportService({ownerId:'o',transact:async f=>f({entities:[]}).result([]),newId:()=> 'p'});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-11-01T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-31',records:[{sourceRecordId:'x',sourceLocator:'r',sessionDate:'2025-10-10',coverage:'activity'}]};const p=await s.previewImport('o',file,{start:'2025-10-01',end:'2025-10-07'});await assert.rejects(s.commitImport('o',p.id,'op'),/fuera/i);
});

test('changing configured source zone for an identical instant requires explicit review',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'observed-envelope',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',payload:{ok:true,result:[{_id:'a',date:{$date:Date.parse('2025-10-01T23:30:00Z')},completed:false}]}};let p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'1');file.timezone='Europe/Madrid';p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await assert.rejects(s.commitImport('o',p.id,'2'),/zona/i);
});

test('source corrections do not overwrite an independently edited historical session',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[{collection:'appStates',id:'current',value:{id:'current',ownerId:'o',revision:1,extensions:{},historyIds:[]}}]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>{const value={...c.record,revision:c.expectedRevision+1},row=snapshot.entities.find(x=>x.collection===c.collection&&x.id===value.id);if(row)row.value=value;else snapshot.entities.push({collection:c.collection,id:value.id,value});});return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:'a',sourceLocator:'r',sessionDate:'2025-10-01',coverage:'activity',completed:true,exercises:[]}]};let p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'1');snapshot.entities.find(x=>x.collection==='workoutSessions').value.revision++;file.records[0].note='changed';p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await assert.rejects(s.commitImport('o',p.id,'2'),/conflicto/i);
});

test('reimport preview reports existing duplicates before confirmation',async()=>{
 const {createHarbizImportService}=await import('../src/imports/harbiz.js');let snapshot={entities:[]},n=0;const transact=async f=>{const t=f(structuredClone(snapshot));t.changes.forEach(c=>snapshot.entities.push({collection:c.collection,id:c.record.id,value:{...c.record,revision:1}}));return t.result([])};const s=createHarbizImportService({ownerId:'o',transact,newId:()=>String(++n)});const file={schemaVersion:1,batchId:'b',sourceSystem:'harbiz',sourceFormat:'xgym-exchange',capturedAt:'2025-10-08T00:00:00Z',timezone:'UTC',rangeStart:'2025-10-01',rangeEnd:'2025-10-07',records:[{sourceRecordId:'x',sourceLocator:'r',sessionDate:null,coverage:'activity'}]};let p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});await s.commitImport('o',p.id,'1');p=await s.previewImport('o',file,{start:file.rangeStart,end:file.rangeEnd});assert.equal(p.duplicates,1);
});
