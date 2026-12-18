import {validateInstant, validateLocalDate} from '../domain/dates.js';
import {summarizeSession} from '../workouts/history.js';

const validNumber = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const text = value => typeof value === 'string' && value.trim() ? value : null;
const list = value => Array.isArray(value) ? value.filter(item => text(item)) : [];
const measurements = value => ({reps:validNumber(value?.reps) ? value.reps : null, kg:validNumber(value?.kg) ? value.kg : null});

/** Build evidence from one account. asOfDate and cutoffAt are exclusive.
 * `recordedAt` is the optional verified registration instant, not updatedAt.
 * Without a cutoff the current revisions are used as a present-day snapshot.
 */
export function buildTrainingHistory(snapshot, {ownerId, asOfDate, cutoffAt, resolveExerciseId = id => id} = {}) {
 if (!text(ownerId) || !snapshot || typeof snapshot !== 'object' || typeof resolveExerciseId !== 'function') throw new TypeError('Invalid history input');
 validateLocalDate(asOfDate);
 if (cutoffAt !== undefined) validateInstant(cutoffAt);
 const warnings = [];
 const warn = (code, details = {}) => warnings.push({code, ...details});
 const rows = (name, collection) => Array.isArray(snapshot[name]) ? snapshot[name] : (snapshot.entities ?? []).filter(row => row.collection === collection).map(row => row.value);
 const latest = (records, kind) => {
  const groups = new Map(), uncertain = new Set();
  for (const record of records) {
   if (!record || record.ownerId !== ownerId || !text(record.id)) continue;
   if (cutoffAt !== undefined) {
    try { validateInstant(record.recordedAt); } catch { uncertain.add(record.id); warn('UNKNOWN_RECORDED_AT', {kind, id:record.id}); continue; }
    if (Date.parse(record.recordedAt) >= Date.parse(cutoffAt)) continue;
   }
   const prior = groups.get(record.id);
   if (!prior || (record.revision ?? 0) > prior.revision) groups.set(record.id, {record, revision:record.revision ?? 0, conflict:false});
   else if ((record.revision ?? 0) === prior.revision && JSON.stringify(record) !== JSON.stringify(prior.record)) {
    prior.conflict = true; warn('CONFLICTING_REVISION', {kind, id:record.id});
   }
  }
  return [...groups.entries()].filter(([id, entry]) => !uncertain.has(id) && !entry.conflict && !entry.record.deletedAt && !entry.record.deleted).map(([,entry]) => entry.record);
 };
 const sessions = latest(rows('sessions','workoutSessions'), 'session').filter(s => {
  try { validateLocalDate(s.date); } catch { warn('INVALID_DATE',{kind:'session',id:s.id}); return false; }
  return s.date < asOfDate && !s.displayPlaceholder;
 }).sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
 const sets = new Map(latest(rows('sets','workoutSets'), 'set').map(s => [s.id,s]));
 const sources = latest(rows('revisions','sourceRecords'), 'source');
 const catalogue = Array.isArray(snapshot.catalogue) ? snapshot.catalogue : [];
 const exposures = [], durationSamples = [], daily = new Map(), coverage = [];
 const identities = new Map(), usedSets = new Set();
 for (const session of sessions) {
  coverage.push({date:session.date,sessionId:session.id,status:session.status,complete:false,reason:'COVERAGE_NOT_VERIFIED'});
  if (session.status === 'skipped' || session.status === 'rest' || session.status === 'scheduled') continue;
  const source = sources.find(s => s.id === session.sourceRecordId && s.sessionId === session.id && (s.sourceSessionRevision === undefined || s.sourceSessionRevision === session.revision));
  const identity = text(session.sourceIdentity) ?? text(source?.identity);
  const sessionSets = [];
  for (const id of new Set(session.setIds ?? [])) {
   const set = sets.get(id);
   if (!set || set.sessionId !== session.id || usedSets.has(id)) { warn('INVALID_SET_REFERENCE',{sessionId:session.id,setId:id}); continue; }
   usedSets.add(id); sessionSets.push(set);
  }
  const done = sessionSets.filter(s => s.completed === true || (s.completed === undefined && (s.actual?.reps != null || s.actual?.kg != null)));
  // summarizeSession's completion rule is explicit; adapt the legacy fallback above.
  const summary = summarizeSession(session, done.map(s => ({...s,completed:true})), []);
  if (!summary.completedSets) continue;
  if (identity && identities.has(identity)) { const otherSessionId = identities.get(identity); for (let i=durationSamples.length-1;i>=0;i--) if (durationSamples[i].sessionId===otherSessionId) durationSamples.splice(i,1); warn('DUPLICATE_SOURCE', {sessionId:session.id, otherSessionId, sourceIdentity:identity}); for (const exposure of exposures) if (exposure.sessionId === otherSessionId) exposure.comparable = false; continue; }
  if (identity) identities.set(identity, session.id);
  const day = daily.get(session.date) ?? {date:session.date,sets:0,volumeKg:null,unknownLoadSets:0,sessionIds:[],muscles:[]};
  day.sessionIds.push(session.id);
  const groups = new Map(), durationGroups = new Map();
  for (const set of done) {
   let exerciseId;
   try { exerciseId = text(resolveExerciseId(set.canonicalExerciseId ?? set.exerciseId)); } catch { exerciseId = null; }
   if (!exerciseId) warn('UNRESOLVED_EXERCISE',{sessionId:session.id,setId:set.id});
   const exercise = catalogue.find(e => e.id === exerciseId);
   const snapshots = Array.isArray(session.legacyDay?.exercises) ? session.legacyDay.exercises : [];
   const matches = snapshots.filter(item => item?.id === set.exerciseId);
   const candidate = set.exerciseIndex === undefined ? (matches.length === 1 ? matches[0] : null) : snapshots[set.exerciseIndex];
   const historical = candidate?.id === set.exerciseId ? candidate : null;
   const variant = text(set.variant) ?? text(set.variantId) ?? text(historical?.variant) ?? text(historical?.variantId);
   const machine = text(set.machine) ?? text(historical?.machine);
   const rawEquipment = set.equipment ?? historical?.statsEvidence?.equipment ?? historical?.equipment;
   const equipment = Array.isArray(rawEquipment) ? (list(rawEquipment).length ? list(rawEquipment) : null) : (text(rawEquipment) ? [rawEquipment] : null);
   const durationEquipment = set.equipment ?? historical?.sourceEquipment ?? historical?.statsEvidence?.equipment ?? historical?.equipment;
   const equipmentItems = Array.isArray(durationEquipment) ? list(durationEquipment) : (text(durationEquipment) ? [durationEquipment] : []);
   const normalizedEquipment = [...new Set(equipmentItems.flatMap(item => item.split(',')).map(item => item.trim()).filter(Boolean))].sort();
   const targetReps = validNumber(set.planned?.reps) ? set.planned.reps : (validNumber(historical?.targetReps) ? historical.targetReps : null);
   const rest = validNumber(historical?.rest) ? historical.rest : null;
   const unit = text(set.unit) ?? text(set.loadUnit) ?? text(historical?.unit) ?? text(historical?.loadUnit);
   const loadMeaning = text(set.loadMeaning) ?? text(historical?.loadMeaning);
   const durationKey = JSON.stringify([exerciseId,variant,machine,normalizedEquipment,targetReps,rest,unit,loadMeaning]);
   if (!durationGroups.has(durationKey)) durationGroups.set(durationKey,{exerciseId,variant,machine,equipment:normalizedEquipment,targetReps,rest,unit,loadMeaning,setCount:0});
   durationGroups.get(durationKey).setCount++;
   const key = JSON.stringify([exerciseId, exerciseId ? null : set.exerciseId, variant, machine, equipment, unit, loadMeaning]);
   if (!groups.has(key)) groups.set(key,{date:session.date,sessionId:session.id,exerciseId,originalExerciseId:set.exerciseId,variant,machine,equipment,unit,loadMeaning,setIds:[],sets:[],status:session.status,muscles:list(exercise?.primaryMuscles),origin:session.origin,revision:session.revision,sourceIdentity:identity,sourceRecordId:source?.id ?? null,comparable:false});
   const exposure = groups.get(key);
   exposure.setIds.push(set.id);
   exposure.sets.push({id:set.id,planned:measurements(set.planned),actual:measurements(set.actual),completed:true,origin:set.origin,revision:set.revision});
   day.sets++;
   if (validNumber(set.actual?.reps) && validNumber(set.actual?.kg)) day.volumeKg = (day.volumeKg ?? 0) + set.actual.reps * set.actual.kg;
   else day.unknownLoadSets++;
   for (const muscle of exposure.muscles) if (!day.muscles.includes(muscle)) day.muscles.push(muscle);
  }
  for (const exposure of groups.values()) {
   exposure.comparable = session.status === 'completed' && sessionSets.length === new Set(session.setIds ?? []).size && done.length === sessionSets.length && !!exposure.exerciseId && !!exposure.variant && exposure.sets.every(s => validNumber(s.actual.reps) && validNumber(s.actual.kg));
   exposures.push(exposure);
  }
  if (session.status === 'completed' && Number.isFinite(session.elapsed) && session.elapsed > 0 && Array.isArray(session.setIds) && session.setIds.length === new Set(session.setIds).size && sessionSets.length === session.setIds.length && done.length === sessionSets.length && [...durationGroups.values()].every(group => group.exerciseId)) {
   durationSamples.push({date:session.date,sessionId:session.id,place:text(session.place),seconds:session.elapsed,exercises:[...durationGroups.values()]});
  }
  daily.set(session.date,day);
 }
 return {exposures,durationSamples,dailyWork:[...daily.values()],coverage,warnings};
}
