/** Clone prescriptions, never performed work, session or set identities. */
export function duplicateRoutine(routine,newId){
 if(typeof newId!=='string'||!newId||newId===routine.id)throw new TypeError('A new routine ID is required');
 const copy=structuredClone(routine);copy.id=newId;copy.revision=0;copy.sourceRoutineId=routine.id;
 copy.days=copy.days.map(day=>{delete day._sessionId;return {...day,status:'pending',elapsed:0,startedAt:null,timerStarted:false,note:'',exercises:day.exercises.map(ex=>({...ex,effort:null,pain:null,blocked:false,sets:ex.sets.map(()=>({reps:null,kg:null,done:false}))}))};});
 return copy;
}
