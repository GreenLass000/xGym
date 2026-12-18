import test from 'node:test';
import assert from 'node:assert/strict';
import {splitWeeks} from '../experiments/planning/run.mjs';
import {buildExamples,candidateKey} from '../experiments/planning/dataset.js';
import {projectDay} from '../src/data/migration.js';
import {plannedCandidate} from '../src/planning/ranking.js';
import {exercises} from './fixtures/planning.js';

test('dataset admits only movements fitting the dated place and evidence available at cutoff',()=>{
 const ownerId='synthetic-owner', catalogue=exercises(), row=catalogue.find(e=>e.id==='row');
 const completed={...plannedCandidate(row,'strength'),sets:Array.from({length:3},()=>({reps:8,kg:20,done:true}))};
 const past=projectDay({date:'2026-03-01',status:'completed',elapsed:360,exercises:[completed]},ownerId,'past','home');
 const late=projectDay({date:'2026-03-02',status:'completed',elapsed:120,exercises:[completed]},ownerId,'late','gym');
 for(const record of [past.session,...past.sets])record.recordedAt='2026-03-01T18:00:00.000Z';
 for(const record of [late.session,...late.sets])record.recordedAt='2026-03-10T18:00:00.000Z';
 const snapshot={ownerId,timeZone:'UTC',profile:{ownerId,days:2,minutes:20,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]},catalogue,sessions:[past.session,late.session],sets:[...past.sets,...late.sets],dayContexts:[{date:'2026-03-09',minutes:8,place:'home'},{date:'2026-03-10',minutes:8,place:'gym'}]};
 const result=buildExamples(snapshot,'2026-03-09');
 assert.deepEqual(result.keys.filter(k=>k.date==='2026-03-09').map(k=>k.exerciseId),['row']);
 assert.deepEqual(result.keys.filter(k=>k.date==='2026-03-10'),[]);
});

test('experiment ranks and audits short sessions using each day place and prior duration',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture(),{snapshot}=input;
 snapshot.profile.minutes=8;
 snapshot.dayContexts=snapshot.coverage.map(({date})=>({date,place:'home'}));
 for(const session of snapshot.sessions){
  const first=snapshot.sets.find(set=>set.sessionId===session.id);
  const completed={...plannedCandidate(snapshot.catalogue.find(e=>e.id===first.exerciseId),'strength'),sets:Array.from({length:3},()=>({reps:8,kg:20,done:true}))};
  session.place='home';session.elapsed=360;session.legacyDay={exercises:[completed]};
  first.exerciseIndex=0;first.planned={reps:8};
  for(let i=1;i<3;i++){const extra={...structuredClone(first),id:`${first.id}:${i}`};snapshot.sets.push(extra);session.setIds.push(extra.id);}
 }
 const result=runExperiment({...input,origin:'synthetic',epochs:1});
 assert.equal(result.status,'ok');
 assert.ok(result.methods.find(method=>method.name==='rules').days.some(day=>day.predicted.length));
});

test('frozen reference keeps a candidate whose recorded duration exceeds the daily budget',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture(),{snapshot}=input;
 const squat=snapshot.catalogue.find(e=>e.id==='squat');
 const completed={...plannedCandidate(squat,'strength'),sets:Array.from({length:3},()=>({reps:8,kg:20,done:true}))};
 const date=splitWeeks(input.start,input.end).validation.end;
 const observed=projectDay({date,status:'completed',elapsed:1800,exercises:[completed]},snapshot.ownerId,'long-squat','gym');
 for(const record of [observed.session,...observed.sets])record.recordedAt=`${date}T18:00:00.000Z`;
 snapshot.sessions.push(observed.session);snapshot.sets.push(...observed.sets);
 const examples=buildExamples(snapshot,'2026-03-30');
 assert.ok(!examples.keys.some(key=>key.date==='2026-03-30'&&key.exerciseId==='squat'));
 const result=runExperiment({...input,origin:'synthetic',epochs:1});
 assert.equal(result.status,'ok');
 const reference=result.methods.find(method=>method.name==='catalogue-order');
 assert.ok(reference.days.find(day=>day.date==='2026-04-02').predicted.includes('squat'));
 assert.equal(reference.weeks[0].metrics.counts.unavailableActuals,0);
 assert.ok(result.methods.find(method=>method.name==='rules').weeks[0].metrics.counts.unavailableActuals>0);
});

test('candidate keys retain the selected source variant for reference predictions',()=>{
 const squat=exercises().find(e=>e.id==='squat');
 squat.sources[0].metadata.variant='high-bar';
 assert.deepEqual(candidateKey('2026-04-02',squat),{date:'2026-04-02',exerciseId:'squat',variant:'high-bar'});
});

test('reserves the last four full weeks for testing and four for validation',()=>{
 const result=splitWeeks('2026-01-05','2026-04-26');
 assert.deepEqual(result,{train:{start:'2026-01-05',end:'2026-03-01'},validation:{start:'2026-03-02',end:'2026-03-29'},test:{start:'2026-03-30',end:'2026-04-26'},exploratory:false});
});
test('short histories reserve one week each and fewer than four cannot train',()=>{
 assert.deepEqual(splitWeeks('2026-01-05','2026-02-01'),{train:{start:'2026-01-05',end:'2026-01-18'},validation:{start:'2026-01-19',end:'2026-01-25'},test:{start:'2026-01-26',end:'2026-02-01'},exploratory:true});
 assert.equal(splitWeeks('2026-01-05','2026-01-25'),null);
});

test('synthetic experiment compares four methods reproducibly with identical weekly cuts',async()=>{
 const {runSynthetic} = await import('../experiments/planning/run.mjs');
 const first=runSynthetic({seed:42,epochs:2});
 const second=runSynthetic({seed:42,epochs:2});
 assert.deepEqual(first,second);
 assert.equal(first.status,'ok');
 assert.equal(first.origin,'synthetic');
 assert.equal(first.methods.length,4);
 assert.equal(first.comparisons.length,3);
 assert.ok(first.comparisons.every(c=>Object.hasOwn(c,'coverageDeltaPP')));
 for(const method of first.methods) {
  assert.equal(method.weeks.length,4);
  assert.equal(method.metrics.counts.reservedDays,28);
  assert.deepEqual(method.weeks.map(w=>w.cutoffAt),first.methods[0].weeks.map(w=>w.cutoffAt));
 }
});

test('synthetic CLI writes private reproducible reports and refuses repository output',async()=>{
 const {mkdtemp,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {spawnSync}=await import('node:child_process');
 const root=await mkdtemp(join(tmpdir(),'xgym-test-'));
 try {
  const out=join(root,'report');
  const cli=spawnSync(process.execPath,['experiments/planning/run.mjs','--fixture','synthetic','--seed','42','--out',out],{encoding:'utf8'});
  assert.equal(cli.status,0,cli.stderr);
  assert.match(await readFile(join(out,'informe.html'),'utf8'),/Simulación con datos sintéticos/);
  const data=JSON.parse(await readFile(join(out,'resultados.json'),'utf8'));
  assert.equal(data.methods.length,4);assert.equal(data.reproducibility.seed,42);
  const {createHash}=await import('node:crypto');
  const {codeSources}=await import('../experiments/planning/run.mjs');
  const sources=await codeSources();
  for(const path of ['experiments/planning/run.mjs','experiments/planning/feedback.js','experiments/planning/dataset.js','experiments/planning/network.js','experiments/planning/report.js','src/planning/ranking.js','src/domain/dates.js','tests/fixtures/planning.js'])assert.ok(sources.includes(path),path);
  const fingerprint=createHash('sha256');
  for(const path of sources)fingerprint.update(await readFile(path));
  assert.equal(data.reproducibility.codeFingerprint,fingerprint.digest('hex'));
  assert.deepEqual(data.reproducibility.codeSources,sources);
  assert.match(cli.stdout,/Simulación con datos sintéticos/);
  const rejected=spawnSync(process.execPath,['experiments/planning/run.mjs','--fixture','synthetic','--out','public/test-report'],{encoding:'utf8'});
  assert.notEqual(rejected.status,0);
 } finally {await rm(root,{recursive:true,force:true});}
});

test('private unversioned snapshots are exploratory and later test outcomes cannot change earlier predictions',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture();
 const before=runExperiment({...input,origin:'private',epochs:1});
 assert.equal(before.exploratory,true);
 input.snapshot.sets.filter(s=>s.id==='set105').forEach(s=>s.exerciseId='press');
 const after=runExperiment({...input,origin:'private',epochs:1});
 for(let i=0;i<4;i++)assert.deepEqual(before.methods[i].days.slice(0,21).map(d=>d.predicted),after.methods[i].days.slice(0,21).map(d=>d.predicted));
});
test('missing validation positives stops comparison instead of training a result',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture();
 input.snapshot.sets=input.snapshot.sets.filter(s=>!/^set(5[6-9]|6[0-9]|7[0-9]|8[0-3])$/.test(s.id));
 const result=runExperiment({...input,epochs:1});
 assert.equal(result.status,'insufficient-data');assert.equal(result.methods.length,0);
});

test('baseline incompatibility invalidates the run instead of reporting unfair comparisons',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture();
 input.snapshot.dayContexts=[{date:'2026-03-30',minutes:10}];
 assert.throws(()=>runExperiment({...input,origin:'synthetic',epochs:1}),error=>error.code==='CAPACITY_EXCEEDED'&&error.method==='catalogue-order'&&error.week==='2026-03-30'&&/capacity/i.test(error.message));
});

test('reference occupancy matches the audit so a session without detail does not invalidate the run',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture(),{snapshot}=input,recordedAt='2026-04-05T18:00:00.000Z';
 snapshot.sessions.push({id:'sunday',ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,date:'2026-04-05',status:'completed',setIds:['sunday-set']});
 snapshot.sets.push({id:'sunday-set',ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,sessionId:'sunday',exerciseId:'squat',completed:true,actual:{reps:8,kg:20}});
 const result=runExperiment({...input,origin:'synthetic',epochs:2});
 assert.equal(result.status,'ok');
});

test('all four methods cut history by registration instant, not by a later update',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const input=syntheticFixture(),before=runExperiment({...input,origin:'synthetic',epochs:2});
 for(const row of [...input.snapshot.sessions,...input.snapshot.sets])row.updatedAt='2026-12-01T00:00:00.000Z';
 const after=runExperiment({...input,origin:'synthetic',epochs:2});
 for(let i=0;i<4;i++)assert.deepEqual(after.methods[i].metrics,before.methods[i].metrics,before.methods[i].name);
});

test('late registrations of past training days never change earlier test predictions',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const {addDays}=await import('../src/planning/planner.js');
 const input=syntheticFixture(),before=runExperiment({...input,origin:'synthetic',epochs:60});
 const {snapshot}=input,recordedAt='2026-04-21T10:00:00.000Z';
 for(let i=1;i<84;i+=7){
  const date=addDays(input.start,i);
  snapshot.sessions.push({id:`late${i}`,ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,date,status:'completed',setIds:[`late-set${i}`]});
  snapshot.sets.push({id:`late-set${i}`,ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,sessionId:`late${i}`,exerciseId:'press',completed:true,actual:{reps:8,kg:20}});
 }
 const after=runExperiment({...input,origin:'synthetic',epochs:60});
 assert.deepEqual(after.reproducibility.network,before.reproducibility.network);
 for(let i=0;i<4;i++)assert.deepEqual(after.methods[i].days.map(d=>d.predicted),before.methods[i].days.map(d=>d.predicted),before.methods[i].name);
});

test('the network is not trained when the reserved test has no evaluable positive',async()=>{
 const {syntheticFixture,runExperiment}=await import('../experiments/planning/run.mjs');
 const {fitNetwork}=await import('../experiments/planning/network.js');
 const input=syntheticFixture(),fits=[];
 input.snapshot.sets=input.snapshot.sets.filter(s=>Number(s.id.slice(3))<84);
 const result=runExperiment({...input,origin:'synthetic',epochs:2,deps:{fit:(...args)=>{fits.push(args);return fitNetwork(...args);}}});
 assert.equal(result.status,'insufficient-data');
 assert.equal(fits.length,0);
 assert.match(result.limitations.join(' '),/Datos insuficientes/);
});


const RUN='../experiments/planning/run.mjs';
let defaultRun;
async function syntheticDefault(){
 const {runSynthetic}=await import(RUN);
 defaultRun??=runSynthetic({seed:42});
 return defaultRun;
}
const noStack=output=>assert.doesNotMatch(output,/\n\s+at\s|node:internal|\.m?js:\d+:\d+/);

test('without explicit epochs the network configuration rules and validation picks the epoch',async()=>{
 const {NETWORK_CONFIG,fitNetwork}=await import('../experiments/planning/network.js');
 const result=await syntheticDefault();
 assert.equal(result.status,'ok');
 assert.equal(result.reproducibility.epochs,null);
 const network=result.reproducibility.network;
 assert.equal(network.version,fitNetwork([[0]],[0]).version);
 assert.equal(network.config.epochs,NETWORK_CONFIG.epochs);
 assert.ok(network.epochsRun>NETWORK_CONFIG.minEpochs,`epochsRun ${network.epochsRun}`);
 assert.ok(network.bestEpoch>=NETWORK_CONFIG.minEpochs&&network.bestEpoch<=network.epochsRun);
 assert.equal(result.reproducibility.bestEpoch,network.bestEpoch);
 assert.equal(result.reproducibility.retrainEpochs,network.bestEpoch);
 for(const field of ['initialLoss','finalLoss','selectedValidationF1','selectedValidationLoss'])assert.ok(Number.isFinite(network[field]),field);
 assert.equal(network.config.selection,'validation-f1-then-validation-loss');
});

test('with default epochs rewriting the whole reserved test changes neither the model nor the first test week',async()=>{
 const {syntheticFixture,runExperiment}=await import(RUN);
 const before=await syntheticDefault();
 const input=syntheticFixture();
 for(const set of input.snapshot.sets)if(Number(set.id.slice(3))>=84)set.exerciseId=set.exerciseId==='squat'?'row':'squat';
 const after=runExperiment({...input,origin:'synthetic',seed:42});
 assert.deepEqual(after.reproducibility.network,before.reproducibility.network);
 assert.equal(after.reproducibility.retrainEpochs,before.reproducibility.retrainEpochs);
 for(let i=0;i<4;i++){
  assert.deepEqual(after.methods[i].days.slice(0,7).map(d=>d.predicted),before.methods[i].days.slice(0,7).map(d=>d.predicted));
  assert.equal(after.methods[i].weeks[0].fingerprint,before.methods[i].weeks[0].fingerprint);
 }
});

test('test weeks are scored with the frozen retrained model chosen on validation only, and its scores reach rankWeeks',async()=>{
 const {runSynthetic,syntheticFixture,splitWeeks}=await import(RUN);
 const {fitNetwork,scoreCandidates}=await import('../experiments/planning/network.js');
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const {addDays}=await import('../src/planning/planner.js');
 const fits=[],scored=[],ranked=[];
 const deps={
  fit:(X,y,config)=>{const model=fitNetwork(X,y,config);fits.push({X,y,config,model});return model;},
  score:(model,X)=>{const scores=scoreCandidates(model,X);scored.push({model,scores});return scores;},
  rank:(available,history,constraints)=>{
   if(constraints.scoreCandidate)ranked.push({startDate:constraints.startDate,values:available.flatMap(row=>row.eligible.map(e=>({date:row.date,id:e.id,score:constraints.scoreCandidate(e,row.date)})))});
   return rankWeeks(available,history,constraints);
  },
 };
 const result=runSynthetic({seed:42,epochs:5,deps});
 const {snapshot,start,end}=syntheticFixture(),periods=splitWeeks(start,end);
 const weekStarts=period=>{const a=[];for(let d=period.start;d<=period.end;d=addDays(d,7))a.push(d);return a;};
 const examples=period=>weekStarts(period).map(d=>buildExamples(snapshot,d));
 const labelled=list=>list.flatMap(e=>e.X.map((x,i)=>({x,y:e.y[i]})).filter(r=>r.y!==null));
 assert.equal(fits.length,2);
 const [selection,frozen]=fits;
 assert.deepEqual(selection.config.validation.X,examples(periods.validation).flatMap(e=>e.X));
 assert.deepEqual(selection.X,labelled(examples(periods.train)).map(r=>r.x));
 const combined=labelled([...examples(periods.train),...examples(periods.validation)]);
 assert.equal(frozen.config.validation,undefined);
 assert.equal(frozen.config.epochs,selection.model.bestEpoch);
 assert.equal(result.reproducibility.retrainEpochs,selection.model.bestEpoch);
 assert.deepEqual(frozen.X,combined.map(r=>r.x));
 assert.deepEqual(frozen.y,combined.map(r=>r.y));
 const tests=examples(periods.test);
 assert.equal(scored.length,tests.length);
 assert.ok(scored.every(s=>s.model===frozen.model));
 tests.forEach((example,i)=>{
  const call=ranked.find(r=>r.startDate===example.startDate);
  assert.ok(call,example.startDate);
  for(const value of call.values){
   const index=example.keys.findIndex(k=>k.date===value.date&&k.exerciseId===value.id);
   assert.equal(value.score,scored[i].scores[index]);
  }
 });
 const changed=result.methods[3].days.some((d,i)=>JSON.stringify([...d.predicted].sort())!==JSON.stringify([...result.methods[2].days[i].predicted].sort()));
 assert.equal(result.reproducibility.networkChanged,changed);
 const ignored=runSynthetic({seed:42,epochs:2,deps:{rank:(available,history,{scoreCandidate,...constraints})=>rankWeeks(available,history,constraints)}});
 assert.equal(ignored.reproducibility.networkChanged,false);
 assert.equal(ignored.reproducibility.networkReordered,false);
});

test('networkChanged compares the set proposed each day; a reordering is recorded apart',async()=>{
 const {runSynthetic}=await import(RUN);
 const {rankWeeks}=await import('../src/planning/ranking.js');
 const alter=edit=>(available,history,{scoreCandidate,...constraints})=>{const result=rankWeeks(available,history,constraints);if(!scoreCandidate)return result;const days=result.primary.days.map(d=>({...d,exercises:[...d.exercises]}));edit(days);return {...result,primary:{...result.primary,days}};};
 const reordered=runSynthetic({seed:42,epochs:2,deps:{rank:alter(days=>days.forEach(d=>d.exercises.reverse()))}});
 assert.ok(reordered.methods[3].days.some((d,i)=>d.predicted.length>1&&JSON.stringify(d.predicted)!==JSON.stringify(reordered.methods[2].days[i].predicted)));
 assert.equal(reordered.reproducibility.networkChanged,false);
 assert.equal(reordered.reproducibility.networkReordered,true);
 const different=runSynthetic({seed:42,epochs:2,deps:{rank:alter(days=>{const day=days.find(d=>d.exercises.length>1);day.exercises.pop();})}});
 assert.equal(different.reproducibility.networkChanged,true);
 const synthetic=await syntheticDefault();
 assert.equal(synthetic.reproducibility.networkChanged,false);
 assert.equal(typeof synthetic.reproducibility.networkReordered,'boolean');
});

test('explicit epochs remain a caller override recorded for reproducibility',async()=>{
 const {runSynthetic}=await import(RUN);
 const result=runSynthetic({seed:42,epochs:3});
 assert.equal(result.reproducibility.epochs,3);
 assert.equal(result.reproducibility.network.config.epochs,3);
 assert.ok(result.reproducibility.network.bestEpoch<=3);
});

test('network scores are looked up by the normalized full key and a missing key is an error',async()=>{
 const {scoreLookup}=await import(RUN);
 const date='2026-04-02';
 const lookup=scoreLookup([{date,exerciseId:'squat',variant:'high-bar'},{date,exerciseId:'squat',variant:'low-bar'},{date,exerciseId:'row',variant:null}],[0.2,0.9,0.5]);
 assert.equal(lookup({id:'squat',variant:'high-bar'},date),0.2);
 assert.equal(lookup({id:'squat',variant:'low-bar'},date),0.9);
 assert.equal(lookup({id:'row'},date),0.5);
 assert.equal(lookup({id:'row',variant:'  '},date),0.5);
 assert.equal(lookup({id:'row',variant:2},date),0.5);
 assert.throws(()=>lookup({id:'row'},'2026-04-03'),error=>error.code==='MISSING_SCORE');
 assert.throws(()=>lookup({id:'squat',variant:'front'},date),error=>error.code==='MISSING_SCORE');
 const mixed=scoreLookup([{date,exerciseId:'squat',variant:null},{date,exerciseId:'squat',variant:'low-bar'}],[0.3,0.7]);
 for(const blank of ['','  ',2,null])assert.equal(mixed({id:'squat',variant:blank},date),0.3,JSON.stringify(blank));
});

test('blank or non-text catalogue variants do not silently zero the network',async()=>{
 const {syntheticFixture,runExperiment}=await import(RUN);
 const reference=runExperiment({...syntheticFixture(),origin:'synthetic',epochs:5});
 for(const variant of ['','  ',2]){
  const input=syntheticFixture();
  for(const exercise of input.snapshot.catalogue)for(const source of exercise.sources)source.metadata.variant=variant;
  const result=runExperiment({...input,origin:'synthetic',epochs:5});
  assert.deepEqual(result.methods[3].days.map(d=>d.predicted),reference.methods[3].days.map(d=>d.predicted),JSON.stringify(variant));
  assert.equal(result.methods[3].metrics.f1.value,reference.methods[3].metrics.f1.value);
 }
});

test('limitations explain structural ceilings and the synthetic ceiling only for synthetic data',async()=>{
 const {runSynthetic,syntheticFixture,runExperiment}=await import(RUN);
 const {renderReport}=await import('../experiments/planning/report.js');
 const result=runSynthetic({seed:42,epochs:2});
 const text=result.limitations.join('\n');
 assert.match(text,/catalogue-order y weekday-frequency.*minutos disponibles \/ 10.*tope de 5/s);
 assert.match(text,/cobertura de patrones/);
 assert.match(text,/F1 80 %/);
 assert.match(text,/regla fija de 10 minutos por movimiento.*duración personalizada/s);
 const report=renderReport(result);
 assert.match(report.html,/duración personalizada/);
 assert.match(JSON.parse(report.json).limitations.join('\n'),/cobertura de patrones/);
 const privateResult=runExperiment({...syntheticFixture(),origin:'private',epochs:2});
 assert.doesNotMatch(privateResult.limitations.join('\n'),/F1 80/);
 assert.match(privateResult.limitations.join('\n'),/reconstrucción histórica/);
});

test('decision marks an advantage that depends on one week as unstable and keeps the rules',async()=>{
 const {decide}=await import(RUN);
 const {evaluateWeek,aggregateMetrics}=await import('../experiments/planning/metrics.js');
 const date='2026-03-30',coverage=[{date,evaluable:true}];
 const pairs=n=>Array.from({length:n},(_,i)=>({date,exerciseId:`e${i}`,variant:null}));
 const week=(hits,proposed)=>evaluateWeek([...pairs(hits),...Array.from({length:proposed-hits},(_,i)=>({date,exerciseId:`x${i}`,variant:null}))],pairs(4),coverage);
 const method=(name,weeks)=>({name,metrics:aggregateMetrics(weeks),weeks:weeks.map(metrics=>({metrics}))});
 const refs=[method('catalogue-order',[week(1,4),week(1,4),week(1,4)]),method('weekday-frequency',[week(2,4),week(2,4),week(2,4)]),method('rules',[week(0,4),week(0,4),week(0,4)])];
 const unstable=decide([...refs,method('network',[week(4,4),week(2,4),week(1,4)])]);
 assert.equal(unstable.bestReference,'weekday-frequency');
 assert.ok(unstable.f1DeltaPP>0);
 assert.equal(unstable.unstable,true);
 assert.match(unstable.verdict,/Sin mejora demostrada/);
 const stable=decide([...refs,method('network',[week(4,4),week(4,4),week(4,4)])]);
 assert.equal(stable.unstable,false);
 assert.doesNotMatch(stable.verdict,/Sin mejora demostrada/);
 const worse=decide([...refs,method('network',[week(1,4),week(1,4),week(1,4)])]);
 assert.equal(worse.verdict,'Sin mejora demostrada');
 const tie=decide([...refs,method('network',[week(2,4),week(2,4),week(2,4)])]);
 assert.equal(tie.verdict,'Sin mejora demostrada');assert.equal(tie.unstable,false);assert.equal(tie.f1DeltaPP,0);
 const empty=evaluateWeek([],[],coverage),idle=evaluateWeek(pairs(4).map(p=>({...p,exerciseId:`y${p.exerciseId}`})),[],coverage);
 const quiet=[method('catalogue-order',[week(0,4),empty]),method('weekday-frequency',[week(0,4),empty]),method('rules',[week(0,4),empty])];
 const oneWeek=decide([...quiet,method('network',[week(4,4),idle])]);
 assert.ok(oneWeek.f1DeltaPP>0);
 assert.equal(oneWeek.unstable,true);
 assert.match(oneWeek.verdict,/inestable/);
});

test('the synthetic tie with rules keeps the rules',async()=>{
 const result=await syntheticDefault();
 assert.equal(result.decision.bestReference,'rules');
 assert.equal(result.decision.f1DeltaPP,0);
 assert.equal(result.decision.unstable,false);
 assert.equal(result.decision.verdict,'Sin mejora demostrada');
});

test('validation labels stay aligned with validation rows when coverage is partial',async()=>{
 const {syntheticFixture,runExperiment,splitWeeks}=await import(RUN);
 const {fitNetwork}=await import('../experiments/planning/network.js');
 const {addDays}=await import('../src/planning/planner.js');
 const input=syntheticFixture(),periods=splitWeeks(input.start,input.end),gaps=new Set(['2026-03-03','2026-03-12','2026-03-26']);
 for(const row of input.snapshot.coverage)if(gaps.has(row.date)){row.evaluable=false;row.reason='UNKNOWN';}
 const fits=[];
 runExperiment({...input,origin:'synthetic',epochs:2,deps:{fit:(X,y,config)=>{fits.push(config);return fitNetwork(X,y,config);}}});
 const weeks=[];for(let d=periods.validation.start;d<=periods.validation.end;d=addDays(d,7))weeks.push(buildExamples(input.snapshot,d));
 const {validation}=fits[0];
 assert.equal(validation.y.length,validation.X.length);
 assert.deepEqual(validation.y,weeks.flatMap(e=>e.y));
 const keys=weeks.flatMap(e=>e.keys);
 validation.y.forEach((label,i)=>assert.equal(label===null,gaps.has(keys[i].date)));
 assert.ok(validation.y.includes(null));
});

test('reference occupancy is counted once when sessions carry their muscles',async()=>{
 const {runExperiment}=await import(RUN);
 const {addDays}=await import('../src/planning/planner.js');
 const ownerId='synthetic-owner',start='2026-01-05',end='2026-04-26';
 const snapshot={ownerId,timeZone:'UTC',profile:{ownerId,days:2,minutes:20,place:'gym',goal:'strength',equipment:['rack'],restrictions:[]},catalogue:exercises(),sessions:[],sets:[],revisions:[],coverage:[]};
 for(let i=0;i<112;i++){
  const date=addDays(start,i);snapshot.coverage.push({date,evaluable:true});
  if(![0,2,4].includes(i%7))continue;
  const recordedAt=`${date}T18:00:00.000Z`;
  snapshot.sessions.push({id:`s${i}`,ownerId,revision:1,recordedAt,updatedAt:recordedAt,date,status:'completed',setIds:[`set${i}`],legacyDay:{exercises:[{id:'squat',muscles:['squat']}]}});
  snapshot.sets.push({id:`set${i}`,ownerId,revision:1,recordedAt,updatedAt:recordedAt,sessionId:`s${i}`,exerciseId:'squat',exerciseIndex:0,completed:true,actual:{reps:8,kg:20}});
 }
 const result=runExperiment({snapshot,start,end,origin:'synthetic',epochs:2});
 for(const name of ['catalogue-order','weekday-frequency']){
  const method=result.methods.find(m=>m.name===name);
  assert.ok(method.days.find(d=>d.date==='2026-03-30').predicted.length>0,name);
  assert.equal(method.metrics.counts.recommendations,16,name);
 }
});

test('weekday-frequency reads the same exposures as rules and network',async()=>{
 const {syntheticFixture,runExperiment}=await import(RUN);
 const {addDays}=await import('../src/planning/planner.js');
 const plain=runExperiment({...syntheticFixture(),origin:'synthetic',epochs:2});
 const input=syntheticFixture(),{snapshot}=input;
 snapshot.mappings=[{exerciseId:'squat',legacyIds:['legacy-squat']}];
 for(const session of snapshot.sessions){
  const i=Number(session.id.slice(1));if(i>=84)continue;
  const set=snapshot.sets.find(s=>s.sessionId===session.id);
  if(i%7===0){set.exerciseId='legacy-squat';delete set.completed;}
  else session.status='in-progress';
 }
 for(let i=0;i<84;i+=7){
  const date=addDays(input.start,i),recordedAt=`${date}T19:00:00.000Z`;
  for(let k=0;k<2;k++){
   snapshot.sessions.push({id:`gone${i}-${k}`,ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,date,status:'completed',deleted:true,setIds:[`gone-set${i}-${k}`]});
   snapshot.sets.push({id:`gone-set${i}-${k}`,ownerId:snapshot.ownerId,revision:1,recordedAt,updatedAt:recordedAt,sessionId:`gone${i}-${k}`,exerciseId:'press',completed:true,actual:{reps:8,kg:20}});
  }
 }
 const result=runExperiment({...input,origin:'synthetic',epochs:2});
 const pick=r=>r.methods.find(m=>m.name==='weekday-frequency');
 assert.deepEqual(pick(result).days.map(d=>d.predicted),pick(plain).days.map(d=>d.predicted));
});

test('results and reports carry the decision verdict',async()=>{
 const {runSynthetic}=await import(RUN);
 const {renderReport}=await import('../experiments/planning/report.js');
 const result=runSynthetic({seed:42,epochs:2});
 assert.equal(typeof result.decision.unstable,'boolean');
 assert.equal(result.decision.violations,0);
 const report=renderReport(result);
 assert.equal(JSON.parse(report.json).decision.verdict,result.decision.verdict);
 assert.ok(report.html.includes(result.decision.verdict));
});

test('configuration is closed: required keys, epoch range and integer seed',async()=>{
 const {validateConfig}=await import(RUN);
 const {NETWORK_CONFIG}=await import('../experiments/planning/network.js');
 const ok={start:'2026-01-05',end:'2026-04-26',seed:7};
 assert.deepEqual(validateConfig(ok),ok);
 assert.equal(validateConfig({...ok,epochs:NETWORK_CONFIG.maxEpochs}).epochs,NETWORK_CONFIG.maxEpochs);
 for(const key of ['start','end','seed']){const c={...ok};delete c[key];assert.throws(()=>validateConfig(c),new RegExp(key));}
 for(const epochs of [0,NETWORK_CONFIG.maxEpochs+1,1.5,'3'])assert.throws(()=>validateConfig({...ok,epochs}),/epochs/);
 assert.throws(()=>validateConfig({...ok,seed:1.5}),/seed/);
 assert.throws(()=>validateConfig({...ok,'user-123':1,other:2}),error=>/2/.test(error.message)&&!/user-123|other/.test(error.message));
});

test('snapshot validation checks account ownership in every collection and closed top-level keys',async()=>{
 const {validateSnapshot,syntheticFixture}=await import(RUN);
 const range={start:'2026-01-05',end:'2026-04-26'};
 const fresh=()=>{const {snapshot}=syntheticFixture();Object.assign(snapshot,{revisions:[{id:'r',ownerId:snapshot.ownerId,recordedAt:'2026-01-05T00:00:00.000Z'}],bodyIssues:[{id:'b',ownerId:snapshot.ownerId}],dayContexts:[{date:'2026-01-05'}],mappings:[{exerciseId:'squat',legacyIds:['old']}],entities:[{collection:'workoutSessions',value:{id:'e',ownerId:snapshot.ownerId,recordedAt:'2026-01-05T00:00:00.000Z'}}]});return snapshot;};
 assert.ok(validateSnapshot(fresh(),range));
 const intruder='intruder-secret';
 const edits={sessions:s=>s.sessions[0].ownerId=intruder,sets:s=>s.sets[0].ownerId=intruder,revisions:s=>s.revisions[0].ownerId=intruder,bodyIssues:s=>s.bodyIssues[0].ownerId=intruder,coverage:s=>s.coverage[0].ownerId=intruder,dayContexts:s=>s.dayContexts[0].ownerId=intruder,mappings:s=>s.mappings[0].ownerId=intruder,entities:s=>s.entities[0].value.ownerId=intruder,catalogue:s=>s.catalogue[0].ownerId=intruder,profile:s=>s.profile.ownerId=intruder};
 for(const [name,edit] of Object.entries(edits)){
  const snapshot=fresh();edit(snapshot);
  assert.throws(()=>validateSnapshot(snapshot,range),error=>error.message.includes(name)&&!error.message.includes(intruder),name);
 }
 const extra=fresh();extra.notes='private free text';extra['user-123']=1;
 assert.throws(()=>validateSnapshot(extra,range),error=>/2 clave/.test(error.message)&&!/notes|user-123|private free text/.test(error.message));
 const sourceless=fresh();delete sourceless.revisions[0].recordedAt;sourceless.entities.push({collection:'sourceRecords',value:{id:'src',ownerId:sourceless.ownerId}});
 assert.throws(()=>validateSnapshot(sourceless,range),error=>/revisions: 1/.test(error.message)&&/entities: \d/.test(error.message));
 const unregistered=fresh();delete unregistered.sessions[0].recordedAt;delete unregistered.sets[0].recordedAt;unregistered.sets[1].recordedAt='yesterday';
 assert.throws(()=>validateSnapshot(unregistered,range),error=>/recordedAt/.test(error.message)&&/sessions: 1/.test(error.message)&&/sets: 2/.test(error.message));
 const duplicated=fresh();duplicated.coverage.push({date:'2026-04-26',evaluable:true});
 const summary=validateSnapshot(duplicated,range);
 assert.equal(summary.coverage.evaluableDays,111);assert.equal(summary.coverage.duplicatedDays,1);
 assert.equal(summary.coverage.testEvaluableDays,27);assert.equal(summary.coverage.testReservedDays,28);
});

async function privateWorkspace(edit=()=>{},config={start:'2026-01-05',end:'2026-04-26',seed:7,epochs:2},{bom=false}={}){
 const {mkdtemp,writeFile}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {syntheticFixture}=await import(RUN);
 const root=await mkdtemp(join(tmpdir(),'xgym-private-'));
 const {snapshot}=syntheticFixture();
 edit(snapshot);
 const input=join(root,'snapshot.json'),settings=join(root,'config.json');
 await writeFile(input,(bom?'﻿':'')+JSON.stringify(snapshot));
 await writeFile(settings,(bom?'﻿':'')+JSON.stringify(config));
 return {root,input,settings,out:join(root,'out')};
}
async function runCli(args){
 const {spawnSync}=await import('node:child_process');
 const result=spawnSync(process.execPath,['experiments/planning/run.mjs',...args],{encoding:'utf8'});
 noStack(result.stderr);
 return result;
}

test('private CLI reads one account read-only and writes an exploratory private report',async()=>{
 const {readFile,stat,rm}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const {createHash}=await import('node:crypto');
 const w=await privateWorkspace(undefined,undefined,{bom:true});
 try {
  const before=await readFile(w.input),beforeStat=await stat(w.input);
  const cli=await runCli(['--input',w.input,'--config',w.settings,'--out',w.out]);
  assert.equal(cli.status,0,cli.stderr);
  assert.match(cli.stdout,/periodo completo: 112 de 112 días/);
  assert.match(cli.stdout,/prueba reservada: 28 de 28 días/);
  assert.deepEqual(await readFile(w.input),before);
  assert.equal((await stat(w.input)).mtimeMs,beforeStat.mtimeMs);
  const html=await readFile(join(w.out,'informe.html'),'utf8');
  assert.match(html,/Experimento con datos privados/);
  assert.match(html,/Exploratorio/);
  assert.match(html,/reconstrucción histórica/);
  const data=JSON.parse(await readFile(join(w.out,'resultados.json'),'utf8'));
  assert.equal(data.origin,'private');assert.equal(data.exploratory,true);
  assert.equal(data.status,'ok');assert.equal(data.methods.length,4);
  assert.equal(data.seed,7);assert.equal(data.reproducibility.seed,7);assert.equal(data.reproducibility.network.seed,7);
  assert.equal(data.reproducibility.epochs,2);
  assert.equal(data.reproducibility.configFingerprint,createHash('sha256').update(await readFile(w.settings)).digest('hex'));
  assert.equal(data.reproducibility.sourceFingerprint,createHash('sha256').update(before).digest('hex'));
  if(process.platform!=='win32')for(const name of ['informe.html','resultados.json'])assert.equal((await stat(join(w.out,name))).mode&0o777,0o600);
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('private CLI discards the result when the source changes during the run',async()=>{
 const {appendFile,access,rm}=await import('node:fs/promises');
 const {spawn}=await import('node:child_process');
 const w=await privateWorkspace(undefined,{start:'2026-01-05',end:'2026-04-26',seed:7,epochs:200});
 try {
  const child=spawn(process.execPath,['experiments/planning/run.mjs','--input',w.input,'--config',w.settings,'--out',w.out]);
  let stdout='',stderr='',touched=false;
  child.stderr.on('data',chunk=>{stderr+=chunk;});
  child.stdout.on('data',async chunk=>{stdout+=chunk;if(!touched&&/Recuentos/.test(stdout)){touched=true;await appendFile(w.input,' ');}});
  const status=await new Promise(done=>child.on('close',done));
  assert.ok(touched);
  assert.notEqual(status,0);
  assert.match(stderr,/fuente cambió/);
  noStack(stderr);
  await assert.rejects(access(w.out));
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('private CLI reports insufficient data with counts before comparing',async()=>{
 const {readFile,rm}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const w=await privateWorkspace(snapshot=>{snapshot.sets=snapshot.sets.slice(0,3);});
 try {
  const cli=await runCli(['--input',w.input,'--config',w.settings,'--out',w.out]);
  assert.equal(cli.status,0,cli.stderr);
  assert.match(cli.stdout,/Datos insuficientes/);
  assert.match(cli.stdout,/series: 3/);
  const data=JSON.parse(await readFile(join(w.out,'resultados.json'),'utf8'));
  assert.equal(data.status,'insufficient-data');assert.equal(data.origin,'private');
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('private CLI rejects bad snapshots without echoing their data',async()=>{
 const {rm,access}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const cases={
  mixed:[snapshot=>{snapshot.sets[0].ownerId='intruder-secret';},/sets/],
  unregistered:[snapshot=>{for(const s of snapshot.sessions)delete s.recordedAt;},/recordedAt/],
  extraKey:[snapshot=>{snapshot.secretNotes='intruder-secret';},/1 clave/],
 };
 for(const [name,[edit,pattern]] of Object.entries(cases)){
   const v=await privateWorkspace(edit);
   try {
    const cli=await runCli(['--input',v.input,'--config',v.settings,'--out',v.out]);
    assert.notEqual(cli.status,0,name);
    assert.match(cli.stderr,pattern,name);
    assert.doesNotMatch(cli.stderr+cli.stdout,/intruder-secret|synthetic-owner|secretNotes/,name);
    await assert.rejects(access(v.out));
   } finally {await rm(v.root,{recursive:true,force:true});}
 }
});

test('private CLI reports an invalidated run with method, week and a stable code only',async()=>{
 const {rm,access}=await import('node:fs/promises');
 const w=await privateWorkspace(snapshot=>{snapshot.dayContexts=[{date:'2026-03-30',minutes:10}];});
 try {
  const cli=await runCli(['--input',w.input,'--config',w.settings,'--out',w.out]);
  assert.notEqual(cli.status,0);
  assert.match(cli.stderr,/catalogue-order/);assert.match(cli.stderr,/2026-03-30/);assert.match(cli.stderr,/CAPACITY_EXCEEDED/);
  await assert.rejects(access(w.out));
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('an unexpected failure prints only the generic message',async()=>{
 const {rm}=await import('node:fs/promises');
 const w=await privateWorkspace(snapshot=>{snapshot.profile.days=9;});
 try {
  const cli=await runCli(['--input',w.input,'--config',w.settings,'--out',w.out]);
  assert.notEqual(cli.status,0);
  assert.equal(cli.stderr,'No se pudo ejecutar el experimento; revise los argumentos y la ruta privada.\n');
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('private CLI rejects invalid configurations and unsafe argument combinations',async()=>{
 const {rm,writeFile,mkdir,access}=await import('node:fs/promises');
 const {join}=await import('node:path');
 const w=await privateWorkspace();
 try {
  const cases={
   unknownKey:{start:'2026-01-05',end:'2026-04-26',seed:42,learningRate:1},
   notMonday:{start:'2026-01-06',end:'2026-04-26',seed:42},
   notSunday:{start:'2026-01-05',end:'2026-04-25',seed:42},
  };
  for(const [name,config] of Object.entries(cases)){
   const path=join(w.root,`${name}.json`);await writeFile(path,JSON.stringify(config));
   const cli=await runCli(['--input',w.input,'--config',path,'--out',join(w.root,name)]);
   assert.notEqual(cli.status,0,name);
   if(name==='unknownKey'){assert.match(cli.stderr,/1 clave/);assert.doesNotMatch(cli.stderr,/learningRate/);}
  }
  for(const args of [
   ['--input','package.json','--config',w.settings,'--out',join(w.root,'inside')],
   ['--input',w.input,'--config','package.json','--out',join(w.root,'inside-config')],
   ['--fixture','synthetic','--input',w.input,'--config',w.settings,'--out',join(w.root,'both')],
   ['--input',w.input,'--out',join(w.root,'no-config')],
   ['--input',w.input,'--config',w.settings,'--out','//server/share/x'],
  ]){
   const cli=await runCli(args);
   assert.notEqual(cli.status,0,args.join(' '));
  }
  await mkdir(join(w.root,'exists'));
  const exists=await runCli(['--input',w.input,'--config',w.settings,'--out',join(w.root,'exists')]);
  assert.notEqual(exists.status,0);assert.match(exists.stderr,/ya existe/);
  const orphan=await runCli(['--input',w.input,'--config',w.settings,'--out',join(w.root,'missing','out')]);
  assert.notEqual(orphan.status,0);assert.match(orphan.stderr,/carpeta padre/);
  await assert.rejects(access(join(w.root,'missing')));
 } finally {await rm(w.root,{recursive:true,force:true});}
});

test('repository detection uses directory identity, rejects UNC prefixes and accepts equivalent spellings',async()=>{
 const {mkdtemp,symlink,writeFile,rm,access}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join,resolve}=await import('node:path');
 const {insideRepository,privatePath}=await import(RUN);
 const repo=resolve('.');
 const root=await mkdtemp(join(tmpdir(),'xgym-paths-'));
 try {
  const link=join(root,'repo-link');
  await symlink(repo,link,process.platform==='win32'?'junction':'dir');
  assert.equal(await insideRepository(join(link,'public')),true);
  assert.equal(await insideRepository(root),false);
  const linked=await runCli(['--fixture','synthetic','--out',join(link,'public','x')]);
  assert.notEqual(linked.status,0);
  await assert.rejects(access(join(repo,'public','x')));
  await assert.rejects(privatePath('\\\\localhost\\C$\\anything',{exists:false}),/UNC/);
  await assert.rejects(privatePath('//localhost/share/x',{exists:false}),/UNC/);
  if(process.platform==='win32'){
   const unc=`\\\\localhost\\${repo[0]}$${repo.slice(2)}\\public\\x`;
   const {stat}=await import('node:fs/promises');
   let shared=true;try {await stat(unc.slice(0,-'\\public\\x'.length));} catch {shared=false;}
   if(shared)assert.equal(await insideRepository(unc.slice(0,-2)),true,'administrative share resolves to the repository by identity');
   const cli=await runCli(['--fixture','synthetic','--out',unc]);
   assert.notEqual(cli.status,0);
   await assert.rejects(access(join(repo,'public','x')));
   const file=join(root,'config.json');await writeFile(file,'{}');
   assert.equal(await privatePath(file.toUpperCase(),{exists:true}),resolve(file.toUpperCase()));
   assert.equal(await insideRepository(`\\\\?\\${repo}\\public`),true);
  }
 } finally {await rm(root,{recursive:true,force:true});}
});

test('CLI rejects a repository child whose name starts with two dots',async()=>{
 const {spawnSync}=await import('node:child_process');
 const {rm}=await import('node:fs/promises');
 const {randomUUID}=await import('node:crypto');
 const target=`..fixture-${randomUUID()}`;
 try {
  const result=spawnSync(process.execPath,['experiments/planning/run.mjs','--fixture','synthetic','--out',target],{encoding:'utf8'});
  assert.notEqual(result.status,0);
 } finally {await rm(target,{recursive:true,force:true});}
});
