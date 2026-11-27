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
 const [a,b]=exercises();a.wildcardZones=['cuello'];a.places=['home'];b.wildcardZones=['espalda'];b.places=['gym'];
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
