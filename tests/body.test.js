import test from 'node:test';
import assert from 'node:assert/strict';
import * as issues from '../src/body/issues.js';

test('a body issue records the selected side, subzone and user-marked alarm without changing a plan',()=>{
 assert.equal(typeof issues.recordIssue,'function');
 const issue=issues.recordIssue('owner',{id:'i1',side:'back',zone:'espalda',subzone:'lumbar',intensity:4,type:'tensión',alarm:true,updatedAt:'2026-01-01T00:00:00.000Z'});
 assert.equal(issue.side,'back'); assert.equal(issue.subzone,'lumbar'); assert.equal(issue.alarm,true); assert.equal(issue.ownerId,'owner');
 assert.equal('plan' in issue,false);
});

test('alarm blocks all exercise proposals and restrictions and video review gate normal suggestions',async()=>{
 const {suggestWildcards}=await import('../src/body/wildcards.js');
 const {exercises}=await import('./fixtures/planning.js');
 assert.equal(typeof suggestWildcards,'function');
 const options=exercises().map(ex=>({...ex,wildcardZones:['espalda'],places:['gym']}));
 assert.deepEqual(suggestWildcards({alarm:true},{equipment:['rack'],restrictions:[],place:'gym',minutes:30},options),[]);
 const selected=suggestWildcards({alarm:false,zone:'espalda'},{equipment:['rack'],restrictions:['squat'],place:'gym',minutes:30},[...options,{...options[0],id:'pending',videos:[]}]);
 assert.deepEqual(selected.map(x=>x.exercise.id),['press','row']);
});

test('special mode proposes rest changes for pending sessions without changing the original plan',async()=>{
 const {proposeSpecialMode}=await import('../src/body/wildcards.js');
 assert.equal(typeof proposeSpecialMode,'function');
 const plan={ownerId:'owner',revision:3,sessions:[{id:'s1',date:'2026-01-01',status:'scheduled'},{id:'s2',date:'2026-01-02',status:'completed'}]};
 const before=structuredClone(plan);
 const proposal=proposeSpecialMode(plan,{name:'viaje',start:'2026-01-01',end:'2026-01-03',place:'home',equipment:[],minutes:20});
 assert.deepEqual(plan,before);assert.equal(proposal.baseRevision,3);assert.equal(proposal.status,'pending');
 assert.deepEqual(proposal.changes,[{type:'status',sessionId:'s1',status:'rest'}]);
});

test('outcome validates a known rating and contains no plan changes',()=>{
 const result=issues.recordWildcardOutcome('owner','execution-1','worse');
 assert.equal(result.outcome,'worse');assert.equal(result.executionId,'execution-1');assert.equal('changes' in result,false);
 assert.throws(()=>issues.recordWildcardOutcome('owner','execution-1','unknown'));
});

test('private issue and outcome records are accepted by the shared record boundary',async()=>{
 const {validateRecord}=await import('../src/domain/model.js');
 const issue=issues.recordIssue('owner',{id:'i1',side:'front',zone:'cuello',subzone:'anterior',intensity:3,type:'tensión',alarm:false});
 assert.equal(validateRecord('bodyIssues',issue).id,'i1');
 assert.equal(validateRecord('wildcardOutcomes',issues.recordWildcardOutcome('owner','e1','worse')).outcome,'worse');
});

test('wildcard exercise candidates must explicitly support the selected zone and context',async()=>{
 const {suggestWildcards}=await import('../src/body/wildcards.js');const {exercises}=await import('./fixtures/planning.js');
 const [a,b]=exercises();a.sources[0].metadata.wildcardZones=['cuello'];a.sources[0].metadata.places=['home'];b.sources[0].metadata.wildcardZones=['espalda'];b.sources[0].metadata.places=['gym'];
 assert.deepEqual(suggestWildcards({alarm:false,zone:'cuello'},{equipment:['rack'],restrictions:[],place:'gym',minutes:30},[a,b]),[]);
});

test('body records use the shared transaction and reject a different owner',async()=>{
 const {createBodyService}=await import('../src/body/issues.js');assert.equal(typeof createBodyService,'function');
 const snapshot={entities:[]};
 const transact=async build=>{const tx=build(structuredClone(snapshot));const results=tx.changes.map(({collection,record})=>{const saved={...record,revision:record.revision+1};snapshot.entities.push({collection,value:saved});return saved;});return tx.result(results);};
 const body=createBodyService({ownerId:'owner',transact,newId:()=> 'issue-1'});
 const saved=await body.recordIssue('owner',{side:'back',zone:'espalda',subzone:'lumbar',type:'tensión',intensity:3,alarm:false});
 assert.equal(saved.revision,1);assert.equal(snapshot.entities[0].collection,'bodyIssues');
 assert.throws(()=>body.recordIssue('other',{side:'back'}),/owner/i);
});

test('body view offers accessible front and back map controls and a list alternative',async()=>{
 const {bodyView}=await import('../src/views/body.js');assert.equal(typeof bodyView,'function');
 const {JSDOM}=await import('jsdom');const document=new JSDOM(bodyView()).window.document;
 assert.ok(document.querySelector('svg[aria-label="Mapa frontal"]'));assert.ok(document.querySelector('svg[aria-label="Mapa posterior"]'));
 assert.ok(document.querySelector('select[name="zone"]'));assert.ok(document.querySelector('input[name="alarm"]'));
});

test('body form saves an alarm and presents evaluation instead of exercise controls',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');assert.equal(typeof mountBody,'function');
 const dom=new JSDOM('<div id="app"></div>');const root=dom.window.document.querySelector('#app');
 const snapshot={entities:[]};const transact=async build=>{const tx=build(structuredClone(snapshot));const rows=tx.changes.map(({collection,record})=>{snapshot.entities.push({collection,value:record});return record;});return tx.result(rows);};
 const body=issues.createBodyService({ownerId:'owner',transact,newId:()=> 'issue-1'});
 const mount=mountBody(root,{body,ownerId:'owner',profile:{place:'home',equipment:[],restrictions:[],minutes:30},library:{recommendable:()=>[]},planning:null});
 const form=root.querySelector('[data-body-form]');form.elements.subzone.value='lumbar';form.elements.type.value='tensión';form.elements.alarm.checked=true;form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
 await new Promise(resolve=>setTimeout(resolve,0));assert.equal(snapshot.entities.length,1);assert.match(root.textContent,/evaluación profesional/i);assert.equal(root.querySelector('[data-wildcard-exercise]'),null);mount.destroy();
});

test('stored body history can be reviewed after reopening the view',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');
 const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');
 const snapshot={entities:[]};const transact=async build=>{const tx=build(structuredClone(snapshot));const rows=tx.changes.map(({collection,record})=>{snapshot.entities.push({collection,value:record});return record;});return tx.result(rows);};
 const body=issues.createBodyService({ownerId:'owner',transact,newId:()=>crypto.randomUUID()});
 await body.recordIssue('owner',{side:'back',zone:'espalda',subzone:'lumbar',type:'tensión',intensity:4,alarm:false});
 await body.recordWildcardOutcome('owner','execution','worse');
 const mounted=mountBody(root,{body,ownerId:'owner',profile:{minutes:30},library:null,planning:null,fetch:null});
 await new Promise(resolve=>setTimeout(resolve,0));assert.match(root.querySelector('[data-body-history]').textContent,/lumbar/);assert.match(root.querySelector('[data-body-history]').textContent,/empeoró/i);mounted.destroy();
});

test('extensible catalogue retains explicit wildcard zone and place tags without validating its video',async()=>{
 const {normalizeLibrary}=await import('../src/exercises/catalogue.js');
 const [ex]=normalizeLibrary([{id:'demo',sourceKey:'synthetic:demo',url:'/exercises/demo.mp4',metadata:{exerciseId:'demo',name:'Demo',wildcardZones:['cuello','coche'],places:['home']}}]);
 assert.deepEqual(ex.wildcardZones,['cuello','coche']);assert.deepEqual(ex.places,['home']);
 assert.equal(ex.videos[0].reviewStatus,'pending');
});

test('wildcard links only the independently validated matching asset when another video is unsafe',async()=>{
 const {suggestWildcards}=await import('../src/body/wildcards.js');const {exercises}=await import('./fixtures/planning.js');
 const [ex]=exercises();const reviewed=ex.videos[0];ex.wildcardZones=['cuello'];ex.places=['gym'];ex.videos=[{...reviewed,url:'https://example.invalid/changed'},reviewed];
 const [option]=suggestWildcards({alarm:false,zone:'cuello'},{place:'gym',equipment:['rack'],restrictions:[],minutes:30},[ex]);
 assert.equal(option.video.url,reviewed.url);
});

test('context from a pending source cannot authorize a different reviewed video',async()=>{
 const {normalizeLibrary}=await import('../src/exercises/catalogue.js');const {reviewVideo}=await import('../src/exercises/videos.js');const {evidence}=await import('./fixtures/planning.js');const {suggestWildcards}=await import('../src/body/wildcards.js');
 const [exercise]=normalizeLibrary([{id:'gym',sourceKey:'local:/exercises/gym.mp4',url:'/exercises/gym.mp4',metadata:{exerciseId:'same',name:'Test',equipment:[],wildcardZones:['espalda'],places:['gym']}},{id:'car',sourceKey:'local:/exercises/car.mp4',url:'/exercises/car.mp4',metadata:{exerciseId:'same',name:'Test',equipment:[],wildcardZones:['cuello'],places:['car']}}]);
 exercise.videos[0]=reviewVideo(exercise.videos[0].id,'validated',evidence(exercise.videos[0]));
 assert.deepEqual(suggestWildcards({alarm:false,zone:'cuello'},{place:'car',equipment:[],restrictions:[],minutes:30},[exercise]),[]);
});

test('a delayed new preview cannot cause an old visible button to approve the unseen proposal',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');let loads=0,release;const pending=new Promise(resolve=>release=resolve);const approved=[];let next=0;
 const data={plan:{},sessions:[]};const planning={load:()=>++loads===3?pending:Promise.resolve(data),proposeSpecialModes:async()=>[{id:`p${++next}`,baseRevision:0,changes:[{type:'status',sessionId:'s',status:'rest'}],reasons:[]}],approveProposal:async(owner,id)=>approved.push(id),rejectProposal:async()=>{},currentState:()=>null};
 const mounted=mountBody(root,{ownerId:'owner',profile:{days:2,minutes:30},planning,mode:true,fetch:null});await new Promise(r=>setTimeout(r,0));const form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-01-01';form.elements.end.value='2026-01-07';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));const old=root.querySelector('[data-mode-approve]');assert.ok(old);
 form.elements.start.value='2026-02-01';form.elements.end.value='2026-02-07';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));old.click();await new Promise(r=>setTimeout(r,0));assert.deepEqual(approved,[]);release(data);await new Promise(r=>setTimeout(r,0));mounted.destroy();
});

test('a marked alarm clears old exercise controls immediately even when saving fails',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const {exercises}=await import('./fixtures/planning.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');let calls=0;
 const body={list:async()=>[],recordIssue:async(owner,issue)=>{if(++calls>1)throw new Error('storage failed');return {...issue,id:'i1'};}};const mounted=mountBody(root,{body,ownerId:'owner',profile:{minutes:30,restrictions:[]},library:{recommendable:exercises},fetch:null});const form=root.querySelector('[data-body-form]');form.elements.zone.value='cuello';form.elements.place.value='gym';form.elements.equipment.value='rack';form.elements.subzone.value='anterior';form.elements.type.value='tensión';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.ok(root.querySelector('[data-wildcard-exercise]'));form.elements.alarm.checked=true;form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.equal(root.querySelector('[data-wildcard-exercise]'),null);assert.equal(root.querySelector('[data-outcome-form]'),null);assert.match(root.textContent,/evaluación profesional/i);mounted.destroy();
});

test('mode comparison displays location, duration, prescriptions and preserved/new/rest state',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const exercise={id:'x',name:'Sentadilla',targetReps:8,rest:90,sets:[{planned:{reps:8,kg:20},done:false}]};const session={id:'s',date:'2026-01-01',status:'scheduled',presentation:{date:'2026-01-01',title:'Antes',place:'home',planStatus:'scheduled',plannedMinutes:40,exercises:[exercise]}};
 const days=[{date:'2026-01-01',title:'Después',plannedMinutes:20,exercises:[{...exercise,sets:[{planned:{reps:6,kg:10},done:false}]}]},{date:'2026-01-02',title:'Recuperación',plannedMinutes:20,exercises:[]},{date:'2026-01-03',title:'Conservada',preserved:true,plannedMinutes:20,exercises:[]}];
 const planning={load:async()=>({plan:{},sessions:[session]}),proposeSpecialModes:async()=>[{id:'p',baseRevision:0,status:'pending',changes:[{type:'replace-days',place:'gym',days}],reasons:[]}]};const mounted=mountBody(root,{ownerId:'a',profile:{days:2,minutes:30},planning,mode:true,fetch:null});await new Promise(r=>setTimeout(r,0));const form=root.querySelector('[data-mode-form]');form.elements.start.value='2026-01-01';form.elements.end.value='2026-01-03';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));const text=root.querySelector('[data-mode-previews]').textContent;for(const value of ['Casa','Gimnasio','40 min','20 min','8 repeticiones','20 kg','6 repeticiones','10 kg','Sesión nueva','Descanso','conservad'])assert.ok(text.toLowerCase().includes(value.toLowerCase()),value);mounted.destroy();
});

test('a contextual reviewed source cannot borrow equipment requirements from another source',async()=>{
 const {normalizeLibrary}=await import('../src/exercises/catalogue.js');const {reviewVideo}=await import('../src/exercises/videos.js');const {evidence}=await import('./fixtures/planning.js');const {suggestWildcards}=await import('../src/body/wildcards.js');
 const [ex]=normalizeLibrary([{id:'a',sourceKey:'local:/exercises/a.mp4',url:'/exercises/a.mp4',metadata:{exerciseId:'same',name:'Test',equipment:[],places:['gym'],wildcardZones:['cuello']}},{id:'b',sourceKey:'local:/exercises/b.mp4',url:'/exercises/b.mp4',metadata:{exerciseId:'same',name:'Test',equipment:['rack'],places:['home'],wildcardZones:['cuello']}}]);ex.videos[1]=reviewVideo(ex.videos[1].id,'validated',evidence(ex.videos[1]));
 assert.deepEqual(suggestWildcards({alarm:false,zone:'cuello'},{place:'home',equipment:[],restrictions:[],minutes:30},[ex]),[]);
});

test('only an empty rest session may be marked as a display placeholder',async()=>{
 const {validateRecord}=await import('../src/domain/model.js');const {envelope}=await import('../src/data/migration.js');
 const session={...envelope('owner','s'),date:'2026-01-01',place:'home',status:'scheduled',planRevision:1,setIds:['work'],displayPlaceholder:true};assert.throws(()=>validateRecord('workoutSessions',session),/placeholder/i);
});

test('shortcut cards select real form fields and maps remain operable by pointer and keyboard',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const view=mountBody(root,{body:null,profile:{minutes:30},fetch:null});
 try{const form=root.querySelector('[data-body-form]');assert.equal(root.querySelectorAll('[data-body-shortcut]').length,6);root.querySelector('[data-body-shortcut="cuello"]').click();assert.equal(form.elements.zone.value,'cuello');root.querySelector('[data-body-shortcut="coche"]').click();assert.equal(form.elements.place.value,'coche');const map=root.querySelector('[data-body-zone="rodilla"][data-side="back"]');map.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:' ',bubbles:true}));assert.equal(form.elements.zone.value,'rodilla');assert.equal(form.elements.side.value,'back');root.querySelector('[data-body-zone="brazo"][data-side="front"]').dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));assert.equal(form.elements.zone.value,'brazo');assert.equal(form.elements.side.value,'front');}finally{view.destroy();dom.window.close();}
});

test('respiration shortcut preserves the note and is idempotent and bounded',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const view=mountBody(root,{body:null,profile:{minutes:30},fetch:null});
 try{const context=root.querySelector('[name=context]'),button=root.querySelector('[data-body-shortcut=respirar]');context.value='  Mi nota  ';button.click();assert.equal(context.value,'  Mi nota   · Pausa y respiración');button.click();assert.equal(context.value,'  Mi nota   · Pausa y respiración');context.value='x'.repeat(499);button.click();assert.equal(context.value,'x'.repeat(499));assert.match(root.querySelector('[data-body-status]').textContent,/espacio/i);}finally{view.destroy();dom.window.close();}
});

test('the alarm displays the original warning cloud with the safety message immediately',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const view=mountBody(root,{body:null,profile:{minutes:30},fetch:null});
 try{const alarm=root.querySelector('[name=alarm]');alarm.checked=true;alarm.dispatchEvent(new dom.window.Event('change',{bubbles:true}));const result=root.querySelector('[data-body-result]');assert.match(result.querySelector('img').src,/bocadillo-advertencia/);assert.match(result.textContent,/Busca evaluación profesional/);assert.equal(root.querySelector('[data-wildcard-exercise]'),null);}finally{view.destroy();dom.window.close();}
});

test('coche shortcut finds a reviewed exercise tagged for car',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const {exercises}=await import('./fixtures/planning.js');const [exercise]=exercises();exercise.places=['car'];exercise.sources[0].metadata.places=['car'];exercise.sources[0].metadata.wildcardZones=['cuello'];const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const body={list:async()=>[],recordIssue:async(_owner,issue)=>({...issue,id:'i1'})};const view=mountBody(root,{body,ownerId:'owner',profile:{minutes:30,restrictions:[]},library:{recommendable:()=>[exercise]},fetch:null});
 try{root.querySelector('[data-body-shortcut=coche]').click();const form=root.querySelector('[data-body-form]');form.elements.zone.value='cuello';form.elements.subzone.value='anterior';form.elements.type.value='tensión';form.elements.equipment.value='rack';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.ok(root.querySelector('[data-wildcard-exercise]'));}finally{view.destroy();dom.window.close();}
});


test('coche shortcut retains support for reviewed coche-tagged sources',async()=>{
 const {JSDOM}=await import('jsdom');const {mountBody}=await import('../src/views/body.js');const {exercises}=await import('./fixtures/planning.js');const [exercise]=exercises();exercise.places=['coche'];exercise.sources[0].metadata.places=['coche'];exercise.sources[0].metadata.wildcardZones=['cuello'];const dom=new JSDOM('<div></div>');const root=dom.window.document.querySelector('div');const view=mountBody(root,{body:{list:async()=>[],recordIssue:async(_owner,issue)=>({...issue,id:'i1'})},ownerId:'owner',profile:{minutes:30,restrictions:[]},library:{recommendable:()=>[exercise]},fetch:null});
 try{root.querySelector('[data-body-shortcut=coche]').click();const form=root.querySelector('[data-body-form]');form.elements.zone.value='cuello';form.elements.subzone.value='anterior';form.elements.type.value='tensión';form.elements.equipment.value='rack';form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,0));assert.ok(root.querySelector('[data-wildcard-exercise]'));}finally{view.destroy();dom.window.close();}
});

test('body maps use kit silhouettes and align accessible hotspots to their viewBox', async()=>{
 const {bodyView}=await import('../src/views/body.js');
 const {JSDOM}=await import('jsdom');
 const doc=new JSDOM(bodyView()).window.document;
 const maps=[...doc.querySelectorAll('.body-map')];
 assert.equal(maps.length,2);
 for(const map of maps){
  assert.equal(map.getAttribute('viewBox'),'0 0 114 210');
  assert.equal(map.querySelectorAll('[data-body-zone]').length,8);
  assert.match(map.querySelector('image').getAttribute('href'),/mapa-corporal-(frente|espalda)-base\.svg/);
  for(const zone of ['cuello','hombro','espalda','brazo','cadera','pierna','rodilla','pie']){
   const button=map.querySelector('[data-body-zone="'+zone+'"]');
   assert.equal(button.getAttribute('role'),'button');
   assert.equal(button.getAttribute('tabindex'),'0');
   assert.match(button.getAttribute('aria-label'),new RegExp(zone));
   assert.ok(button.hasAttribute('aria-pressed'));
  }
 }
});

test('the maps, shortcuts and list share a single selected side and zone through saving',async()=>{
 const {JSDOM}=await import('jsdom');
 const {mountBody}=await import('../src/views/body.js');
 const dom=new JSDOM('<div></div>'),root=dom.window.document.querySelector('div');
 const snapshot={entities:[]};
 const transact=async build=>{
  const tx=build(structuredClone(snapshot));
  return tx.result(tx.changes.map(({collection,record})=>{
   snapshot.entities.push({collection,value:record});
   return record;
  }));
 };
 const body=issues.createBodyService({ownerId:'owner',transact,newId:()=> 'map-issue'});
 const view=mountBody(root,{body,ownerId:'owner',profile:{minutes:30},fetch:null});
 try{
  const form=root.querySelector('[data-body-form]');
  const checkSelected=(side,zone)=>{
   const pressed=[...root.querySelectorAll('[data-body-zone][aria-pressed="true"]')];
   assert.deepEqual(pressed.map(button=>[button.dataset.side,button.dataset.bodyZone]),[[side,zone]]);
   assert.equal(form.elements.zone.value,zone);
   assert.equal(form.elements.side.value,side);
  };
  checkSelected('front','cuello');
  const knee=root.querySelector('[data-body-zone="rodilla"][data-side="back"]');
  knee.focus();
  knee.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  checkSelected('back','rodilla');
  assert.equal(dom.window.document.activeElement,knee,'choosing a zone keeps keyboard focus on the map');
  root.querySelector('[data-body-shortcut=cadera]').click();
  checkSelected('back','cadera');
  form.elements.side.value='front';
  form.elements.side.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  checkSelected('front','cadera');
  form.elements.zone.value='hombro';
  form.elements.zone.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  checkSelected('front','hombro');
  root.querySelector('[data-body-zone="pie"][data-side="back"] path').dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));
  checkSelected('back','pie');
  form.elements.subzone.value='talón';
  form.elements.type.value='presión';
  form.requestSubmit();
  await new Promise(resolve=>setTimeout(resolve,0));
  const [record]=await body.list('owner');
  assert.deepEqual([record.side,record.zone,record.subzone],['back','pie','talón']);
  assert.match(root.querySelector('[data-body-history]').textContent,/Espalda · pie · talón/);
  checkSelected('back','pie');
 }finally{view.destroy();dom.window.close();}
});
