import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareArchive, CHILD_LIST_FIELDS } from '../experiments/planning/archive.js';

// Synthetic Harbiz-shaped archives only.
const date = value => ({ $date: Date.parse(value) });
const event = (ref, extra = {}) => ({ _id: `event-${typeof ref === 'object' ? JSON.stringify(ref) : ref}`, clientId: 'account', type: 'workout', completed: true, removed: false, date: date('2020-01-01T00:00:00Z'), workoutRef: ref, ...extra });
const snapshot = (id, when, exercises = [], general = {}) => ({ id, data: { resultGeneral: { dateCompleted: typeof when === 'string' ? date(when) : when, ...general }, exercises } });
const exercise = (id, name, extra = {}) => ({ type: 'simple', status: 'completed', exerciseId: id, name_provisional: name, target: '8 repeticiones', result: { sets: [{ reps: '0', weight: '0' }, { reps: '8', weight: '12.5' }] }, ...extra });
const sum = object => Object.values(object).reduce((total, value) => total + value, 0);
const one = (when, exercises = [exercise('x', 'Espalda')], options) => prepareArchive({ events: [event('a')], workoutSnapshots: [snapshot('a', when, exercises)] }, options);
/** Every input item is either kept or counted under exactly one reason. */
function assertAccounted(counts) {
  for (const group of ['events', 'snapshots', 'exerciseEntries']) {
    const { input, ...parts } = counts[group];
    assert.equal(sum(parts), input, `${group} counters must add up to the input`);
  }
  const entries = counts.exerciseEntries;
  assert.equal(counts.sessions, counts.events.sessions);
  assert.equal(counts.exercises, entries.simple + entries.simplePartial + counts.notSimple.unfolded.rows);
  assert.equal(sum(counts.notSimple.types), entries.blockHeaders + entries.notSimpleUnfolded + entries.notSimplePartlyUnfolded + entries.notSimpleNestedNotCompleted + entries.notSimpleNotCompleted + entries.notSimpleRootIdOnly + entries.notSimpleUnidentified);
  assert.equal(counts.notSimple.unfolded.entries, entries.notSimpleUnfolded + entries.notSimplePartlyUnfolded);
  assert.equal(sum(counts.notSimple.unfolded.byParentType), counts.notSimple.unfolded.rows);
  assert.equal(sum(counts.conflicts.decidedBy), counts.events.conflictsReplaced + counts.snapshots.conflictsReplaced);
}

test('keeps every date in Madrid civil time, with chronological pseudonyms and no invented units', () => {
  const archive = { events: [event('later'), event('early'), event('empty'), event('other'), event('old')], workoutSnapshots: [
    snapshot('later', '2025-12-31T23:30:00Z', [exercise('b', 'Rodilla y hombro')], { rpe: '5', rate: 4, compliance: 100, time: { hours: '0', minutes: '40', seconds: '12' } }),
    snapshot('early', '2025-01-01T00:00:00Z', [exercise('a', 'Espalda')]),
    snapshot('empty', '2025-02-01T00:00:00Z', [exercise('x', 'cuello', { status: 'missed' })]),
    snapshot('other', '2026-11-01T00:00:00Z', [exercise('a', 'Espalda'), exercise('z', 'pie')]),
    snapshot('old', '2024-10-05T10:00:00Z', [exercise('z', 'pie')]),
  ] };
  const out = prepareArchive(archive);
  assert.deepEqual(out.names, { e001: 'pie', e002: 'Espalda', e003: 'Rodilla y hombro' });
  assert.deepEqual(out.rows.map(row => [row.date, row.sessionId, row.exerciseId]), [
    ['2024-10-05', 's001', 'e001'], ['2025-01-01', 's002', 'e002'], ['2026-01-01', 's004', 'e003'], ['2026-11-01', 's005', 'e002'], ['2026-11-01', 's005', 'e001'],
  ]);
  assert.deepEqual(out.rows[1], { date: '2025-01-01', sessionId: 's002', exerciseId: 'e002', muscles: ['espalda'], effort: null, pain: null, rating: null, difficulty: null, sessionRpe: null, sessionRating: null, compliance: null, sets: [{ reps: 8, kg: null, weight: 12.5, targetReps: 8 }], durationSeconds: null });
  assert.deepEqual(out.rows[2], { date: '2026-01-01', sessionId: 's004', exerciseId: 'e003', muscles: ['hombro', 'rodilla'], effort: null, pain: null, rating: null, difficulty: null, sessionRpe: 5, sessionRating: 4, compliance: 100, sets: [{ reps: 8, kg: null, weight: 12.5, targetReps: 8 }], durationSeconds: 2412 });
  assert.deepEqual(out.uncoveredDays, []);
  assert.deepEqual([out.counts.sessions, out.counts.exercises, out.counts.sessionsWithoutExercises, out.counts.firstDate, out.counts.lastDate], [5, 5, 1, '2024-10-05', '2026-11-01']);
  assert.deepEqual(out.counts.exerciseEntries, { input: 6, invalid: 0, simple: 5, simplePartial: 0, partialWithoutSets: 0, notCompleted: 1, missingExerciseId: 0, blockHeaders: 0, notSimpleUnfolded: 0, notSimplePartlyUnfolded: 0, notSimpleNestedNotCompleted: 0, notSimpleNotCompleted: 0, notSimpleRootIdOnly: 0, notSimpleUnidentified: 0 });
  assertAccounted(out.counts);
});

test('counts every discarded event, snapshot and exercise under one reason', () => {
  const out = prepareArchive({ events: [
    event('good'), event('missing'), event('invalid'), event('removed', { removed: true }), event('unfinished', { completed: false }),
    event(null), event('note', { type: 'note' }), null,
  ], workoutSnapshots: [
    snapshot('good', '2025-06-01T00:00:00Z', [exercise('id', 'Movimiento inventado', { target: 'libre', result: { sets: [{ reps: '0', weight: '0' }, { reps: '6', weight: '' }] } }), exercise(null, 'sin id'), null]),
    snapshot('invalid', 'bad'), snapshot('removed', '2025-06-02T00:00:00Z'), snapshot('orphan', '2025-06-03T00:00:00Z'), { data: {} },
  ] });
  assert.deepEqual(out.counts.events, { input: 8, duplicatesCollapsed: 0, conflictsReplaced: 0, notWorkout: 2, removed: 1, notCompleted: 1, missingReference: 1, missingSnapshot: 1, missingWorkout: 0, invalidDate: 1, dateWithoutZone: 0, sessions: 1 });
  assert.deepEqual(out.counts.snapshots, { input: 5, missingId: 1, duplicatesCollapsed: 0, conflictsReplaced: 0, unused: 3, used: 1 });
  assert.deepEqual(out.counts.exerciseEntries, { input: 3, invalid: 1, simple: 1, simplePartial: 0, partialWithoutSets: 0, notCompleted: 0, missingExerciseId: 1, blockHeaders: 0, notSimpleUnfolded: 0, notSimplePartlyUnfolded: 0, notSimpleNestedNotCompleted: 0, notSimpleNotCompleted: 0, notSimpleRootIdOnly: 0, notSimpleUnidentified: 0 });
  assert.deepEqual(out.rows[0].muscles, []);
  assert.deepEqual(out.rows[0].sets, [{ reps: 6, kg: null, weight: null, targetReps: null }]);
  assertAccounted(out.counts);
});

const group = (extra = {}) => ({ type: 'superset', status: 'completed', ...extra });
const none = { noChildList: 0, rootIdOnly: 0, unidentifiedChild: 0 };

test('non-simple entries are unfolded only through known child lists of a completed parent', () => {
  assert.deepEqual(CHILD_LIST_FIELDS, ['exercises', 'children', 'items', 'subExercises']);
  const out = one('2025-03-03T10:00:00Z', [
    exercise('x', 'Espalda'),
    group({ exercises: [exercise('y', 'Pierna'), exercise('z', 'Hombro', { status: 'skipped' }), { ...exercise('w', 'Cuello'), status: undefined }] }),
    { type: 'circuit', items: [{ children: [exercise('x', 'Espalda')] }, { subExercises: [exercise('v', 'Core')] }, { status: 'skipped', children: [exercise('no', 'Brazo')] }] },
    group({ exercises: [exercise('q', 'Brazo', { status: 'skipped' })] }),
  ]);
  assert.deepEqual(out.rows.map(row => out.names[row.exerciseId]), ['Espalda', 'Pierna', 'Cuello', 'Espalda', 'Core']);
  assert.equal(new Set(out.rows.map(row => row.exerciseId)).size, 4);
  assert.ok(out.rows.every(row => row.date === '2025-03-03' && row.sessionId === 's001'));
  assert.deepEqual(out.rows[1].sets, [{ reps: 8, kg: null, weight: 12.5, targetReps: 8 }]);
  assert.deepEqual(out.uncoveredDays, [], 'everything done that day is identified, or known to be skipped');
  assert.deepEqual(out.counts.exerciseEntries, { input: 4, invalid: 0, simple: 1, simplePartial: 0, partialWithoutSets: 0, notCompleted: 0, missingExerciseId: 0, blockHeaders: 0, notSimpleUnfolded: 2, notSimplePartlyUnfolded: 0, notSimpleNestedNotCompleted: 1, notSimpleNotCompleted: 0, notSimpleRootIdOnly: 0, notSimpleUnidentified: 0 });
  assert.deepEqual(out.counts.notSimple.types, { circuit: 1, superset: 2 });
  assert.deepEqual(out.counts.notSimple.unfolded, { entries: 2, rows: 4, byParentType: { circuit: 2, superset: 2 } });
  assert.deepEqual([out.counts.notSimple.rootIdIgnored, out.counts.notSimple.uncoveredDays, out.counts.notSimple.uncoveredDaysByCause], [0, 0, none]);
  assertAccounted(out.counts);
});

test('a parent that was not completed is not unfolded, whatever its children say', () => {
  const out = one('2025-03-03T10:00:00Z', [exercise('x', 'Espalda'), group({ status: 'skipped', exercises: [{ ...exercise('never', 'Rodilla'), status: undefined }, exercise('nor', 'Cuello')] })]);
  assert.deepEqual(out.rows.map(row => out.names[row.exerciseId]), ['Espalda']);
  assert.deepEqual(out.uncoveredDays, []);
  assert.equal(out.counts.exerciseEntries.notSimpleNotCompleted, 1);
  assertAccounted(out.counts);
});

test('only child lists are followed: alternatives, templates and sets never become rows', () => {
  const child = { ...exercise('y', 'Pierna'), alternatives: [exercise('alt', 'Hombro')], template: exercise('tpl', 'Cuello'), result: { sets: [{ exerciseId: 'in-set', reps: '8', weight: '10' }] } };
  const out = one('2025-03-03T10:00:00Z', [group({ exercises: [child], alternatives: [exercise('alt2', 'Brazo')], template: exercise('tpl2', 'Core'), result: { sets: [{ exerciseId: 'in-set-2' }] } })]);
  assert.deepEqual(Object.values(out.names), ['Pierna']);
  assert.deepEqual(out.rows[0].sets, [{ reps: 8, kg: null, weight: 10, targetReps: 8 }]);
  assert.deepEqual([out.rows.length, out.uncoveredDays.length, out.counts.exerciseEntries.notSimpleUnfolded], [1, 0, 1]);
  assertAccounted(out.counts);
});

test('an identifier on the non-simple entry itself is never taken as the exercise', () => {
  // With children: the children are the exercises and the identifier of the group is only counted.
  const withChildren = one('2025-03-03T10:00:00Z', [group({ exerciseId: 'group-id', name_provisional: 'Grupo', exercises: [exercise('y', 'Pierna'), exercise('z', 'Hombro')] })]);
  assert.deepEqual(Object.values(withChildren.names), ['Pierna', 'Hombro']);
  assert.deepEqual([withChildren.uncoveredDays.length, withChildren.counts.notSimple.rootIdIgnored, withChildren.counts.exerciseEntries.notSimpleUnfolded], [0, 1, 1]);
  assertAccounted(withChildren.counts);
  // The same holds for a group inside a group.
  const nested = one('2025-03-03T10:00:00Z', [group({ exercises: [{ exerciseId: 'inner-group', name_provisional: 'Grupo', children: [exercise('y', 'Pierna')] }] })]);
  assert.deepEqual([Object.values(nested.names), nested.uncoveredDays.length, nested.counts.notSimple.rootIdIgnored], [['Pierna'], 0, 1]);
  // Without children it may be an exercise of another kind, or not: the day is left out until the real data tells.
  const alone = one('2025-03-03T10:00:00Z', [exercise('x', 'Espalda'), { type: 'time', status: 'completed', exerciseId: 'plank', name_provisional: 'Core', result: { sets: [{ reps: '1', weight: '' }] } }]);
  assert.deepEqual(Object.values(alone.names), ['Espalda']);
  assert.deepEqual(alone.uncoveredDays, [{ date: '2025-03-03', reason: 'NOT_SIMPLE' }]);
  assert.deepEqual([alone.counts.exerciseEntries.notSimpleRootIdOnly, alone.counts.notSimple.uncoveredDaysByCause], [1, { ...none, rootIdOnly: 1 }]);
  assertAccounted(alone.counts);
});

test('a child that cannot be identified leaves the day without coverage; the others stay as history', () => {
  const out = one('2025-03-03T10:00:00Z', [group({ exercises: [exercise('y', 'Pierna'), { name_provisional: 'Sin identificador', result: { sets: [] } }, exercise('z', 'Hombro', { status: 'skipped' })] })]);
  assert.deepEqual(out.rows.map(row => out.names[row.exerciseId]), ['Pierna']);
  assert.deepEqual(out.uncoveredDays, [{ date: '2025-03-03', reason: 'NOT_SIMPLE' }]);
  assert.deepEqual([out.counts.exerciseEntries.notSimplePartlyUnfolded, out.counts.notSimple.unfolded.rows, out.counts.notSimple.uncoveredDaysByCause], [1, 1, { ...none, unidentifiedChild: 1 }]);
  assertAccounted(out.counts);
});

test('a completed entry without identifiable exercises leaves its day without coverage', () => {
  const out = prepareArchive({ events: [event('a'), event('b'), event('c'), event('d')], workoutSnapshots: [
    snapshot('a', '2025-03-03T10:00:00Z', [exercise('x', 'Espalda'), group({ title: 'private title' })]),
    snapshot('b', '2025-03-05T10:00:00Z', [{ type: 'emom' }, { status: 'completed', items: [{ label: 'private label' }, 'private text'] }]),
    snapshot('c', '2025-03-07T10:00:00Z', [exercise('x', 'Espalda')]),
    snapshot('d', '2025-03-09T10:00:00Z', [group({ exercises: [] }), group({ rounds: [{ items: [exercise('deep', 'Core')] }] })]),
  ] });
  assert.deepEqual(out.uncoveredDays, [{ date: '2025-03-03', reason: 'NOT_SIMPLE' }, { date: '2025-03-05', reason: 'NOT_SIMPLE' }, { date: '2025-03-09', reason: 'NOT_SIMPLE' }]);
  assert.deepEqual(out.rows.map(row => row.date), ['2025-03-03', '2025-03-07']);
  assert.equal(out.counts.exerciseEntries.notSimpleUnidentified, 5);
  assert.deepEqual(out.counts.notSimple.types, { emom: 1, superset: 3, unknown: 1 });
  assert.deepEqual([out.counts.notSimple.uncoveredDays, out.counts.notSimple.uncoveredDaysByCause], [3, { noChildList: 3, rootIdOnly: 0, unidentifiedChild: 1 }]);
  assertAccounted(out.counts);
});

test('the structural summary of non-simple entries lists field names and never values', () => {
  const out = one('2025-03-03T10:00:00Z', [
    { type: 'superset', status: 'completed', title: 'private title', exercises: [exercise('secret-id', 'Private name')], '64f0c2a1b3d4e5f6a7b8c9d0': { rounds: 3 } },
    { type: 'superset', status: 'completed', exercises: [], notes: ['private note'] },
  ]);
  const summary = out.counts.notSimple.structure;
  assert.deepEqual(Object.keys(summary), ['superset']);
  assert.equal(summary.superset.entries, 2);
  assert.deepEqual(summary.superset.fields, {
    '<clave>': 1, '<clave>.rounds': 1, exercises: 2, 'exercises[]': 1, 'exercises[].exerciseId': 1, 'exercises[].name_provisional': 1, 'exercises[].result': 1, 'exercises[].result.sets': 1,
    'exercises[].result.sets[]': 1, 'exercises[].result.sets[].reps': 1, 'exercises[].result.sets[].weight': 1, 'exercises[].status': 1, 'exercises[].target': 1, 'exercises[].type': 1, notes: 1, 'notes[]': 1, status: 2, title: 1, type: 2,
  });
  assert.deepEqual(Object.keys(summary.superset.fields), Object.keys(summary.superset.fields).sort());
  assert.ok(!/private|secret|64f0c2a1|12\.5|repeticiones/i.test(JSON.stringify(out.counts)));
});

test('identifiers are compared in canonical form: {$oid}, numbers and strings', () => {
  const oid = value => ({ $oid: value });
  const out = prepareArchive({ events: [
    event(oid('5f0000000000000000000001'), { _id: oid('aaaa'), clientId: oid('client') }),
    event(oid('5f0000000000000000000001'), { _id: oid('aaaa'), clientId: oid('client') }),
    event(77, { _id: 5, clientId: 'client' }), event('78', { _id: { compound: [1, 2] }, clientId: 'client' }),
  ], workoutSnapshots: [
    { ...snapshot('5f0000000000000000000001', '2025-03-03T10:00:00Z', [exercise(oid('ex1'), 'Espalda'), exercise(123, 'Pierna')]), clientId: 'client' },
    snapshot('77', '2025-03-05T10:00:00Z', [exercise({ $oid: 'ex1' }, 'Espalda'), exercise('123', 'Pierna'), exercise({ kind: 'custom', n: 1 }, 'Core')]),
    snapshot(78, '2025-03-07T10:00:00Z', [exercise('ex1', 'Espalda'), exercise({ n: 1, kind: 'custom' }, 'Core')]),
  ] });
  assert.deepEqual(out.rows.map(row => [row.date, row.exerciseId]), [['2025-03-03', 'e001'], ['2025-03-03', 'e002'], ['2025-03-05', 'e001'], ['2025-03-05', 'e002'], ['2025-03-05', 'e003'], ['2025-03-07', 'e001'], ['2025-03-07', 'e003']]);
  assert.deepEqual(out.names, { e001: 'Espalda', e002: 'Pierna', e003: 'Core' });
  assert.deepEqual([out.counts.sessions, out.counts.events.duplicatesCollapsed, out.counts.events.missingSnapshot], [3, 1, 0]);
  assert.deepEqual(out.counts.nonStringIds, { clientId: { oid: 2 }, eventId: { number: 1, object: 1, oid: 2 }, workoutRef: { number: 1, oid: 2 }, snapshotId: { number: 1 }, exerciseId: { number: 1, object: 2, oid: 2 } });
  assertAccounted(out.counts);
  assert.throws(() => prepareArchive({ events: [event('a', { clientId: oid('one') }), event('b', { clientId: oid('two') })], workoutSnapshots: [] }), /usuarios/);
  assert.throws(() => prepareArchive({ events: [event('a', { clientId: oid('one') })], workoutSnapshots: [{ ...snapshot('a', '2025-03-03T10:00:00Z'), clientId: 'two' }] }), /usuarios/);
});

test('completion dates: wrapped milliseconds, $numberLong and ISO with a zone; never the machine zone', () => {
  const withDate = (id, value) => { const item = snapshot(id, '2025-01-01T00:00:00Z', [exercise('x', 'Espalda')]); item.data.resultGeneral.dateCompleted = value; return item; };
  const dateOf = value => prepareArchive({ events: [event('a')], workoutSnapshots: [withDate('a', value)] }).rows[0].date;
  assert.equal(dateOf({ $date: { $numberLong: String(Date.parse('2025-06-30T22:30:00Z')) } }), '2025-07-01');
  assert.equal(dateOf({ $date: '2025-06-30T22:30:00.000Z' }), '2025-07-01');
  assert.equal(dateOf('2025-06-30T23:30:00+02:00'), '2025-06-30');
  assert.equal(dateOf('2025-06-30T22:30:00Z'), '2025-07-01');
  const out = prepareArchive({ events: ['a', 'b', 'c', 'd', 'e', 'f'].map(ref => event(ref, { date: date('2025-01-01T10:00:00Z') })), workoutSnapshots: [
    withDate('a', { $date: Date.parse('2025-03-03T10:00:00Z') }),
    withDate('b', { $date: '2025-03-04T10:00:00' }), withDate('c', '2025-03-05T10:00:00'), withDate('d', { $date: '2025-03-06' }),
    withDate('e', { $date: { $numberLong: 'soon' } }), withDate('f', Date.parse('2025-03-08T10:00:00Z')),
  ] });
  assert.deepEqual([out.counts.sessions, out.counts.events.dateWithoutZone, out.counts.events.invalidDate], [1, 3, 2]);
  assert.deepEqual(out.rows.map(row => row.date), ['2025-03-03'], 'the event date is not a substitute');
  assertAccounted(out.counts);
});

test('merges overlapping archives, collapsing identical duplicates', () => {
  const march = { events: [event('a'), event('b')], workoutSnapshots: [snapshot('a', '2025-03-03T10:00:00Z', [exercise('x', 'Espalda')]), snapshot('b', '2025-03-31T10:00:00Z', [exercise('y', 'Pierna')])] };
  const april = { events: [event('b'), event('c')], workoutSnapshots: [snapshot('b', '2025-03-31T10:00:00Z', [exercise('y', 'Pierna')]), snapshot('c', '2025-04-02T10:00:00Z', [exercise('x', 'Espalda')])] };
  const out = prepareArchive([march, april], { archiveNames: ['history_2025-03.json', 'history_2025-04.json'] });
  assert.deepEqual(out.rows.map(row => [row.date, row.exerciseId]), [['2025-03-03', 'e001'], ['2025-03-31', 'e002'], ['2025-04-02', 'e001']]);
  assert.deepEqual([out.counts.archives, out.counts.events.input, out.counts.events.duplicatesCollapsed, out.counts.snapshots.duplicatesCollapsed, out.counts.sessions], [2, 4, 1, 1, 3]);
  assert.deepEqual(out.counts.archiveOrder, ['history_2025-03.json', 'history_2025-04.json']);
  assertAccounted(out.counts);
  assert.deepEqual(prepareArchive([april, march]).rows, out.rows, 'the archive order does not change the rows');
  assert.deepEqual(prepareArchive(march).rows, out.rows.slice(0, 2), 'a single archive is still accepted');
  assert.throws(() => prepareArchive([march, april], { archiveNames: ['only-one.json'] }));
});

test('conflicting duplicates fail with counts only, or are settled on request', () => {
  const first = { events: [event('secret-reference'), event('same')], workoutSnapshots: [snapshot('secret-reference', '2025-01-01T10:00:00Z', [exercise('x', 'Espalda')]), snapshot('same', '2025-01-03T10:00:00Z', [exercise('x', 'Espalda')])] };
  const second = { events: [event('secret-reference', { date: date('2021-01-01T00:00:00Z') }), event('same')], workoutSnapshots: [snapshot('secret-reference', '2025-01-01T10:00:00Z', [exercise('y', 'Pierna')]), snapshot('same', '2025-01-03T10:00:00Z', [exercise('x', 'Espalda')])] };
  assert.throws(() => prepareArchive([first, second]), error => /eventos 1, snapshots 1/.test(error.message) && /--on-conflict latest/.test(error.message) && !/secret|Espalda|Pierna|2025/.test(error.message));
  // Nothing in the content tells which version is newer: the archive given last wins.
  const out = prepareArchive([first, second], { onConflict: 'latest' });
  assert.deepEqual(out.rows.map(row => [row.date, out.names[row.exerciseId]]), [['2025-01-01', 'Pierna'], ['2025-01-03', 'Espalda']]);
  assert.deepEqual([out.counts.events.conflictsReplaced, out.counts.snapshots.conflictsReplaced, out.counts.events.duplicatesCollapsed], [1, 1, 1]);
  assert.deepEqual(out.counts.conflicts.decidedBy, { updateMark: 0, eventUpdateMark: 0, dateCompleted: 0, argumentOrder: 2 });
  assertAccounted(out.counts);
  const reversed = prepareArchive([second, first], { onConflict: 'latest' });
  assert.deepEqual(reversed.rows.map(row => reversed.names[row.exerciseId]), ['Espalda', 'Espalda']);
  assert.throws(() => prepareArchive([first, second], { onConflict: 'first' }), /on-conflict/);
});

test('with latest, the content decides before the order of the archives', () => {
  // As with history_1, history_10, history_2: the last argument is not the most recent export.
  const version = (when, id, extra = {}) => ({ events: [event('a')], workoutSnapshots: [{ ...snapshot('a', when, [exercise(id, id)]), ...extra }] });
  const kept = archives => { const out = prepareArchive(archives, { onConflict: 'latest' }); assertAccounted(out.counts); return [Object.values(out.names)[0], out.counts.conflicts.decidedBy]; };
  const older = version('2025-01-01T10:00:00Z', 'older'), newer = version('2025-01-01T11:00:00Z', 'newer');
  assert.deepEqual(kept([newer, older]), ['newer', { updateMark: 0, eventUpdateMark: 0, dateCompleted: 1, argumentOrder: 0 }]);
  assert.deepEqual(kept([older, newer]), ['newer', { updateMark: 0, eventUpdateMark: 0, dateCompleted: 1, argumentOrder: 0 }]);
  const edited = version('2025-01-01T10:00:00Z', 'edited', { updatedAt: '2025-02-01T00:00:00Z' }), original = version('2025-01-01T11:00:00Z', 'original', { updatedAt: '2025-01-02T00:00:00Z' });
  assert.deepEqual(kept([edited, original]), ['edited', { updateMark: 1, eventUpdateMark: 0, dateCompleted: 0, argumentOrder: 0 }]);
  const stamped = when => ({ events: [event('a', { updatedAt: { $date: Date.parse(when) }, completed: when > '2025-02' })], workoutSnapshots: [snapshot('a', '2025-01-01T10:00:00Z', [exercise('x', 'x')])] });
  assert.equal(prepareArchive([stamped('2025-03-01T00:00:00Z'), stamped('2025-01-15T00:00:00Z')], { onConflict: 'latest' }).counts.sessions, 1, 'the event updated last is the completed one');
  // A snapshot without a mark of its own takes the one of the event that points to it in the same archive.
  const exported = (when, id) => ({ events: [event('a', { updatedAt: when }), event('other', { updatedAt: '2025-06-01T00:00:00Z' })], workoutSnapshots: [snapshot('a', '2025-01-01T10:00:00Z', [exercise(id, id)])] });
  assert.deepEqual(kept([exported('2025-03-01T00:00:00Z', 'recent'), exported('2025-01-15T00:00:00Z', 'stale')]), ['recent', { updateMark: 1, eventUpdateMark: 1, dateCompleted: 0, argumentOrder: 0 }]);
  assert.deepEqual(kept([exported('2025-01-15T00:00:00Z', 'stale'), exported('2025-03-01T00:00:00Z', 'recent')]), ['recent', { updateMark: 1, eventUpdateMark: 1, dateCompleted: 0, argumentOrder: 0 }]);
});

test('two events claiming the same workout are a conflict', () => {
  const archive = { events: [event('a', { _id: 'one' }), event('a', { _id: 'two' })], workoutSnapshots: [snapshot('a', '2025-01-01T10:00:00Z', [exercise('x', 'Espalda')])] };
  assert.throws(() => prepareArchive(archive), /eventos 1, snapshots 0/);
  const out = prepareArchive(archive, { onConflict: 'latest' });
  assert.deepEqual([out.counts.sessions, out.counts.events.conflictsReplaced], [1, 1]);
  assertAccounted(out.counts);
});

test('a missing removed flag does not discard the session, and an empty result fails with counts', () => {
  const absent = event('a'), empty = event('b', { removed: null });
  delete absent.removed;
  const snapshots = [snapshot('a', '2025-01-01T10:00:00Z', [exercise('x', 'Espalda')]), snapshot('b', '2025-01-02T10:00:00Z', [exercise('x', 'Espalda')])];
  const out = prepareArchive({ events: [absent, empty, event('c', { removed: 'yes' })], workoutSnapshots: snapshots });
  assert.deepEqual([out.counts.sessions, out.counts.events.removed, out.counts.removedMissing], [2, 1, 2]);
  assertAccounted(out.counts);
  assert.throws(() => prepareArchive({ events: [event('secret-ref', { completed: false }), event('gone', { removed: true })], workoutSnapshots: snapshots }),
    error => /Ninguna sesión/.test(error.message) && /"notCompleted":1/.test(error.message) && /"removed":1/.test(error.message) && !/secret/.test(error.message));
});

test('rejects mixed accounts, also across archives, without exposing identifiers', () => {
  const hidden = error => /usuario/.test(error.message) && !/secret|private/.test(error.message);
  assert.throws(() => prepareArchive({ events: [event('a'), event('b', { clientId: 'secret-user' })], workoutSnapshots: [] }), hidden);
  assert.throws(() => prepareArchive([{ events: [event('a')], workoutSnapshots: [] }, { events: [event('b', { clientId: 'secret-user' })], workoutSnapshots: [] }]), hidden);
  for (const location of ['wrapper', 'data']) {
    const item = snapshot('ref', '2025-03-01T00:00:00Z', [exercise('id', 'Espalda')]);
    if (location === 'wrapper') item.clientId = 'private-other-account';
    else item.data.clientId = 'private-other-account';
    assert.throws(() => prepareArchive({ events: [event('ref')], workoutSnapshots: [item] }), hidden);
  }
  assert.throws(() => prepareArchive({ events: [event('private', { clientId: null })], workoutSnapshots: [] }), hidden);
  assert.throws(() => prepareArchive({ events: [] }));
  assert.throws(() => prepareArchive([]));
});

test('treats repetition ranges as unknown and maps explicit anatomy without duplicating zones', () => {
  const out = one('2025-03-01T00:00:00Z', [exercise('a', 'Cervical, cuello, escapular, dorsal, torácica, lumbar, deltoides, cuádriceps, femoral, glúteo y tobillo', { target: '15-20 repeticiones' })]);
  assert.deepEqual(out.rows[0].muscles, ['hombro', 'espalda', 'cadera', 'pierna', 'cuello', 'pie']);
  assert.equal(out.rows[0].sets[0].targetReps, null);
});

test('stamps an optional pseudonymous owner and never the source account', () => {
  const out = one('2025-06-30T22:30:00Z', undefined, { ownerId: 'owner-1' });
  assert.equal(out.rows[0].ownerId, 'owner-1');
  assert.ok(!JSON.stringify(out).includes('account'));
});

// The monthly export: {ok, result: [events]}, each workout event carrying its workout. Everything "private" must stay out.
const monthly = (...events) => ({ ok: true, result: events });
const session = (id, when, exercises, extra = {}) => ({
  _id: id, clientId: 'account', professionalId: 'private-professional', type: 'workout', title: 'private title', date: date(when), completed: true, removed: false,
  createdAt: date('2020-01-01T00:00:00Z'), updatedAt: date('2020-01-02T00:00:00Z'), shareWithGroup: false,
  workout: { _id: 'template', name: 'private workout', description: 'private description', exercises, mode: 'standard', ownerName: 'private owner', team: 'private-team', owner: 'private-owner', images: ['https://private.example/i.jpg'], resultGeneral: {} },
  ...extra,
});
const other = (id, type) => ({ _id: id, clientId: 'account', professionalId: 'private-professional', type, title: 'private title', date: date('2025-11-01T10:00:00Z'), completed: true, removed: false, updatedAt: date('2020-01-02T00:00:00Z') });
const entry = (id, name, status = 'completed', extra = {}) => ({
  type: 'simple', exerciseId: id, name_provisional: name, notes: 'private notes', rest: '60', sets: '3', target: '8 repeticiones', status,
  ...(status === 'pending' ? {} : { result: { sets: [{ reps: '8', weight: '12.5' }] } }), supersetExercises: [],
  comment: { comment: 'private comment', date: date('2025-01-01T00:00:00Z'), readed: true }, images_provisional: ['https://private.example/a.jpg'], thumbnailUrl: 'https://private.example/t.jpg', url_provisional: 'https://private.example/u', url: 'https://private.example/v', rounds: 1,
  ...extra,
});
const header = (extra = {}) => ({ type: 'block', blockId: 'private-block', titleBlock: 'private block title', descriptionBlock: 'private block description', status: 'completed', supersetExercises: [], images_provisional: [], ...extra });
const noSnapshots = { input: 0, missingId: 0, duplicatesCollapsed: 0, conflictsReplaced: 0, unused: 0, used: 0 };

test('monthly export: each completed workout event is a session, dated by the event in Madrid time', () => {
  const absent = session('e6', '2025-11-06T10:00:00Z', [entry('a', 'Espalda')]);
  delete absent.completed;
  const out = prepareArchive(monthly(
    session('e2', '2025-11-03T10:00:00Z', [entry('b', 'Pierna'), entry('a', 'Espalda')], { workout: { ...session().workout, exercises: [entry('b', 'Pierna'), entry('a', 'Espalda')], resultGeneral: { rpe: '6', rate: 4, compliance: 90, time: { hours: '1', minutes: '0', seconds: '5' } } } }),
    session('e1', '2025-10-22T22:30:00Z', [entry('a', 'Espalda')]),
    other('v1', 'videoSession'), other('c1', 'cardio'), other('d1', 'document'), other('r1', 'registerActivity'),
    session('e5', '2025-11-05T10:00:00Z', [entry('a', 'Espalda', 'pending')], { completed: false }), absent,
    session('e7', '2025-11-07T10:00:00Z', [entry('a', 'Espalda')], { removed: true }),
  ));
  assert.deepEqual(out.rows.map(row => [row.date, row.sessionId, out.names[row.exerciseId]]), [['2025-10-23', 's001', 'Espalda'], ['2025-11-03', 's002', 'Pierna'], ['2025-11-03', 's002', 'Espalda']]);
  assert.deepEqual(out.names, { e001: 'Espalda', e002: 'Pierna' });
  assert.deepEqual(out.rows[0], { date: '2025-10-23', sessionId: 's001', exerciseId: 'e001', muscles: ['espalda'], effort: null, pain: null, rating: null, difficulty: null, sessionRpe: null, sessionRating: null, compliance: null, sets: [{ reps: 8, kg: null, weight: 12.5, targetReps: 8 }], durationSeconds: null });
  assert.deepEqual([out.rows[1].sessionRpe, out.rows[1].sessionRating, out.rows[1].compliance, out.rows[1].durationSeconds], [6, 4, 90, 3605]);
  assert.deepEqual(out.counts.events, { input: 9, duplicatesCollapsed: 0, conflictsReplaced: 0, notWorkout: 4, removed: 1, notCompleted: 2, missingReference: 0, missingSnapshot: 0, missingWorkout: 0, invalidDate: 0, dateWithoutZone: 0, sessions: 2 });
  assert.deepEqual(out.counts.snapshots, noSnapshots);
  assert.deepEqual([out.counts.sessions, out.counts.exercises, out.counts.firstDate, out.counts.lastDate, out.uncoveredDays], [2, 3, '2025-10-23', '2025-11-03', []]);
  assertAccounted(out.counts);
  assert.ok(!/private|account|template/.test(JSON.stringify([out.rows, out.counts, out.uncoveredDays])));
  assert.ok(!/private/.test(JSON.stringify(out.names)));
});

test('monthly export: a block is a section header, unless it carries children or an identifier', () => {
  const out = prepareArchive(monthly(
    session('e1', '2025-11-03T10:00:00Z', [header(), entry('a', 'Espalda'), entry('b', 'Pierna'), header({ status: 'pending' }), entry('c', 'Hombro', 'pending'), { type: 'block' }]),
    session('e2', '2025-11-05T10:00:00Z', [header({ exercises: [exercise('d', 'Cuello')] }), entry('a', 'Espalda')]),
    session('e3', '2025-11-07T10:00:00Z', [header({ exerciseId: 'block-with-id' }), entry('a', 'Espalda')]),
    session('e4', '2025-11-10T10:00:00Z', [header({ items: [{ label: 'private label' }] }), entry('a', 'Espalda')]),
    session('e5', '2025-11-12T10:00:00Z', [header({ supersetExercises: [entry('z', 'Brazo')] }), entry('a', 'Espalda')]),
  ));
  assert.deepEqual(out.rows.map(row => [row.date, out.names[row.exerciseId]]), [['2025-11-03', 'Espalda'], ['2025-11-03', 'Pierna'], ['2025-11-05', 'Cuello'], ['2025-11-05', 'Espalda'], ['2025-11-07', 'Espalda'], ['2025-11-10', 'Espalda'], ['2025-11-12', 'Espalda']]);
  assert.deepEqual(out.uncoveredDays.map(item => item.date), ['2025-11-07', '2025-11-10', '2025-11-12'], 'headers leave their day evaluable');
  const entries = out.counts.exerciseEntries;
  assert.deepEqual([entries.blockHeaders, entries.notSimpleUnfolded, entries.notSimpleRootIdOnly, entries.notSimpleUnidentified, entries.notSimpleNotCompleted], [3, 1, 1, 2, 0]);
  assert.deepEqual(out.counts.notSimple.uncoveredDaysByCause, { noChildList: 1, rootIdOnly: 1, unidentifiedChild: 1 });
  assert.deepEqual(out.counts.notSimple.types, { block: 7 });
  assert.deepEqual(Object.keys(out.counts.notSimple.structure.block.fields).filter(path => !path.includes('.') && !path.includes('[')), ['blockId', 'descriptionBlock', 'exerciseId', 'exercises', 'images_provisional', 'items', 'status', 'supersetExercises', 'titleBlock', 'type']);
  assertAccounted(out.counts);
  assert.ok(!/private|block-with-id/.test(JSON.stringify([out.rows, out.counts, out.names])));
});

test('monthly export: a partly completed exercise with a real set was done; missed and pending were not', () => {
  const out = prepareArchive(monthly(session('e1', '2025-11-03T10:00:00Z', [
    entry('a', 'Espalda'),
    entry('b', 'Pierna', 'partiallyCompleted', { result: { sets: [{ reps: '', weight: '' }, { reps: '5', weight: '' }] } }),
    entry('c', 'Hombro', 'partiallyCompleted', { result: { sets: [{ reps: '', weight: '' }, { reps: '0', weight: '0' }] } }),
    entry('d', 'Cuello', 'partiallyCompleted', { result: { sets: [] } }), { ...entry('e', 'Brazo', 'partiallyCompleted'), result: undefined },
    entry('f', 'Core', 'missed'), entry('g', 'Cadera', 'pending'),
    entry('', 'Pie', 'partiallyCompleted'),
  ])));
  assert.deepEqual(out.rows.map(row => [out.names[row.exerciseId], row.sets]), [['Espalda', [{ reps: 8, kg: null, weight: 12.5, targetReps: 8 }]], ['Pierna', [{ reps: 5, kg: null, weight: null, targetReps: 8 }]]]);
  assert.deepEqual(out.counts.exerciseEntries, { input: 8, invalid: 0, simple: 1, simplePartial: 1, partialWithoutSets: 3, notCompleted: 2, missingExerciseId: 1, blockHeaders: 0, notSimpleUnfolded: 0, notSimplePartlyUnfolded: 0, notSimpleNestedNotCompleted: 0, notSimpleNotCompleted: 0, notSimpleRootIdOnly: 0, notSimpleUnidentified: 0 });
  assert.deepEqual(out.uncoveredDays, []);
  assertAccounted(out.counts);
  // The same rule holds in the format with snapshots.
  assert.equal(one('2025-03-03T10:00:00Z', [exercise('x', 'Espalda', { status: 'partiallyCompleted' })]).counts.exerciseEntries.simplePartial, 1);
});

test('monthly export: superset members of a simple entry are counted and never unfolded', () => {
  const out = prepareArchive(monthly(session('e1', '2025-11-03T10:00:00Z', [
    entry('a', 'Espalda', 'completed', { supersetExercises: [entry('m', 'Pierna'), entry('n', 'Hombro')] }),
    entry('b', 'Cuello', 'pending', { supersetExercises: [entry('o', 'Brazo')] }), { ...entry('c', 'Core'), supersetExercises: undefined },
  ])));
  assert.deepEqual(out.rows.map(row => out.names[row.exerciseId]), ['Espalda', 'Core']);
  assert.deepEqual([out.counts.simpleWithSupersetMembers, out.counts.exerciseEntries.simple, out.counts.exerciseEntries.notCompleted, out.uncoveredDays], [2, 2, 1, []]);
  assert.equal(one('2025-03-03T10:00:00Z').counts.simpleWithSupersetMembers, 0);
  assertAccounted(out.counts);
});

test('monthly export: a completed workout with nothing done is a session without exercises', () => {
  const out = prepareArchive(monthly(
    session('e1', '2025-11-03T10:00:00Z', [entry('a', 'Espalda')]),
    session('e2', '2025-11-05T10:00:00Z', [header(), entry('a', 'Espalda', 'pending'), entry('b', 'Pierna', 'missed')]),
    session('e3', '2025-11-07T10:00:00Z', undefined), session('e4', '2025-11-09T10:00:00Z', [entry('a', 'Espalda')], { workout: undefined }),
    session('e5', '2025-11-11T10:00:00Z', [entry('a', 'Espalda')], { date: { $date: 'soon' } }), session('e6', '2025-11-13T10:00:00Z', [entry('a', 'Espalda')], { date: '2025-11-13T10:00:00' }),
  ));
  assert.deepEqual(out.rows.map(row => [row.date, row.sessionId]), [['2025-11-03', 's001']]);
  assert.deepEqual([out.counts.sessions, out.counts.sessionsWithoutExercises, out.counts.lastDate, out.uncoveredDays], [3, 2, '2025-11-07', []]);
  assert.deepEqual([out.counts.events.missingWorkout, out.counts.events.invalidDate, out.counts.events.dateWithoutZone], [1, 1, 1]);
  assertAccounted(out.counts);
});

test('monthly export: several archives, repeated events and conflicts settled by updatedAt', () => {
  const october = monthly(session('e1', '2025-10-30T10:00:00Z', [entry('a', 'Espalda')]), session('e2', '2025-10-31T10:00:00Z', [entry('b', 'Pierna')]));
  const november = monthly(session('e2', '2025-10-31T10:00:00Z', [entry('b', 'Pierna')]), session('e3', '2025-11-03T10:00:00Z', [entry('a', 'Espalda')]));
  const out = prepareArchive([november, october], { archiveNames: ['2025-11.json', '2025-10.json'] });
  assert.deepEqual(out.rows.map(row => [row.date, out.names[row.exerciseId]]), [['2025-10-30', 'Espalda'], ['2025-10-31', 'Pierna'], ['2025-11-03', 'Espalda']]);
  assert.deepEqual([out.counts.archives, out.counts.events.input, out.counts.events.duplicatesCollapsed, out.counts.sessions], [2, 4, 1, 3]);
  assertAccounted(out.counts);
  // The template identifier repeats between events and is not their identity.
  assert.equal(new Set(out.rows.map(row => row.sessionId)).size, 3);
  const version = (when, id) => monthly(session('secret-event', '2025-11-03T10:00:00Z', [entry(id, id)], { updatedAt: date(when) }));
  const older = version('2025-11-03T12:00:00Z', 'stale'), newer = version('2025-11-04T09:00:00Z', 'recent');
  assert.throws(() => prepareArchive([older, newer]), error => /eventos 1, snapshots 0/.test(error.message) && !/secret|stale|recent/.test(error.message));
  for (const archives of [[older, newer], [newer, older]]) {
    const latest = prepareArchive(archives, { onConflict: 'latest' });
    assert.deepEqual([Object.values(latest.names), latest.counts.conflicts.decidedBy], [['recent'], { updateMark: 1, eventUpdateMark: 0, dateCompleted: 0, argumentOrder: 0 }]);
    assertAccounted(latest.counts);
  }
  // Both formats may be given together.
  const mixed = prepareArchive([{ events: [event('a')], workoutSnapshots: [snapshot('a', '2025-03-03T10:00:00Z', [exercise('x', 'Hombro')])] }, october]);
  assert.deepEqual(mixed.rows.map(row => [row.date, mixed.names[row.exerciseId]]), [['2025-03-03', 'Hombro'], ['2025-10-30', 'Espalda'], ['2025-10-31', 'Pierna']]);
  assert.deepEqual([mixed.counts.snapshots.used, mixed.counts.snapshots.unused, mixed.counts.sessions], [1, 0, 3]);
  assertAccounted(mixed.counts);
});

test('monthly export: a failed or malformed file and mixed accounts are refused without showing content', () => {
  const good = session('e1', '2025-11-03T10:00:00Z', [entry('a', 'Espalda')]);
  const hidden = pattern => error => pattern.test(error.message) && !/private|secret|Espalda|account/.test(error.message);
  assert.throws(() => prepareArchive({ ok: false, result: [good] }), hidden(/Archivo inválido.*ok/));
  assert.throws(() => prepareArchive({ ok: false, result: 'private error text' }), hidden(/Archivo inválido/));
  assert.throws(() => prepareArchive({ ok: true, result: { message: 'private' } }), hidden(/Archivo inválido.*result/));
  assert.throws(() => prepareArchive({ ok: true, result: null }), hidden(/Archivo inválido/));
  assert.throws(() => prepareArchive([monthly(good), { ok: 'no', result: [good] }]), hidden(/Archivo inválido/));
  assert.throws(() => prepareArchive({ ok: true }), hidden(/Archivo inválido/));
  assert.throws(() => prepareArchive(monthly(good, session('e2', '2025-11-05T10:00:00Z', [], { clientId: 'secret-user' }))), hidden(/usuarios/));
  assert.throws(() => prepareArchive([monthly(good), monthly(other('v1', 'videoSession'), { ...other('v2', 'cardio'), clientId: 'secret-user' })]), hidden(/usuarios/));
  assert.throws(() => prepareArchive(monthly(session('e1', '2025-11-03T10:00:00Z', [], { clientId: '' }))), hidden(/sin usuario/));
  assert.throws(() => prepareArchive(monthly(session('secret-event', '2025-11-03T10:00:00Z', [], { completed: false }), other('v1', 'document'))), hidden(/Ninguna sesión.*"notCompleted":1.*"notWorkout":1|Ninguna sesión.*"notWorkout":1.*"notCompleted":1/));
  assert.equal(prepareArchive({ result: [good] }).counts.sessions, 1, 'ok may be absent, never false');
});
