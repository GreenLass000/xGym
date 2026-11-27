import {validateLayout} from '../navigation.js';
import {normalizeLegacyState} from './legacy-state.js';

/** The appStates entity contains references/preferences only. All performed
 * values and timers are reconstructed from workoutSessions/workoutSets. */
export function hydrateSnapshot(snapshot) {
 const entities=new Map(snapshot.entities.map(r=>[`${r.collection}/${r.id}`,r.value]));
 const view=entities.get('appStates/current');if(!view||view.deletedAt)return null;
 const day=id=>{
  const session=entities.get(`workoutSessions/${id}`);
  if(!session||session.deletedAt)throw new Error('Referenced session missing or removed');
  const result=structuredClone(session.legacyDay??{title:'Sesión',exercises:[],note:''});
  result._sessionId=id;if(session.displayPlaceholder)result.displayPlaceholder=true;result.date=session.date;result.elapsed=session.elapsed??0;result.startedAt=session.startedAt??null;result.timerStarted=session.timerStarted??false;
  result.sensations=session.sensations??null;result.effort=session.effort??null;result.restTimer=structuredClone(session.restTimer??null);result.workoutView=session.workoutView??'list';result.exerciseIndex=session.exerciseIndex??0;result.restAlerts=session.restAlerts??false;result.sessionRevision=session.revision;result.origin=session.origin;
  result.status=session.status==='completed'?'completed':'pending';result.planStatus=session.status;
  result.exercises.forEach(e=>{e.sets=[];});
  for(const setId of session.setIds){
   const set=entities.get(`workoutSets/${setId}`);
   if(!set||set.deletedAt)continue;
   const exercise=result.exercises[set.exerciseIndex??result.exercises.findIndex(e=>e.id===set.exerciseId)];
   if(!exercise)throw new Error('Exercise presentation missing');
   const done=set.completed??(set.actual.reps!==null||set.actual.kg!==null);
   exercise.sets.push({...set.legacySet,_setId:set.id,planned:structuredClone(set.planned),done,reps:done?set.actual.reps:(set.draft!==undefined?set.draft.reps:set.planned.reps),kg:done?set.actual.kg:(set.draft!==undefined?set.draft.kg:set.planned.kg)});
   if(set.planned.reps!==null)exercise.targetReps=set.planned.reps;
  }
  return result;
 };
 return {...structuredClone(view.extensions),profile:structuredClone(view.profile),selectedDay:view.selectedDay,week:view.weekIds.map(day),history:view.historyIds.map(day)};
}


/** Validate exactly the representation consumed by mountApp before a restore. */
export function validateAppProjection(snapshot) {
 try {const state=hydrateSnapshot(snapshot);if(state&&Object.hasOwn(state,'navigation')){if(!state.navigation||typeof state.navigation!=='object'||Array.isArray(state.navigation))throw new Error('Invalid navigation');validateLayout(state.navigation.layout);if(!['light','dark'].includes(state.navigation.theme))throw new Error('Invalid navigation theme');}return state===null?null:normalizeLegacyState(state);}
 catch(error){throw new Error('Invalid application projection: '+error.message,{cause:error});}
}

/** A caller may submit a snapshot AFTER another local service committed. Its
 * captured queue epoch is then fresh, while the actual displayed work is old. */
export function assertDisplayedWorkoutRevision(candidate,displayed){
 const revisions=new Map([...displayed?.week??[],...displayed?.history??[]].map(d=>[d._sessionId,d.sessionRevision]));
 for(const day of [...candidate.week,...candidate.history])if(revisions.has(day._sessionId)&&revisions.get(day._sessionId)!==day.sessionRevision)throw new Error('Workout display revision changed: actualiza la vista guardada');
}
