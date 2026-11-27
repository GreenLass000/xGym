import {emptyDay,addDays,plannedExercise} from '../src/planning/planner.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanningService} from '../src/planning/proposals.js';
import {migrateV1,envelope} from '../src/data/migration.js';
import {legacyFixture} from './fixtures/legacy.js';
import {profile,exercises} from './fixtures/planning.js';
// Pure service transaction-builder exercise. Real IndexedDB atomicity is covered
// separately by planning-storage-scenarios.js, not claimed by this adapter.
function fixture(state=legacyFixture(),available=()=>exercises().map(ex=>({...ex,places:['home','gym','outdoor']}))){
 const migration=migrateV1(JSON.stringify(state),null,'local:test');
 const records={...migration.records,appStates:[{...envelope('local:test','current'),profile:migration.state.profile,weekIds:migration.state.week.map(d=>d._sessionId),historyIds:migration.state.history.map(d=>d._sessionId),selectedDay:0,extensions:{}}]};
 let snapshot={entities:Object.entries(records).flatMap(([collection,values])=>values.map(value=>({collection,id:value.id,value})))},id=0;
 const transact=async builder=>{const tx=builder(structuredClone(snapshot));const result=tx.changes.map(c=>({...c.record,revision:c.record.revision+1}));for(const [i,c]of tx.changes.entries()){snapshot.entities=snapshot.entities.filter(r=>r.collection!==c.collection||r.id!==c.record.id);snapshot.entities.push({collection:c.collection,id:c.record.id,value:result[i]});}return tx.result(result);};
 const service=createPlanningService({ownerId:'local:test',transact,library:{recommendable:available,resolveExerciseId:id=>id},newId:()=>`new-${++id}`,currentState:()=>null});
 return {service,read:()=>snapshot};
}
test('proposal preview preserves fixed completed/in-progress sessions in its actual after display',async()=>{
 const {service}=fixture();const p=await service.proposeWeek(profile,'2026-10-26');
 assert.equal(p.changes[0].days[0].status,'completed');assert.equal(p.changes[0].days[0].exercises[0].sets[0].kg,40);
});
test('routine proposals respect availability and preserve source history snapshots',async()=>{
 const {service,read}=fixture();const before=structuredClone(read().entities.filter(r=>r.collection==='workoutSets'));
 const days=Array.from({length:7},(_,i)=>({date:`2026-11-0${i+1}`,title:'Own',status:'pending',exercises:[{id:'squat',name:'squat',equipment:'rack',zones:[],targetReps:8,rest:90,sets:[{done:false,reps:null,kg:null}]}]}));
 await service.saveRoutine('local:test',{id:'r',revision:0,name:'Own',days});
 const p=await service.proposeRoutine('local:test','r','2026-11-09',{...profile,days:1});assert.equal(p.changes[0].days.filter(d=>d.exercises.length).length,1);
 assert.deepEqual(read().entities.filter(r=>r.collection==='workoutSets'),before);
});

test('I1 starting pending work after preview invalidates replacement without changing performed sets',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:1,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-10-26',i)))};
 state.week[1].exercises=[plannedExercise(exercises()[0])];
 const {service,read}=fixture(state);const p=await service.proposeWeek({...profile,days:1},'2026-10-26');
 const session=read().entities.find(r=>r.collection==='workoutSessions'&&r.value.date==='2026-10-27').value;
 session.status='in-progress';session.revision++;
 const set=read().entities.find(r=>r.collection==='workoutSets'&&r.value.sessionId===session.id).value;set.actual={reps:8,kg:32};set.completed=true;set.revision++;
 const before=structuredClone(read());
 await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|recalcular|context/i);
 assert.deepEqual(read(),before,'rejection leaves the performed work and plan unchanged');
});

test('I2/I4 read-only presentation and readWeek retain exact canonical planned values instead of drafts or actuals',async()=>{
 const {service,read}=fixture();
 const first=read().entities.find(r=>r.collection==='workoutSets').value;first.planned={reps:null,kg:0};first.actual={reps:9,kg:40};first.completed=true;
 const before=structuredClone(read());const loaded=await service.load();const session=loaded.sessions.find(s=>s.id===first.sessionId);
 assert.deepEqual(session.presentation.exercises[0].sets[0].planned,{reps:null,kg:0});assert.deepEqual(session.presentation.exercises[0].sets[0].actual,{reps:9,kg:40});
 const week=await service.readWeek('2026-10-26');assert.equal(week.length,7);assert.deepEqual(week[0].exercises[0].sets[0],{planned:{reps:null,kg:0},done:false,reps:null,kg:null});assert.equal(week[0]._sessionId,undefined);
 assert.deepEqual(read(),before,'reads and template projection cannot mutate canonical history');
});
test('I1 subjective-only changes do not invalidate objective context, and approved retries remain idempotent',async()=>{
 const {service,read}=fixture();const p=await service.proposeWeek(profile,'2026-11-09');
 const session=read().entities.find(r=>r.collection==='workoutSessions').value;session.legacyDay.note='Note only';session.legacyDay.exercises[0].effort=10;session.legacyDay.exercises[0].pain='knee';session.revision++;
 const approved=await service.approveProposal('local:test',p.id,0);const before=structuredClone(read());assert.deepEqual(await service.approveProposal('local:test',p.id,0),approved);assert.deepEqual(read(),before);
});
test('I1 declared muscle context changes require a new preview even without plan revision changes',async()=>{
 const {service,read}=fixture();const preview=await service.proposeWeek(profile,'2026-11-09');
 read().entities.find(r=>r.collection==='workoutSessions').value.legacyDay.exercises[0].muscles=['different-declared-muscle'];
 await assert.rejects(()=>service.approveProposal('local:test',preview.id,0),/obsoleta|recalcular/);
});

test('special mode previews preserve the original plan and stale explicit exclusions invalidate approval',async()=>{
 const {service,read}=fixture();const before=structuredClone(read().entities.filter(r=>r.collection==='workoutSessions'));
 assert.equal(typeof service.proposeSpecialModes,'function');
 const mode={name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:2};
 const previews=await service.proposeSpecialModes(mode);assert.ok(previews.length>=2&&previews.length<=3);
 assert.deepEqual(read().entities.filter(r=>r.collection==='workoutSessions'),before);
 read().entities.find(r=>r.collection==='appStates').value.profile.restrictions=['squat'];
 await assert.rejects(()=>service.approveProposal('local:test',previews[0].id,0),/obsoleta|recalcular/);
});

test('ending an approved mode proposes a separate return without restoring missed sessions automatically',async()=>{
 const {service,read}=fixture();
 const alternatives=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:2});
 await service.approveProposal('local:test',alternatives[0].id,0);
 const before=structuredClone(read().entities.filter(r=>r.collection==='workoutSessions'));
 assert.equal(typeof service.proposeModeReturn,'function');
 const back=await service.proposeModeReturn('2026-11-16');
 assert.equal(back.status,'pending');assert.equal(back.baseRevision,1);assert.ok(back.changes.length);
 assert.deepEqual(read().entities.filter(r=>r.collection==='workoutSessions'),before);
 await service.approveProposal('local:test',back.id,1);
 assert.equal((await service.load()).plan.specialMode,undefined);
});

test('special mode respects an existing session immediately after a short date range',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-16',i)))};
 state.week[0].exercises=[plannedExercise(exercises()[0])];
 const {service}=fixture(state);
 const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-15',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:1});
 for(const preview of previews)for(const change of preview.changes)for(const day of change.days??[])assert.equal(day.exercises.length,0);
});


test('special mode does not propose exercises for a different or unknown location',async()=>{
 const {service}=fixture(legacyFixture(),()=>exercises().map(ex=>({...ex,sources:ex.sources.map(source=>({...source,metadata:{...source.metadata,places:['gym']}}))})));
 const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'home',equipment:['rack'],minutes:30,days:2});
 assert.ok(previews.every(p=>p.changes.every(c=>!c.days||c.days.every(d=>d.exercises.length===0))));
});

test('special mode accepts a user-defined environment and only uses explicitly matching exercises',async()=>{
 const {service}=fixture(legacyFixture(),()=>exercises().map(ex=>({...ex,sources:ex.sources.map(source=>({...source,metadata:{...source.metadata,places:['hotel']}}))})));
 const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'hotel',equipment:['rack'],minutes:30,days:2});
 assert.ok(previews.some(p=>p.changes.some(c=>c.place==='hotel'&&c.days?.some(d=>d.exercises.length))));
});

test('switching an active special mode retains the pre-mode original references',async()=>{
 const {service}=fixture();const mode={name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:2};
 const original=(await service.load()).plan.sessionIds;const [first]=await service.proposeSpecialModes(mode);await service.approveProposal('local:test',first.id,0);
 const [second]=await service.proposeSpecialModes({...mode,name:'estrés',start:'2026-11-16',end:'2026-11-22'});await service.approveProposal('local:test',second.id,1);
 assert.deepEqual((await service.load()).plan.specialMode.originalSessionIds,original);
});

test('special mode accounts for completed work inside its range before scheduling adjacent days',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};
 state.week[1].exercises=[plannedExercise(exercises()[0])];state.week[1].status='completed';
 const {service,read}=fixture(state);const fixed=read().entities.find(r=>r.collection==='workoutSessions'&&r.value.date==='2026-11-10').value;
 const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:7});
 const days=previews[0].changes[0].days;assert.equal(days.find(d=>d.date==='2026-11-09').exercises.length,0);assert.equal(days.find(d=>d.date==='2026-11-11').exercises.length,0);
 await service.approveProposal('local:test',previews[0].id,0);assert.ok((await service.load()).plan.sessionIds.includes(fixed.id));assert.deepEqual(read().entities.find(r=>r.collection==='workoutSessions'&&r.id===fixed.id).value,fixed);
});

test('early return reviews and removes remaining scheduled mode work through the full horizon',async()=>{
 const {service}=fixture();const [mode]=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-29',place:'gym',equipment:['rack'],minutes:30,days:3});await service.approveProposal('local:test',mode.id,0);
 const before=await service.load();assert.ok(before.sessions.some(s=>s.date>='2026-11-23'&&s.status==='scheduled'));
 const back=await service.proposeModeReturn('2026-11-16');const later=before.sessions.filter(s=>s.date>='2026-11-23'&&s.date<='2026-11-29'&&s.status==='scheduled');assert.ok(later.every(s=>back.changes.some(c=>c.type==='status'&&c.sessionId===s.id&&c.status==='rest')));
 await service.approveProposal('local:test',back.id,1);const after=await service.load();assert.ok(after.sessions.filter(s=>s.date>='2026-11-23'&&s.date<='2026-11-29').every(s=>s.status==='rest'));
});

test('mode cannot use a location claimed only by an unreviewed source of the same exercise',async()=>{
 const {normalizeLibrary}=await import('../src/exercises/catalogue.js');const {reviewVideo}=await import('../src/exercises/videos.js');const {evidence}=await import('./fixtures/planning.js');
 const [ex]=normalizeLibrary([{id:'gym',sourceKey:'local:/exercises/gym.mp4',url:'/exercises/gym.mp4',metadata:{exerciseId:'same',name:'Test',equipment:[],places:['gym']}},{id:'car',sourceKey:'local:/exercises/car.mp4',url:'/exercises/car.mp4',metadata:{exerciseId:'same',name:'Test',equipment:[],places:['car']}}]);ex.videos[0]=reviewVideo(ex.videos[0].id,'validated',evidence(ex.videos[0]));
 const {service}=fixture(legacyFixture(),()=>[ex]);const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'car',equipment:[],minutes:30,days:2});
 assert.ok(previews.every(p=>p.changes.every(c=>!c.days||c.days.every(d=>!d.exercises.length))));
});

test('early return preserves completed and in-progress mode sessions and their series',async()=>{
 const {service,read}=fixture();const [mode]=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-12-06',place:'gym',equipment:['rack'],minutes:30,days:4});await service.approveProposal('local:test',mode.id,0);
 const scheduled=(await service.load()).sessions.filter(s=>s.date>='2026-11-23'&&s.status==='scheduled').slice(0,2);assert.equal(scheduled.length,2);
 for(const [i,s] of scheduled.entries()){const row=read().entities.find(r=>r.collection==='workoutSessions'&&r.id===s.id);row.value.status=i?'in-progress':'completed';const set=read().entities.find(r=>r.collection==='workoutSets'&&r.value.sessionId===s.id);set.value.actual={reps:5,kg:25};set.value.completed=true;}
 const before=structuredClone(read().entities.filter(r=>scheduled.some(s=>r.id===s.id||r.value.sessionId===s.id)));
 const back=await service.proposeModeReturn('2026-11-16');await service.approveProposal('local:test',back.id,1);
 assert.deepEqual(read().entities.filter(r=>scheduled.some(s=>r.id===s.id||r.value.sessionId===s.id)),before);
});

test('special mode does not show identical alternatives after truncating a short interval',async()=>{
 const {service}=fixture();const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-09',place:'gym',equipment:['rack'],minutes:30,days:3});
 assert.equal(new Set(previews.map(p=>JSON.stringify(p.changes))).size,previews.length);
});

test('mode approval rechecks context and identity of the exact video shown in the proposal',async()=>{
 const available=exercises();const {service}=fixture(legacyFixture(),()=>available);const [preview]=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:2});
 assert.ok(preview.changes[0].days.some(d=>d.exercises.length));for(const ex of available)for(const source of ex.sources)source.metadata.places=['home'];
 await assert.rejects(()=>service.approveProposal('local:test',preview.id,0),/Vídeo|disponible/);
});

test('return between disjoint modes preserves unrelated approved sessions in the gap',async()=>{
 const {service}=fixture();const mode={name:'viaje',place:'gym',equipment:['rack'],minutes:30,days:3};
 const [first]=await service.proposeSpecialModes({...mode,start:'2026-11-01',end:'2026-11-07'});await service.approveProposal('local:test',first.id,0);
 const normal=await service.proposeWeek({...profile,days:3},'2026-11-23');await service.approveProposal('local:test',normal.id,1);
 const before=await service.load();const unrelated=before.sessions.filter(s=>s.date>='2026-11-23'&&s.date<='2026-11-29'&&s.status==='scheduled');assert.ok(unrelated.length);
 const [second]=await service.proposeSpecialModes({...mode,start:'2026-12-01',end:'2026-12-12'});await service.approveProposal('local:test',second.id,2);
 const back=await service.proposeModeReturn('2026-11-10');await service.approveProposal('local:test',back.id,3);
 const after=await service.load();for(const session of unrelated){const actual=after.sessions.find(s=>s.id===session.id);assert.ok(actual);assert.equal(actual.status,'scheduled');}
});

test('return preview preserves ordinary approved work in its first week',async()=>{
 const {service}=fixture();const mode={name:'viaje',place:'gym',equipment:['rack'],minutes:30,days:3};const [first]=await service.proposeSpecialModes({...mode,start:'2026-11-01',end:'2026-11-07'});await service.approveProposal('local:test',first.id,0);
 const normal=await service.proposeWeek({...profile,days:3},'2026-11-23');await service.approveProposal('local:test',normal.id,1);const before=await service.load();const ordinary=before.sessions.filter(s=>s.date>='2026-11-23'&&s.date<='2026-11-29');
 const [second]=await service.proposeSpecialModes({...mode,start:'2026-12-01',end:'2026-12-12'});await service.approveProposal('local:test',second.id,2);const back=await service.proposeModeReturn('2026-11-23');await service.approveProposal('local:test',back.id,3);
 const after=await service.load();for(const s of ordinary)assert.deepEqual(after.sessions.find(x=>x.id===s.id),s);
});

test('contextual approval rejects a replaced asset even if the same video ID was freshly reviewed',async()=>{
 const {reviewVideo}=await import('../src/exercises/videos.js');const {evidence}=await import('./fixtures/planning.js');const available=exercises();const {service}=fixture(legacyFixture(),()=>available);const [preview]=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:2});
 for(const ex of available){const video={...ex.videos[0],contentHash:'changed'};ex.sources[0].contentHash='changed';ex.videos=[reviewVideo(video.id,'validated',evidence(video))];}
 await assert.rejects(()=>service.approveProposal('local:test',preview.id,0),/Vídeo|disponible/);
});

test('one-day mode return replaces only generated display fillers and starts at the requested date',async()=>{
 const state=legacyFixture();state.profile.equipment=['rack'];state.profile.restrictions=[];const {service,read}=fixture(state);const [mode]=await service.proposeSpecialModes({name:'viaje',start:'2026-11-16',end:'2026-11-16',place:'gym',equipment:['rack'],minutes:30,days:2});await service.approveProposal('local:test',mode.id,0);assert.ok((await service.load()).sessions.every(s=>!s.displayPlaceholder),'display fillers must not appear as planned sessions');
 const back=await service.proposeModeReturn('2026-11-17');assert.ok(back.changes.some(c=>c.days?.find(d=>d.date==='2026-11-20'&&d.exercises.length)),'safe return day should be available');
 await service.approveProposal('local:test',back.id,1);const loaded=await service.load();assert.ok(loaded.sessions.some(s=>s.date==='2026-11-20'&&s.status==='scheduled'));assert.equal(loaded.plan.sessionIds.includes(mode.id+':rest:2026-11-17'),false);const first=read().entities.find(r=>r.collection==='appStates').value.weekIds[0];assert.equal(read().entities.find(r=>r.collection==='workoutSessions'&&r.id===first).value.date,'2026-11-17');
});
