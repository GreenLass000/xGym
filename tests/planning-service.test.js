import {emptyDay,addDays,plannedExercise,proposeBlock} from '../src/planning/planner.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPlanningService} from '../src/planning/proposals.js';
import {migrateV1,envelope} from '../src/data/migration.js';
import {legacyFixture} from './fixtures/legacy.js';
import {profile,exercises} from './fixtures/planning.js';
// Pure service transaction-builder exercise. Real IndexedDB atomicity is covered
// separately by planning-storage-scenarios.js, not claimed by this adapter.
function fixture(state=legacyFixture(),available=()=>exercises().map(ex=>({...ex,places:['home','gym','outdoor']})),calculate,libraryOverride){
 const migration=migrateV1(JSON.stringify(state),null,'local:test');
 const records={...migration.records,appStates:[{...envelope('local:test','current'),profile:migration.state.profile,weekIds:migration.state.week.map(d=>d._sessionId),historyIds:migration.state.history.map(d=>d._sessionId),selectedDay:0,extensions:{}}]};
 let snapshot={entities:Object.entries(records).flatMap(([collection,values])=>values.map(value=>({collection,id:value.id,value})))},id=0;
 const transact=async builder=>{const tx=await builder(structuredClone(snapshot));const result=tx.changes.map(c=>({...c.record,revision:c.record.revision+1}));for(const [i,c]of tx.changes.entries()){snapshot.entities=snapshot.entities.filter(r=>r.collection!==c.collection||r.id!==c.record.id);snapshot.entities.push({collection:c.collection,id:c.record.id,value:result[i]});}return tx.result(result);};
 const service=createPlanningService({ownerId:'local:test',transact,calculate,library:libraryOverride??{recommendable:available,resolveExerciseId:id=>id},newId:()=>`new-${++id}`,currentState:()=>null});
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

test('weekly alternatives are persisted independently and approving one invalidates its siblings',async()=>{
 const {service,read}=fixture();const p=await service.proposeWeek(profile,'2026-11-09');
 assert.ok(p.alternatives.length);const alt=p.alternatives[0];assert.notEqual(alt.id,p.id);assert.ok(alt.comparison.length);
 assert.equal(read().entities.filter(r=>r.collection==='planProposals').length,1+p.alternatives.length);
 const applied=await service.approveProposal('local:test',alt.id,0);assert.deepEqual(await service.approveProposal('local:test',alt.id,0),applied);
 await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|cancelada|recalcular/i);
});
test('weekly proposal becomes stale when the reviewed video or objective profile changes',async()=>{
 for(const mutation of ['video','profile']){
  const available=exercises();const {service,read}=fixture(legacyFixture(),()=>available);const p=await service.proposeWeek(profile,'2026-11-09');
  if(mutation==='video')available[0].videos[0].reviewedAt='2026-12-01T00:00:00.000Z';
  else read().entities.find(r=>r.collection==='appStates').value.profile.days=6;
  const before=structuredClone(read());await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|recalcular|vídeo/i);assert.deepEqual(read(),before);
 }
});
test('approval preserves fixed rest and blocked empty sessions without duplicates',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};
 const {service,read}=fixture(state);const fixed=read().entities.filter(r=>r.collection==='workoutSessions').slice(0,2).map(r=>r.value);fixed[0].protected=true;fixed[1].status='scheduled';fixed[1].blocked=true;
 const p=await service.proposeWeek(profile,'2026-11-09');await service.approveProposal('local:test',p.id,0);const sessions=(await service.load()).sessions;
 for(const s of fixed){assert.equal(sessions.filter(x=>x.date===s.date).length,1);assert.ok(sessions.some(x=>x.id===s.id));}
});
test('approval retains proposed planned load without writing actual values',async()=>{
 const available=exercises().map(e=>({...e,sources:e.sources.map(source=>({...source,metadata:{...source.metadata,variant:'standard'}}))}));const {service,read}=fixture(legacyFixture(),()=>available);
 for(const [i,date] of ['2026-10-25','2026-10-28','2026-11-01'].entries()){
  const id=`history-${i}`,setId=`set-${i}`;const ex=plannedExercise(available[0]);ex.variant='standard';
  const session={...envelope('local:test',id),date,status:'completed',place:'gym',planRevision:0,setIds:[setId],legacyDay:{date,exercises:[ex]}};
  const set={...envelope('local:test',setId),sessionId:id,exerciseId:ex.id,exerciseIndex:0,order:0,variant:'standard',equipment:['rack'],planned:{reps:8,kg:40},actual:{reps:8,kg:40},completed:true};
  read().entities.push({collection:'workoutSessions',id,value:session},{collection:'workoutSets',id:setId,value:set});
 }
 const p=await service.proposeWeek(profile,'2026-11-09');const day=p.changes[0].days.find(d=>d.exercises.some(e=>e.id===available[0].id&&e.sets[0].planned?.kg===42));assert.ok(day,JSON.stringify(p.changes[0].days.flatMap(d=>d.exercises.map(e=>({id:e.id,variant:e.variant,progression:e.progression,sets:e.sets})))));
 await service.approveProposal('local:test',p.id,0);const session=(await service.load()).sessions.find(s=>s.date===day.date);const set=read().entities.find(r=>r.collection==='workoutSets'&&r.value.sessionId===session.id&&r.value.exerciseId===available[0].id).value;
 assert.deepEqual(set.planned,{reps:8,kg:42});assert.deepEqual(set.actual,{reps:null,kg:null});
});

test('tampered comparison and legacy proposals cannot be approved',async()=>{
 for(const field of ['comparison','inputFingerprint']){
  const {service,read}=fixture();const p=await service.proposeWeek(profile,'2026-11-09');const stored=read().entities.find(r=>r.collection==='planProposals'&&r.id===p.id).value;
  if(field==='comparison')stored.comparison[0].after=null;else delete stored.inputFingerprint;
  const before=structuredClone(read());await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/Propuesta obsoleta/);assert.deepEqual(read(),before);
 }
});
test('a changed set or exercise alias invalidates a weekly preview',async()=>{
 for(const field of ['set','alias']){
  const {service,read}=fixture();let p=await service.proposeWeek(profile,'2026-11-09');
  if(field==='set')read().entities.find(r=>r.collection==='workoutSets').value.planned.kg=55;
  else {const set=read().entities.find(r=>r.collection==='workoutSets').value;set.exerciseId='alternate';}
  await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/Propuesta obsoleta/);
 }
});

test('progression approval changes only matching variant, equipment and target',async()=>{
 const available=exercises();const {service,read}=fixture(legacyFixture(),()=>available);const exercise=available[0];
 const add=(id,date,status,variant,equipment,reps)=>{
  const ex=plannedExercise(exercise);ex.variant=variant;ex.equipment=equipment;const setId=id+'-set';
  const session={...envelope('local:test',id),date,status,place:'gym',planRevision:0,setIds:[setId],legacyDay:{date,exercises:[ex]}};
  const set={...envelope('local:test',setId),sessionId:id,exerciseId:exercise.id,exerciseIndex:0,order:0,variant,equipment,planned:{reps,kg:40},actual:{reps:status==='completed'?8:null,kg:status==='completed'?40:null},completed:status==='completed'};
  read().entities.push({collection:'workoutSessions',id,value:session},{collection:'workoutSets',id:setId,value:set});return set;
 };
 for(const [i,date] of ['2026-10-25','2026-10-28','2026-11-01'].entries())add(`hist-${i}`,date,'completed','standard',['rack'],8);
 const matching=add('future-a','2026-11-10','scheduled','standard',['rack'],8);const wrongVariant=add('future-b','2026-11-12','scheduled','other',['rack'],8);const wrongEquipment=add('future-c','2026-11-14','scheduled','standard',['other'],8);const wrongTarget=add('future-d','2026-11-16','scheduled','standard',['rack'],10);
 const plan={...envelope('local:test','current'),sessionIds:read().entities.filter(r=>r.collection==='workoutSessions').map(r=>r.id)};read().entities.push({collection:'plans',id:'current',value:plan});
 const p=await service.suggestProgression({exerciseId:exercise.id,variant:'standard',equipment:['rack'],targetReps:8,asOfDate:'2026-11-09'});assert.equal(p.changes[0].planned.kg,42);
 await service.approveProposal('local:test',p.id,0);const get=id=>read().entities.find(r=>r.collection==='workoutSets'&&r.id===id).value;
 assert.equal(get(matching.id).planned.kg,42);for(const set of [wrongVariant,wrongEquipment,wrongTarget])assert.equal(get(set.id).planned.kg,40);
});

test('daily comparison exposes selected video and evidence references with its own reasons',async()=>{
 const {service}=fixture();const p=await service.proposeWeek(profile,'2026-11-09');const day=p.changes[0].days.find(d=>d.exercises.length);const entry=p.comparison.find(c=>c.date===day.date);
 assert.deepEqual(entry.reasons,day.reasons??[]);assert.ok(entry.sourceIds.includes(day.exercises[0].video.id));
});

test('implicit empty days can be planned and replanned after approval',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service}=fixture(state);
 const first=await service.proposeWeek(profile,'2026-11-09');assert.ok(first.changes[0].days.some(d=>d.exercises.length));await service.approveProposal('local:test',first.id,0);
 const second=await service.proposeWeek({...profile,days:2},'2026-11-09');assert.ok(second.changes[0].days.some(d=>d.exercises.length&&!d.preserved));await service.approveProposal('local:test',second.id,1);
});

test('weekly approval persists the exact contextual video and per-day location and equipment',async()=>{
 for(const place of ['gym','home']){
  const available=exercises().map(e=>({...e,sources:e.sources.map(s=>({...s,metadata:{...s.metadata,places:[place]}}))}));
  const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state,()=>available);
  const contextual={...profile,days:1,equipment:[],availableDates:['2026-11-09'],dayContexts:{'2026-11-09':{place,equipment:['rack']}}};const p=await service.proposeWeek(contextual,'2026-11-09');const day=p.changes[0].days.find(d=>d.exercises.length);assert.equal(day.date,'2026-11-09');
  assert.equal(day.place,place);assert.equal(p.comparison.find(row=>row.date===day.date).after.place,place);assert.ok(day.exercises[0].video.assetIdentity);assert.equal(day.exercises[0].video.context.place,place);assert.deepEqual(day.exercises[0].video.context.equipment,['rack']);
  await service.approveProposal('local:test',p.id,0);const session=(await service.load()).sessions.find(s=>s.date===day.date);assert.equal(session.place,place);assert.deepEqual(session.legacyDay.exercises[0].video,day.exercises[0].video);assert.ok(read());
 }
});

test('progression infers only an unambiguous identity and preserves drafts and protected work',async()=>{
 for(const ambiguous of [false,true]){
  const available=exercises();const {service,read}=fixture(legacyFixture(),()=>available);const exercise=available[0];
  const add=(id,date,status,variant,protectedSession=false)=>{
   const ex=plannedExercise(exercise);ex.variant=variant;const setId=id+'-set';
   const session={...envelope('local:test',id),date,status,place:'gym',planRevision:0,setIds:[setId],legacyDay:{date,exercises:[ex]},...(protectedSession?{protected:true}:{})};
   const set={...envelope('local:test',setId),sessionId:id,exerciseId:exercise.id,exerciseIndex:0,order:0,variant,equipment:['rack'],planned:{reps:8,kg:40},draft:{reps:6,kg:37},actual:{reps:status==='completed'?8:null,kg:status==='completed'?40:null},completed:status==='completed'};
   read().entities.push({collection:'workoutSessions',id,value:session},{collection:'workoutSets',id:setId,value:set});return setId;
  };
  for(const [i,date] of ['2026-10-25','2026-10-28','2026-11-01'].entries())add(`hist-${i}`,date,'completed','standard');
  if(ambiguous)add('other','2026-11-02','completed','other');
  const normal=add('future-a','2026-11-10','scheduled','standard'),locked=add('future-b','2026-11-12','scheduled','standard',true);
  delete read().entities.find(r=>r.collection==='workoutSets'&&r.id===normal).value.equipment;
  read().entities.push({collection:'plans',id:'current',value:{...envelope('local:test','current'),sessionIds:read().entities.filter(r=>r.collection==='workoutSessions').map(r=>r.id)}});
  const p=await service.suggestProgression({exerciseId:exercise.id,targetReps:8,asOfDate:'2026-11-09'});
  if(ambiguous){assert.equal(p.changes.length,0);continue;}
  assert.equal(p.changes[0].planned.kg,42);assert.equal(p.comparison.length,1);assert.ok(p.comparison[0].sourceIds.includes('future-a'));assert.ok(p.comparison[0].sourceIds.includes(normal));assert.equal(p.comparison[0].before.exercises[0].sets[0].planned.kg,40);assert.equal(p.comparison[0].after.exercises[0].sets[0].planned.kg,42);await service.approveProposal('local:test',p.id,0);
  const get=id=>read().entities.find(r=>r.collection==='workoutSets'&&r.id===id).value;assert.equal(get(normal).planned.kg,42);assert.deepEqual(get(normal).draft,{reps:6,kg:37});assert.equal(get(locked).planned.kg,40);
 }
});

test('a rest explicitly chosen through rescheduling remains fixed on subsequent planning',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};state.week[0].exercises=[plannedExercise(exercises()[0])];const {service}=fixture(state);const original=(await service.load()).sessions.find(s=>s.date==='2026-11-09');
 const choices=await service.proposeReschedule({sessionId:original.id,fromDate:'2026-11-09',toDate:'2026-11-09'});const rest=choices.find(p=>p.changes[0].status==='rest');await service.approveProposal('local:test',rest.id,0);
 const next=await service.proposeWeek(profile,'2026-11-09');assert.equal(next.changes[0].days[0].preserved,true);await service.approveProposal('local:test',next.id,1);assert.ok((await service.load()).sessions.some(s=>s.id===original.id&&s.status==='rest'));
});

test('rescheduling cannot move a protected session or displace a protected rest',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};state.week[0].exercises=[plannedExercise(exercises()[0])];const {service,read}=fixture(state);const all=read().entities.filter(r=>r.collection==='workoutSessions').map(r=>r.value);const source=all[0],rest=all[2];rest.protected=true;
 const proposals=await service.proposeReschedule({sessionId:source.id,fromDate:rest.date,toDate:rest.date});assert.ok(!proposals.some(p=>p.changes[0].type==='move'));
 source.blocked=true;await assert.rejects(()=>service.proposeReschedule({sessionId:source.id,fromDate:'2026-11-12',toDate:'2026-11-12'}),/protegida|bloqueada/i);
});

test('changing whether a rest is explicit invalidates a preview without a plan revision',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state);const p=await service.proposeWeek(profile,'2026-11-09');
 const rest=read().entities.find(r=>r.collection==='workoutSessions'&&r.value.date==='2026-11-09').value;rest.explicitRest=true;
 await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/Propuesta obsoleta/);
});

test('progression with no eligible pending series has no actionable change or misleading comparison',async()=>{
 const {service,read}=fixture();const available=exercises();const exercise=available[0];
 for(const [i,date] of ['2026-10-25','2026-10-28','2026-11-01'].entries()){
  const id=`eligible-history-${i}`,setId=`eligible-set-${i}`,ex=plannedExercise(exercise);ex.variant='standard';
  read().entities.push({collection:'workoutSessions',id,value:{...envelope('local:test',id),date,status:'completed',place:'gym',planRevision:0,setIds:[setId],legacyDay:{date,exercises:[ex]}}},{collection:'workoutSets',id:setId,value:{...envelope('local:test',setId),sessionId:id,exerciseId:exercise.id,exerciseIndex:0,order:0,variant:'standard',equipment:['rack'],planned:{reps:8,kg:40},actual:{reps:8,kg:40},completed:true}});
 }
 const p=await service.suggestProgression({exerciseId:exercise.id,targetReps:8,asOfDate:'2026-11-09'});assert.deepEqual(p.changes,[]);assert.deepEqual(p.comparison,[]);
});

test('progression matches multi-equipment evidence only on the correct legacy exercise',async()=>{
 for(const mismatched of [false,true]){
  const available=exercises().map(e=>({...e,equipment:['rack','bench']}));const {service,read}=fixture(legacyFixture(),()=>available);const exercise=available[0];
  for(const [i,date] of ['2026-10-25','2026-10-28','2026-11-01'].entries()){
   const id=`multi-history-${i}`,setId=`multi-set-${i}`,ex=plannedExercise(exercise);ex.variant='standard';
   read().entities.push({collection:'workoutSessions',id,value:{...envelope('local:test',id),date,status:'completed',place:'gym',planRevision:0,setIds:[setId],legacyDay:{date,exercises:[ex]}}},{collection:'workoutSets',id:setId,value:{...envelope('local:test',setId),sessionId:id,exerciseId:exercise.id,exerciseIndex:0,order:0,variant:'standard',equipment:['rack','bench'],planned:{reps:8,kg:40},actual:{reps:8,kg:40},completed:true}});
  }
  const id='multi-future',setId='multi-future-set',ex=plannedExercise(exercise);ex.variant='standard';if(mismatched)ex.id='another-exercise';
  read().entities.push({collection:'workoutSessions',id,value:{...envelope('local:test',id),date:'2026-11-10',status:'scheduled',place:'gym',planRevision:0,setIds:[setId],legacyDay:{date:'2026-11-10',exercises:[ex]}}},{collection:'workoutSets',id:setId,value:{...envelope('local:test',setId),sessionId:id,exerciseId:exercise.id,exerciseIndex:0,order:0,variant:'standard',planned:{reps:8,kg:40},actual:{reps:null,kg:null},completed:false}});
  read().entities.push({collection:'plans',id:'current',value:{...envelope('local:test','current'),sessionIds:read().entities.filter(r=>r.collection==='workoutSessions').map(r=>r.id)}});
  const p=await service.suggestProgression({exerciseId:exercise.id,targetReps:8,asOfDate:'2026-11-09'});
  if(mismatched){assert.equal(p.changes.length,0);continue;}
  assert.equal(p.comparison[0].after.exercises[0].sets[0].planned.kg,42);await service.approveProposal('local:test',p.id,0);assert.equal(read().entities.find(r=>r.collection==='workoutSets'&&r.id===setId).value.planned.kg,42);
 }
});

test('rescheduling skips blocked and incompatible dates while preserving the explicit exercise video',async()=>{
 const state={profile:{...profile,name:'Test',blockedDates:['2026-11-11'],dayContexts:{'2026-11-12':{place:'home',equipment:[]},'2026-11-13':{place:'gym',equipment:['rack']}}},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};state.week[0].exercises=[plannedExercise(exercises()[0])];const {service}=fixture(state);const session=(await service.load()).sessions.find(s=>s.date==='2026-11-09');
 const choices=await service.proposeReschedule({sessionId:session.id,fromDate:'2026-11-11',toDate:'2026-11-13'});assert.deepEqual(choices.filter(p=>p.changes[0].type==='move').map(p=>p.changes[0].date),['2026-11-13']);await service.approveProposal('local:test',choices[0].id,0);assert.ok((await service.load()).sessions.some(s=>s.id===session.id&&s.date==='2026-11-13'));
});

test('routine preview and approval respect blocked dates and per-day place, equipment and exact video',async()=>{
 const available=exercises().map(e=>({...e,sources:e.sources.map(s=>({...s,metadata:{...s.metadata,places:['home']}}))}));const {service}=fixture(legacyFixture(),()=>available);
 const days=Array.from({length:7},(_,i)=>({date:addDays('2026-11-09',i),title:'Own',status:'pending',exercises:[{id:'squat',name:'squat',equipment:'rack',zones:[],targetReps:8,rest:90,sets:[{done:false,reps:null,kg:null}]}]}));await service.saveRoutine('local:test',{id:'daily-routine',revision:0,name:'Own',days});
 const p=await service.proposeRoutine('local:test','daily-routine','2026-11-09',{...profile,days:2,equipment:[],availableDates:['2026-11-09','2026-11-10'],blockedDates:['2026-11-09'],dayContexts:{'2026-11-10':{place:'home',equipment:['rack']}}});const planned=p.changes[0].days.filter(d=>d.exercises.length);assert.deepEqual(planned.map(d=>d.date),['2026-11-10']);assert.equal(planned[0].place,'home');assert.ok(planned[0].exercises[0].video.assetIdentity);assert.equal(planned[0].exercises[0].video.context.place,'home');
 await service.approveProposal('local:test',p.id,0);const session=(await service.load()).sessions.find(s=>s.date==='2026-11-10');assert.equal(session.place,'home');assert.deepEqual(session.legacyDay.exercises[0].video,planned[0].exercises[0].video);
});

test('routine preview never silently replaces an explicitly chosen video',async()=>{
 const {service}=fixture();const day={date:'2026-11-09',title:'Own',status:'pending',exercises:[{id:'squat',name:'squat',video:{id:'explicit-other-video',url:null},equipment:'rack',zones:[],targetReps:8,rest:90,sets:[{done:false,reps:null,kg:null}]}]};await service.saveRoutine('local:test',{id:'explicit-video',revision:0,name:'Own',days:[day]});
 const p=await service.proposeRoutine('local:test','explicit-video','2026-11-09',profile);assert.deepEqual(p.changes,[]);
});

test('rescheduling does not fit a multi-exercise session into insufficient daily minutes',async()=>{
 const state={profile:{...profile,name:'Test',dayContexts:{'2026-11-12':{minutes:10}}},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};state.week[0].exercises=exercises().slice(0,2).map(ex=>plannedExercise(ex));const {service}=fixture(state);const session=(await service.load()).sessions.find(s=>s.date==='2026-11-09');
 const choices=await service.proposeReschedule({sessionId:session.id,fromDate:'2026-11-12',toDate:'2026-11-12'});assert.ok(choices.every(p=>p.changes[0].type!=='move'));
});

function addDurationHistory(read, exercise=exercises()[0], seconds=420, place='gym') {
 const ex=plannedExercise(exercise);const id='duration-history',setIds=ex.sets.map((_,i)=>`${id}-${i}`);
 read().entities.push({collection:'workoutSessions',id,value:{...envelope('local:test',id),date:'2026-10-01',status:'completed',place,elapsed:seconds,planRevision:0,setIds,legacyDay:{date:'2026-10-01',exercises:[ex]}}});
 for(const [i,setId] of setIds.entries())read().entities.push({collection:'workoutSets',id:setId,value:{...envelope('local:test',setId),sessionId:id,exerciseId:ex.id,exerciseIndex:0,order:i,equipment:['rack'],planned:{reps:8,kg:null},actual:{reps:8,kg:20},completed:true}});
 return ex;
}
test('correcting completed active time invalidates an existing preview',async()=>{
 const {service,read}=fixture();addDurationHistory(read);const p=await service.proposeWeek(profile,'2026-11-09');
 read().entities.find(r=>r.id==='duration-history').value.elapsed=480;
 await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|recalcular/i);
});
test('routine fits historical duration into eight minutes and persists the estimate',async()=>{
 const {service,read}=fixture();const ex=addDurationHistory(read);await service.saveRoutine('local:test',{id:'duration-routine',revision:0,name:'Routine',days:[{date:'2026-11-09',title:'Own',status:'pending',exercises:[ex]}]});
 const p=await service.proposeRoutine('local:test','duration-routine','2026-11-09',{...profile,days:1,minutes:8});const day=p.changes[0].days[0];assert.equal(day.exercises.length,1);assert.equal(day.plannedMinutes,7);assert.match(day.reasons.join(' '),/historial/i);
 await service.approveProposal('local:test',p.id,0);assert.equal((await service.load()).sessions.find(s=>s.date===day.date).legacyDay.plannedMinutes,7);
});
test('rescheduling uses historical duration and keeps the complete session on approval',async()=>{
 const state={profile:{...profile,name:'Test',dayContexts:{'2026-11-12':{minutes:8}}},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};state.week[0].exercises=[plannedExercise(exercises()[0])];const {service,read}=fixture(state);addDurationHistory(read);const source=(await service.load()).sessions.find(s=>s.date==='2026-11-09');
 const choices=await service.proposeReschedule({sessionId:source.id,fromDate:'2026-11-12',toDate:'2026-11-12'});const move=choices.find(p=>p.changes[0].type==='move');assert.ok(move);assert.equal(move.changes[0].plannedMinutes,7);assert.match(move.reasons.join(' '),/historial/i);
 await service.approveProposal('local:test',move.id,0);const moved=(await service.load()).sessions.find(s=>s.id===source.id);assert.equal(moved.legacyDay.plannedMinutes,7);assert.equal(moved.presentation.exercises[0].sets.length,3);
});

test('weekly approval accepts a seven-minute historical estimate in an eight-minute day',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state);addDurationHistory(read);const p=await service.proposeWeek({...profile,days:1,minutes:8},'2026-11-09');const day=p.changes[0].days.find(d=>d.exercises.length);assert.ok(day);assert.equal(day.plannedMinutes,7);assert.match(day.reasons.join(' '),/historial/i);await service.approveProposal('local:test',p.id,0);assert.equal((await service.load()).sessions.find(s=>s.date===day.date).legacyDay.plannedMinutes,7);
});
test('special mode uses duration history for its effective location',async()=>{
 const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state);addDurationHistory(read,exercises()[0],420,'gym');const previews=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:8,days:1});const day=previews.flatMap(p=>p.changes.flatMap(c=>c.days??[])).find(d=>d.exercises.length);assert.ok(day);assert.equal(day.plannedMinutes,7);assert.match(day.reasons.join(' '),/historial/i);
});

test('return from a mode uses the effective daily location for history and video',async()=>{
 const state={profile:{...profile,name:'Test',dayContexts:{'2026-11-16':{place:'home',minutes:8}},availableDates:['2026-11-16']},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state);addDurationHistory(read,exercises()[0],420,'home');const options=await service.proposeSpecialModes({name:'viaje',start:'2026-11-09',end:'2026-11-15',place:'gym',equipment:['rack'],minutes:30,days:1});await service.approveProposal('local:test',options[0].id,0);
 const back=await service.proposeModeReturn('2026-11-16');const day=back.changes.flatMap(c=>c.days??[]).find(d=>d.exercises.length);assert.ok(day);assert.equal(day.plannedMinutes,7);assert.equal(day.exercises[0].video.context.place,'home');await service.approveProposal('local:test',back.id,1);
});

test('changing duplicate-source identity invalidates a duration-based proposal',async()=>{
 for(const source of ['session','record']){
  const state={profile:{...profile,name:'Test'},selectedDay:0,history:[],week:Array.from({length:7},(_,i)=>emptyDay(addDays('2026-11-09',i)))};const {service,read}=fixture(state);addDurationHistory(read);
  const first=read().entities.find(r=>r.id==='duration-history').value;const second=structuredClone(first);second.id='duration-history-2';second.date='2026-10-04';second.setIds=first.setIds.map(id=>`${id}-2`);
  for(const [i,id] of first.setIds.entries()){const set=structuredClone(read().entities.find(r=>r.id===id).value);set.id=second.setIds[i];set.sessionId=second.id;read().entities.push({collection:'workoutSets',id:set.id,value:set});}
  if(source==='session'){first.sourceIdentity='first';second.sourceIdentity='second';}
  else {for(const [session,identity] of [[first,'first'],[second,'second']]){session.sourceRecordId=`source-${session.id}`;read().entities.push({collection:'sourceRecords',id:session.sourceRecordId,value:{...envelope('local:test',session.sourceRecordId),sessionId:session.id,identity}});}}
  read().entities.push({collection:'workoutSessions',id:second.id,value:second});const p=await service.proposeWeek({...profile,days:1,minutes:8},'2026-11-09');assert.ok(p.changes[0].days.some(day=>day.exercises.length));
  if(source==='session')second.sourceIdentity='first';else read().entities.find(r=>r.id===second.sourceRecordId).value.identity='first';
  await assert.rejects(()=>service.approveProposal('local:test',p.id,0),/obsoleta|recalcular/i);
 }
});
test('routine reasons distinguish duration cuts, weekly quota and an empty source day',async()=>{
 const {service}=fixture();const available=exercises();const first=plannedExercise(available[0]),second=plannedExercise(available[1]);
 await service.saveRoutine('local:test',{id:'reason-routine',revision:0,name:'Reasons',days:[{date:'2026-11-09',title:'A',status:'pending',exercises:[first,second]},{date:'2026-11-10',title:'B',status:'pending',exercises:[first]},{date:'2026-11-11',title:'C',status:'pending',exercises:[]}]});
 const p=await service.proposeRoutine('local:test','reason-routine','2026-11-09',{...profile,days:1,minutes:10});const [cut,quota,empty]=p.changes[0].days;assert.equal(cut.exercises.length,1);assert.match(cut.reasons.join(' '),/tiempo/i);assert.match(quota.reasons.join(' '),/cupo/i);assert.doesNotMatch(quota.reasons.join(' '),/tiempo/i);assert.match(empty.reasons.join(' '),/vacía|sin ejercicios|no contiene ejercicios/i);assert.doesNotMatch(empty.reasons.join(' '),/tiempo/i);
});

test('proposal uses the caller profile captured before asynchronous calculation',async()=>{
 let release,started;const ready=new Promise(resolve=>started=resolve);
 const calculate=async (...args)=>{started();await new Promise(resolve=>release=resolve);return proposeBlock(...args);};
 const {service}=fixture(undefined,undefined,calculate);const input=structuredClone(profile);
 const pending=service.proposeWeek(input,'2026-11-09');await ready;input.days=1;input.equipment.push('changed');release();
 const preview=await pending;assert.equal(preview.profile.days,profile.days);assert.deepEqual(preview.profile.equipment,profile.equipment);
});

test('unchanged library republication does not invalidate a calculation, but historical aliases do',async()=>{
 for(const change of ['unchanged','raw','canonical']){
  let release,started,version=0,alias=false;const ready=new Promise(resolve=>started=resolve);
  const calculate=async (...args)=>{started();await new Promise(resolve=>release=resolve);return proposeBlock(...args);};
  const catalogue=exercises().map(ex=>({...ex,places:['home','gym','outdoor']}));
  const library={recommendable:()=>structuredClone(catalogue),publicationStamp:()=>version,resolveExerciseId:id=>alias&&id===(change==='raw'?'historical-raw':'historical-canonical')?'squat':id};
  const {service,read}=fixture(undefined,undefined,calculate,library);
  const set=read().entities.find(row=>row.collection==='workoutSets').value;set.exerciseId='historical-raw';set.canonicalExerciseId='historical-canonical';const before=structuredClone(read());
  const pending=service.proposeWeek(profile,'2026-11-09');await ready;
  version++;alias=change!=='unchanged';release();
  if(change==='unchanged')assert.ok((await pending).id);
  else {await assert.rejects(pending,/Biblioteca modificada/);assert.deepEqual(read(),before);}
 }
});

test('canonical-only resolution changes after preview invalidate approval',async()=>{
 let alias=false;const catalogue=exercises().map(ex=>({...ex,places:['home','gym','outdoor']}));
 const library={recommendable:()=>catalogue,resolveExerciseId:id=>alias&&id==='historical-canonical'?'squat':id};
 const {service,read}=fixture(undefined,undefined,undefined,library);const set=read().entities.find(row=>row.collection==='workoutSets').value;
 set.exerciseId='historical-raw';set.canonicalExerciseId='historical-canonical';
 const preview=await service.proposeWeek(profile,'2026-11-09');alias=true;
 await assert.rejects(service.approveProposal('local:test',preview.id,0),/obsoleta|recalcular/i);
});

test('calendar history includes completed Harbiz sessions outside active planning without making them selectable',async()=>{
 const {service,read}=fixture();const snapshot=read();const original=snapshot.entities.find(row=>row.collection==='workoutSessions'&&row.value.status==='completed').value;
 const imported={...structuredClone(original),id:'remote-history',origin:'harbiz',readOnlySource:true,date:'2025-11-20',setIds:[]};
 snapshot.entities.push({collection:'workoutSessions',id:imported.id,value:imported});
 const loaded=await service.load();assert.ok(!loaded.sessions.some(s=>s.id===imported.id));assert.equal(loaded.historySessions.find(s=>s.id===imported.id).origin,'harbiz');
 const before=structuredClone(snapshot);await service.readWeek(imported.date);assert.deepEqual(snapshot,before);
});
