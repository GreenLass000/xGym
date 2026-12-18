import {validateAttachment,ABSOLUTE_ATTACHMENT_LIMIT} from '../personal/media.js';
import {normalizeDay} from '../data/legacy-state.js';
import {validEmotion} from '../emotions/schema.js';
import {validateReviewedVideo} from '../exercises/videos.js';
import {validateHealthRecord,validateHealthSettings} from '../health/schema.js';
import { validateInstant, validateLocalDate } from './dates.js';

// An opt-in boundary for NEW records. Legacy storage is intentionally untouched.
export const MODEL_VERSION = 1;
const origins = ['local', 'legacy-demo', 'harbiz', 'manual', 'health-connect'];
const categories = ['workout', 'sleep', 'activity', 'cycle', 'personal'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = value => typeof value === 'string' && value.trim().length > 0;
const integer = value => Number.isSafeInteger(value) && value >= 0;
const measurement = value => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
function requireValue(condition, field) {
  if (!condition) throw new TypeError(`Invalid record field: ${field}`);
}
function utc(value) { validateInstant(value); requireValue(value.endsWith('Z'), 'UTC instant'); }
function envelope(value) {
  for (const field of ['id', 'ownerId']) requireValue(string(value[field]), field);
  requireValue(integer(value.revision), 'revision');
  utc(value.updatedAt);
  requireValue(origins.includes(value.origin), 'origin');
}
function revision(value, field) { requireValue(integer(value[field]), field); }
function references(value, field) { requireValue(Array.isArray(value[field]) && value[field].every(string), field); }
function measurements(value, field) {
  requireValue(object(value[field]), field);
  for (const key of ['reps', 'kg']) requireValue(measurement(value[field][key]), `${field}.${key}`);
  requireValue(value[field].reps === null || integer(value[field].reps), `${field}.reps`);
}

// Compare the public, objective part of a proposed day without depending on key order.
function proposalDayJSON(value){
 if(Array.isArray(value))return `[${value.map(proposalDayJSON).join(',')}]`;
 if(object(value))return `{${Object.keys(value).filter(k=>!['note','notes','effort','pain','sleep','description'].includes(k)).sort().map(k=>`${JSON.stringify(k)}:${proposalDayJSON(value[k])}`).join(',')}}`;
 return JSON.stringify(value);
}

const validators = {
  emotionRecords(value) { validateLocalDate(value.date); requireValue(value.id===value.date && value.origin==='local','emotion identity'); validEmotion(value); },
  personalRecords(value) {
    requireValue(value.origin==='local' && ['vision','goal','victory','journal','review','event'].includes(value.kind),'personal kind');
    const required={vision:['area','horizon','statement'],goal:['area','result','measure'],victory:['note','category'],journal:['text'],review:['templateId'],event:['title']}[value.kind];
    for(const field of required) requireValue(string(value[field]),field);
    for(const field of ['date','due','start','end','milestoneDate','microactionDate']) if(value[field]!==undefined && value[field]!=='') validateLocalDate(value[field]);
    if(value.kind==='goal') { requireValue(string(value.due),'due date'); requireValue(typeof value.done==='boolean','goal progress'); }
    if(['victory','journal','event'].includes(value.kind)) requireValue(string(value.date),'date');
    if(value.kind==='vision'){if(value.visionOrder!==undefined)requireValue(integer(value.visionOrder)&&value.visionOrder>0,'vision order');if(value.previousVisionId!==undefined)requireValue(string(value.previousVisionId),'previous vision');}
    if(value.kind==='review') {requireValue(string(value.start)&&string(value.end)&&value.start<=value.end&&Date.parse(value.end)-Date.parse(value.start)<=6*86400000,'review range');requireValue(['calma','aprendizajes','areas'].includes(value.templateId),'review template');if(value.answers!==undefined)requireValue(Array.isArray(value.answers)&&value.answers.length===3&&value.answers.every(v=>typeof v==='string'),'review answers');}
  },
  personalAttachments(value) {
    requireValue(value.origin==='local' && string(value.recordId) && string(value.name),'attachment identity');
    requireValue(['image/png','image/jpeg','application/pdf'].includes(value.type) && Number.isSafeInteger(value.size) && value.size>0 && typeof value.data==='string','attachment data');
    requireValue(value.size<=ABSOLUTE_ATTACHMENT_LIMIT && value.data.length<=Math.ceil(ABSOLUTE_ATTACHMENT_LIMIT/3)*4,'attachment bound');
    let bytes;try { bytes=Uint8Array.from(atob(value.data),c=>c.charCodeAt(0)); } catch { throw new TypeError('Invalid attachment encoding'); }
    requireValue(bytes.length===value.size,'attachment bytes');validateAttachment({name:value.name,type:value.type,bytes},ABSOLUTE_ATTACHMENT_LIMIT);
  },
  bodyIssues(value) {
    requireValue(['front','back'].includes(value.side), 'side');
    for(const field of ['zone','subzone','type']) requireValue(string(value[field]),field);
    requireValue(Number.isInteger(value.intensity)&&value.intensity>=1&&value.intensity<=10,'intensity');
    requireValue(typeof value.alarm==='boolean'&&typeof value.context==='string','issue context');
  },
  wildcardOutcomes(value) {
    requireValue(string(value.executionId)&&['helped','unchanged','worse'].includes(value.outcome),'wildcard outcome');
  },
  importApprovals(value) { requireValue(value.origin==='harbiz','approval origin'); requireValue(value.status==='accepted' && string(value.batchId) && object(value.evidence), 'pilot approval'); requireValue(value.rangeStart==='2025-10-01' && value.rangeEnd==='2026-10-31','approved range'); },
  sourceRecords(value) { requireValue(value.origin==='harbiz','source origin'); for (const field of ['sourceSystem','identity','contentHash','batchId']) requireValue(string(value[field]),field); requireValue(object(value.snapshot) && object(value.normalized),'source snapshot'); },
  importBatches(value) { requireValue(value.origin==='harbiz','batch origin'); requireValue(object(value.metadata) && Array.isArray(value.coverage) && object(value.original),'import batch'); requireValue(object(value.report)&&['created','updated','duplicates'].every(key=>integer(value.report[key])),'import report'); },
  plans(value) { references(value, 'sessionIds'); requireValue(new Set(value.sessionIds).size === value.sessionIds.length, 'unique sessionIds'); },
  routines(value) {
    requireValue(string(value.name), 'name'); requireValue(Array.isArray(value.days) && value.days.length >= 1 && value.days.length <= 84, 'routine days');
    value.days.forEach(normalizeDay);
  },
  exerciseReviews(value) {
    validateReviewedVideo(value.video);
    requireValue(value.id === value.video.id, 'review identity');
    requireValue(value.video.evidence.reviewerId === value.ownerId, 'review owner');
  },
  exerciseCollections(value) {
    requireValue(string(value.name), 'name'); references(value, 'exerciseIds');
    requireValue(new Set(value.exerciseIds).size === value.exerciseIds.length, 'unique exerciseIds');
  },
  exerciseMappings(value) {
    for(const field of ['sourceKey','exerciseId']) requireValue(string(value[field]),field);
    references(value, 'legacyIds');
    requireValue(object(value.evidence) && string(value.evidence.notes) && value.evidence.reviewerId === value.ownerId, 'mapping evidence');
    utc(value.evidence.reviewedAt);
  },
  appStates(value) {
    requireValue(object(value.profile), 'profile');
    references(value, 'weekIds'); references(value, 'historyIds');
    revision(value, 'selectedDay');
    requireValue(object(value.extensions), 'extensions');
  },
  workoutSessions(value) {
    validateLocalDate(value.date);
    requireValue(string(value.place), 'place');
    requireValue(['scheduled', 'in-progress', 'completed', 'skipped', 'rest'].includes(value.status), 'status');
    revision(value, 'planRevision');
    references(value, 'setIds');
    if(value.displayPlaceholder!==undefined)requireValue(typeof value.displayPlaceholder==='boolean'&&(!value.displayPlaceholder||(value.status==='rest'&&value.setIds.length===0)),'display placeholder');
    for(const field of ['note','sensations','pain'])if(value[field]!==undefined&&value[field]!==null)requireValue(typeof value[field]==='string',field);
    if(value.effort!==undefined&&value.effort!==null)requireValue(Number.isInteger(value.effort)&&value.effort>=1&&value.effort<=10,'effort');
    if(value.restAlerts!==undefined)requireValue(typeof value.restAlerts==='boolean','rest alerts');
    if(value.restTimer!==undefined&&value.restTimer!==null){
      const t=value.restTimer;requireValue(object(t)&&t.version===1,'rest timer');
      requireValue(t.sessionId===value.id&&value.setIds.includes(t.setId),'rest timer identity');
      for(const key of ['durationSeconds','startedAt','deadline','remainingSeconds','observedAt'])requireValue(typeof t[key]==='number'&&Number.isFinite(t[key])&&t[key]>=0,'rest timer '+key);
      for(const key of ['paused','needsReview'])requireValue(typeof t[key]==='boolean','rest timer '+key);
    }
  },
  workoutSets(value) {
    for (const field of ['sessionId', 'exerciseId']) requireValue(string(value[field]), field);
    revision(value, 'order');
    measurements(value, 'planned'); measurements(value, 'actual');
    if(value.draft!==undefined)measurements(value,'draft');
    if(value.completed!==undefined)requireValue(typeof value.completed==='boolean','completed');
  },
  exerciseVideos(value) {
    for (const field of ['id', 'exerciseId', 'source', 'rightsStatus']) requireValue(string(value[field]), field);
    requireValue(value.url === null || string(value.url), 'url');
    requireValue(value.language === null || string(value.language), 'language');
    requireValue(['pending', 'validated', 'rejected', 'unavailable'].includes(value.reviewStatus), 'reviewStatus');
    if (value.reviewedAt !== null) utc(value.reviewedAt);
  },
  planProposals(value) {
    revision(value, 'baseRevision');
    requireValue(Array.isArray(value.changes), 'changes');
    references(value, 'reasons');
    requireValue(['pending', 'approved', 'rejected'].includes(value.status), 'status');
    if(value.inputFingerprint!==undefined)requireValue(string(value.inputFingerprint),'inputFingerprint');
    if(value.inputFingerprint!==undefined)requireValue(Array.isArray(value.comparison),'comparison');
    if(value.comparison!==undefined){
      requireValue(Array.isArray(value.comparison),'comparison');
      for(const entry of value.comparison){requireValue(object(entry),'comparison entry');validateLocalDate(entry.date);requireValue(entry.before===null||object(entry.before),'comparison.before');requireValue(entry.after===null||object(entry.after),'comparison.after');references(entry,'reasons');references(entry,'sourceIds');requireValue(typeof entry.preserved==='boolean','comparison.preserved');}
      if(value.inputFingerprint!==undefined){const days=value.changes.flatMap(c=>c.days??[]);const progression=value.changes.filter(c=>c.type==='progression');
       if(!progression.length){requireValue(days.length===value.comparison.length,'comparison length');for(const [i,day] of days.entries()){const entry=value.comparison[i];requireValue(entry.date===day.date&&object(entry.after)&&entry.after.date===day.date&&entry.preserved===!!day.preserved&&proposalDayJSON(entry.after)===proposalDayJSON(day),'comparison alignment');}}
       else {requireValue(progression.length===1&&!days.length&&value.comparison.length>0,'comparison progression');for(const entry of value.comparison){requireValue(object(entry.before)&&object(entry.after)&&entry.before.date===entry.date&&entry.after.date===entry.date&&!entry.preserved&&entry.sourceIds.length>=2,'comparison progression');const copy=structuredClone(entry.after);let matched=false;for(const [i,exercise] of (copy.exercises??[]).entries())for(const [j,set] of (exercise.sets??[]).entries()){const prior=entry.before.exercises?.[i]?.sets?.[j];if(prior&&proposalDayJSON(set.planned)!==proposalDayJSON(prior.planned)){requireValue((exercise.canonicalId??exercise.id)===progression[0].exerciseId&&proposalDayJSON(set.planned)===proposalDayJSON(progression[0].planned),'comparison progression change');set.planned=prior.planned;matched=true;}else if((exercise.canonicalId??exercise.id)===progression[0].exerciseId&&proposalDayJSON(set.planned)===proposalDayJSON(progression[0].planned))matched=true;}requireValue(matched&&proposalDayJSON(copy)===proposalDayJSON(entry.before),'comparison progression alignment');}}
      }
    }

  },
  healthRecords: validateHealthRecord,
  healthSettings: validateHealthSettings,
  privacyPolicies(value) {
    requireValue(categories.includes(value.category), 'category');
    requireValue(['local', 'cloud'].includes(value.storage), 'storage');
    requireValue(typeof value.consent === 'boolean', 'consent');
    requireValue(value.storage !== 'cloud' || value.consent, 'cloud consent');
    requireValue(integer(value.version) && value.version > 0, 'version');
  },
  changeEvents(value) {
    for (const field of ['entity', 'recordId', 'operation', 'authorId', 'deviceId']) requireValue(string(value[field]), field);
    requireValue(value.previousVersion === null || object(value.previousVersion), 'previousVersion');
    revision(value, 'baseRevision');
  },
  syncOperations(value) {
    for (const field of ['operationId', 'recordId', 'status']) requireValue(string(value[field]), field);
    requireValue(categories.includes(value.category), 'category');
    revision(value, 'baseRevision');
    requireValue(object(value.payload), 'payload');
  },
};

// Preserve future JSON fields; never silently turn NaN/Infinity into JSON null,
// discard undefined, or accept cyclic graphs that cannot be persisted faithfully.
function jsonValue(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') { requireValue(Number.isFinite(value), 'finite number'); return; }
  requireValue(typeof value === 'object' && value !== null, 'JSON value');
  requireValue(!ancestors.has(value), 'acyclic JSON');
  const prototype = Object.getPrototypeOf(value);
  requireValue(Array.isArray(value) || prototype === Object.prototype || prototype === null, 'JSON object');
  const keys = Reflect.ownKeys(value);
  for (const key of keys) {
    requireValue(typeof key === 'string', 'JSON string key');
    if (Array.isArray(value) && key === 'length') continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    requireValue(descriptor.enumerable && Object.hasOwn(descriptor, 'value'), 'JSON data property');
    if (Array.isArray(value)) requireValue(/^(0|[1-9]\d*)$/.test(key) && Number(key) < value.length, 'JSON array index');
  }
  if (Array.isArray(value)) requireValue(keys.length === value.length + 1, 'dense JSON array');
  ancestors.add(value);
  for (const item of Array.isArray(value) ? value : Object.values(value)) jsonValue(item, ancestors);
  ancestors.delete(value);
}

export function validateJSON(value) { jsonValue(value); return structuredClone(value); }

/** Validate and detach a versioned record, without migration, defaults or I/O.
 * Collections: workoutSessions, workoutSets, exerciseVideos (public catalogue),
 * planProposals, privacyPolicies, changeEvents, syncOperations (private).
 * Queue statuses, event operations and payloads stay extensible; their execution
 * and cross-record authorization/revision checks belong to their services.
 */
export function validateRecord(collection, value) {
  requireValue(Object.hasOwn(validators, collection), 'collection');
  requireValue(object(value), 'record');
  requireValue(value.schemaVersion === MODEL_VERSION, 'schemaVersion');
  try {
    jsonValue(value);
    if (collection !== 'exerciseVideos') envelope(value);
    validators[collection](value);
  } catch (error) {
    if (error instanceof RangeError) throw new TypeError(`Invalid record date: ${error.message}`, {cause:error});
    throw error;
  }
  return structuredClone(value);
}
