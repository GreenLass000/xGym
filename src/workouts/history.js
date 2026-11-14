/** Objective comparisons only: same exercise identity (or explicit alias), same
 * repetitions, known added load. Unknown is never a zero or a personal best. */
export function summarizeSession(session,sets,history=[],resolve=id=>id){
 const done=sets.filter(s=>s.sessionId===session.id&&s.completed);
 const comparableRecords=[];
 for(const set of done){
  if(set.actual.reps===null||set.actual.kg===null)continue;
  const prior=history.filter(s=>s.sessionId!==session.id&&s.date<session.date&&s.completed&&resolve(s.exerciseId)===resolve(set.exerciseId)&&s.actual.reps===set.actual.reps&&s.actual.kg!==null);
  if(prior.length&&set.actual.kg>Math.max(...prior.map(s=>s.actual.kg)))comparableRecords.push({setId:set.id,exerciseId:set.exerciseId,reps:set.actual.reps,kg:set.actual.kg,previousKg:Math.max(...prior.map(s=>s.actual.kg))});
 }
 return {sessionId:session.id,completedSets:done.length,totalSets:sets.filter(s=>s.sessionId===session.id).length,comparableRecords};
}
