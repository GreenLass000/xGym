import {validateLocalDate} from '../../src/domain/dates.js';

const bodyZones=['cuello','hombro','espalda','brazo','cadera','pierna','rodilla','pie'];
const normalizeZone = value => value === 'codo' ? 'brazo' : value;
const number = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const values = v => Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
const validDate = value => { try { validateLocalDate(value); return true; } catch { return false; } };
const days = (a,b) => (Date.parse(`${a}T00:00:00Z`)-Date.parse(`${b}T00:00:00Z`))/86400000;

/** Structured, account-scoped observations known before date. No identifiers or free text are returned. */
export function feedbackFeatures(history, candidate, date, issues=[]) {
 validateLocalDate(date);
 const previous=(Array.isArray(history)?history:[]).filter(r=>r && validDate(r.date) && r.date<date).sort((a,b)=>a.date.localeCompare(b.date));
 const matching=previous.filter(r=>r.exerciseId===candidate?.id);
 const last=matching.at(-1), sets=Array.isArray(last?.sets)?last.sets:[], lastSet=sets.at(-1);
 const volumes=sets.map(s=>number(s.reps)!==null && number(s.kg)!==null ? s.reps*s.kg : null).filter(v=>v!==null);
 const targetSets=sets.filter(s=>number(s.reps)!==null && number(s.targetReps)!==null);
 const muscles=[...values(candidate?.primaryMuscles),...values(candidate?.secondaryMuscles)];
 const zones=values(candidate?.zones).map(normalizeZone);
 const relevantIssues=(Array.isArray(issues)?issues:[]).filter(i=>i && validDate(i.date) && i.date<date && zones.includes(normalizeZone(i.zone)) && ['front','back'].includes(i.side) && number(i.intensity)!==null && i.intensity>=1 && i.intensity<=10).sort((a,b)=>a.date.localeCompare(b.date));
 const issue=relevantIssues.at(-1);
 const recent=previous.filter(r=>days(date,r.date)<=28);
 const zoneFeatures={};
 for(const zone of bodyZones) {
  const zoneIssue=(Array.isArray(issues)?issues:[]).filter(i=>i && normalizeZone(i.zone)===zone && validDate(i.date) && i.date<date && ['front','back'].includes(i.side) && number(i.intensity)!==null && i.intensity>=1 && i.intensity<=10).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const markers=[...values(candidate?.zones),...muscles].map(normalizeZone);
  const knownMarkers=markers.filter(m=>bodyZones.includes(m));
  const knownWork=recent.filter(r=>[...values(r.muscles),...values(r.zones)].map(normalizeZone).some(m=>bodyZones.includes(m)));
  zoneFeatures[`${zone}IssueIntensity`]=zoneIssue?.intensity??null;
  zoneFeatures[`${zone}IssueDaysAgo`]=zoneIssue?days(date,zoneIssue.date):null;
  zoneFeatures[`${zone}Activity28`]=knownWork.length?knownWork.filter(r=>[...values(r.muscles),...values(r.zones)].map(normalizeZone).includes(zone)).length:null;
  zoneFeatures[`${zone}Candidate`]=knownMarkers.length?Number(knownMarkers.includes(zone)):null;
  zoneFeatures[`${zone}ExercisePain`]=bodyZones.includes(normalizeZone(last?.pain))?Number(normalizeZone(last.pain)===zone):null;
 }
 return {
  lastExerciseEffort:number(last?.effort), lastExercisePain:number(last?.pain), lastExerciseRating:number(last?.rating), lastExerciseDifficulty:number(last?.difficulty),
  lastSessionRpe:number(last?.sessionRpe), lastSessionRating:number(last?.sessionRating), lastSessionCompliance:number(last?.compliance),
  lastDurationSeconds:number(last?.durationSeconds), lastSets:last && Array.isArray(last.sets)?sets.length:null,
  lastRepsFeedback:number(lastSet?.reps), lastKgFeedback:number(lastSet?.kg), lastRawWeight:number(lastSet?.weight), lastTargetReps:number(lastSet?.targetReps),
  lastVolumeKg:volumes.length?volumes.reduce((a,b)=>a+b,0):null, lastKnownVolumeSets:sets.length?volumes.length:null,
  lastTargetCompletion:targetSets.length ? targetSets.filter(s=>s.reps>=s.targetReps).length/targetSets.length : null,
  muscleExposures28:muscles.length?recent.filter(r=>values(r.muscles).some(m=>muscles.includes(m))).length:null,
  candidateMuscleCount:muscles.length||null, candidateZoneCount:zones.length||null,
  matchingIssueIntensity:issue?.intensity??null, matchingIssueDaysAgo:issue?days(date,issue.date):null,
  matchingIssueFront:issue ? Number(issue.side==='front') : null,
  ...zoneFeatures,
 };
}
