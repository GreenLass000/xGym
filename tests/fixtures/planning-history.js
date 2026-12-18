import {exercises as validatedExercises} from './planning.js';

const OWNER = 'synthetic-owner';
const profile = {
  ownerId: OWNER, days: 2, minutes: 20, place: 'gym', goal: 'strength',
  equipment: ['rack'], restrictions: [],
};
const catalogue = () => validatedExercises().reverse();
const standardExpected = {
  week: [
    {date: '2026-12-14', exerciseIds: ['row', 'press']},
    {date: '2026-12-17', exerciseIds: ['row', 'press']},
  ],
};

const originalSession = {
  schemaVersion: 1, id: 'session:corrected-example', ownerId: OWNER,
  revision: 1, updatedAt: '2026-12-07T18:00:00.000Z', origin: 'manual',
  date: '2026-12-07', place: 'gym', status: 'completed', planRevision: 1,
  setIds: ['set:corrected-example'],
};
const correctedSession = {
  ...originalSession, revision: 2, updatedAt: '2026-12-07T18:10:00.000Z', origin: 'harbiz',
  sourceIdentity: 'harbiz:session:corrected-example',
  sourceRecordId: 'source:corrected-example', readOnlySource: true,
};
const originalSet = {
  schemaVersion: 1, id: 'set:corrected-example', ownerId: OWNER,
  revision: 1, updatedAt: '2026-12-07T18:00:00.000Z', origin: 'manual',
  sessionId: originalSession.id, exerciseId: 'squat', order: 0,
  planned: {reps: 8, kg: 60}, actual: {reps: 7, kg: 60}, completed: true,
};
const correctedSet = {
  ...originalSet, revision: 2, updatedAt: '2026-12-07T18:10:00.000Z',
  actual: {reps: 8, kg: 62.5},
};
const importedSource = {
  schemaVersion: 1, id: 'source:corrected-example', ownerId: OWNER,
  revision: 2, updatedAt: '2026-12-07T18:12:00.000Z', origin: 'harbiz',
  sourceSystem: 'harbiz', identity: correctedSession.sourceIdentity,
  sessionId: correctedSession.id, sourceSessionRevision: correctedSession.revision,
  contentHash: 'synthetic-hash', batchId: 'synthetic-batch',
  snapshot: {sessionId: originalSession.id, setId: originalSet.id},
  normalized: {sessionId: correctedSession.id, setId: correctedSet.id, revision: correctedSet.revision},
};

const machineSet = (id, sessionId, exerciseId, date, order = 0) => ({
  schemaVersion: 1, id, ownerId: OWNER, revision: 1,
  updatedAt: `${date}T18:00:00.000Z`, origin: 'manual',
  sessionId, exerciseId, order,
  planned: {reps: 10, kg: 35}, actual: {reps: 10, kg: 35}, completed: true,
  machine: id.includes('plate') ? 'plate-loaded-row' : 'cable-row',
  variant: id.includes('plate') ? 'plate-loaded-row' : 'seated-cable-row',
});
const machineSession = (id, date, setIds) => ({
  schemaVersion: 1, id, ownerId: OWNER, revision: 1,
  updatedAt: `${date}T18:30:00.000Z`, origin: 'manual', date,
  place: 'gym', status: 'completed', planRevision: 1, setIds,
});

const fixedSession = {
  schemaVersion: 1, id: 'session:fixed-monday', ownerId: OWNER,
  revision: 1, updatedAt: '2026-12-14T19:00:00.000Z', origin: 'manual',
  date: '2026-12-14', place: 'gym', status: 'completed', planRevision: 1,
  setIds: ['set:fixed-monday'],
};
const fixedSet = machineSet('set:fixed-monday', fixedSession.id, 'squat', '2026-12-14');
fixedSet.machine = null;
fixedSet.variant = 'barbell-back-squat';
const blockedSession = {
  schemaVersion: 1, id: 'session:blocked-wednesday', ownerId: OWNER,
  revision: 1, updatedAt: '2026-12-16T07:00:00.000Z', origin: 'manual',
  date: '2026-12-16', place: 'gym', status: 'rest', planRevision: 1,
  setIds: [],
};

const cases = {
  standard: {
    ownerId: OWNER, profile, catalogue: catalogue(), sessions: [], sets: [],
    revisions: [], startDate: '2026-12-14', expected: standardExpected,
  },
  'p1-r1-corrected-reimport': {
    ownerId: OWNER, profile, catalogue: catalogue(),
    sessions: [originalSession, correctedSession], sets: [originalSet, correctedSet],
    revisions: [importedSource], startDate: '2026-12-14',
    expected: {
      history: {sessionCount: 1, setCount: 1, date: '2026-12-07', exerciseId: 'squat', actual: {reps: 8, kg: 62.5}},
      provenance: {sourceIdentity: importedSource.identity, sourceRecordId: importedSource.id, sessionId: importedSource.sessionId, sourceSessionRevision: importedSource.sourceSessionRevision, snapshotSetId: 'set:corrected-example', normalizedSetId: 'set:corrected-example'},
    },
  },
  'two-machines': {
    ownerId: OWNER, profile, catalogue: catalogue(),
    sessions: [
      machineSession('session:cable-a', '2026-11-23', ['set:cable-a']),
      machineSession('session:cable-b', '2026-11-30', ['set:cable-b']),
      machineSession('session:plate-row', '2026-12-07', ['set:plate-row']),
    ],
    sets: [machineSet('set:cable-a', 'session:cable-a', 'row', '2026-11-23'), machineSet('set:cable-b', 'session:cable-b', 'row', '2026-11-30'), machineSet('set:plate-row', 'session:plate-row', 'row', '2026-12-07')],
    revisions: [
      {schemaVersion: 1, id: 'source:cable-a', ownerId: OWNER, revision: 1, updatedAt: '2026-11-23T18:00:00.000Z', origin: 'harbiz', sourceSystem: 'harbiz', identity: 'set:cable-a', contentHash: 'synthetic-cable-a', batchId: 'synthetic-machines', snapshot: {machine: 'cable-row'}, normalized: {machine: 'cable-row', date: '2026-11-23'}},
      {schemaVersion: 1, id: 'source:cable-b', ownerId: OWNER, revision: 1, updatedAt: '2026-11-30T18:00:00.000Z', origin: 'harbiz', sourceSystem: 'harbiz', identity: 'set:cable-b', contentHash: 'synthetic-cable-b', batchId: 'synthetic-machines', snapshot: {machine: 'cable-row'}, normalized: {machine: 'cable-row', date: '2026-11-30'}},
      {schemaVersion: 1, id: 'source:plate-row', ownerId: OWNER, revision: 1, updatedAt: '2026-12-07T18:00:00.000Z', origin: 'harbiz', sourceSystem: 'harbiz', identity: 'set:plate-row', contentHash: 'synthetic-plate-row', batchId: 'synthetic-machines', snapshot: {machine: 'plate-loaded-row'}, normalized: {machine: 'plate-loaded-row', date: '2026-12-07'}},
    ],
    startDate: '2026-12-14',
    expected: {comparableExposureDates: ['2026-11-23', '2026-11-30'], excludedDate: '2026-12-07', reason: 'different machine', variant: 'seated-cable-row', target: {reps: 10, kg: 35}, progression: {action: 'maintain', kg: 35, reason: 'no demonstrated increase; keep previous load'}},
  },
  'fixed-and-blocked-week': {
    ownerId: OWNER,
    profile: {...profile, days: 3}, catalogue: catalogue(),
    sessions: [fixedSession, blockedSession], sets: [fixedSet], revisions: [], startDate: '2026-12-14',
    availability: {availableDates: ['2026-12-14', '2026-12-17', '2026-12-19'], blockedDates: ['2026-12-16']},
    expected: {
      preserved: [{date: '2026-12-14', sessionId: fixedSession.id}],
      blockedDates: ['2026-12-16'],
      newSessionDates: ['2026-12-17', '2026-12-19'],
    },
  },
};

/** Return isolated mutable copies so consumers cannot contaminate later cases. */
export function makePlanningFixture(caseId) {
  if (!Object.hasOwn(cases, caseId)) throw new RangeError(`Unknown planning fixture: ${caseId}`);
  const fixture = cases[caseId];
  return structuredClone(fixture);
}
