// Local-only conversion of one or several Harbiz archives, in either format:
//   {events, workoutSnapshots}  events pointing to workout snapshots by workoutRef;
//   {ok, result: [events]}      the monthly export, each workout event carrying its
//                               own `workout` ({exercises, resultGeneral...}).
// The returned names table contains source names and must remain local; the rows
// contain only pseudonymous identifiers. Nothing is dropped silently: in
// counts.events, counts.snapshots and counts.exerciseEntries the other counters
// add up to `input`. Error messages and counts carry numbers, types and field
// names, never identifiers, names or other values.
const madridDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
const zones = [
  ['hombro', /\b(?:hombros?|deltoides)\b/],
  ['espalda', /\b(?:espaldas?|escapular(?:es)?|dorsal(?:es)?|toracic[ao]s?|lumbar(?:es)?)\b/],
  ['cadera', /\b(?:caderas?|gluteos?)\b/],
  ['rodilla', /\brodillas?\b/], ['pierna', /\b(?:piernas?|cuadriceps|femoral(?:es)?)\b/],
  ['cuello', /\b(?:cuellos?|cervical(?:es)?)\b/], ['brazo', /\bbrazos?\b/],
  ['pie', /\b(?:pie|pies|tobillos?)\b/], ['core', /\bcore\b/],
];
const count = (object, key, by = 1) => { object[key] = (object[key] ?? 0) + by; };
const sorted = object => Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));

function number(value) {
  if ((typeof value !== 'string' && typeof value !== 'number') || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
/** JSON with sorted keys: equal values give equal text whatever their key order. */
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
/**
 * Canonical text of an identifier, so that {$oid:"a"}, "a", 123 and "123" meet:
 * {$oid} gives its string, a primitive its String and any other object its
 * stable JSON. Absent or empty gives ''. `type` is null for a plain string.
 */
function identifier(value) {
  if (value == null || value === '') return { key: '', type: null };
  if (typeof value === 'string') return { key: value, type: null };
  if (typeof value !== 'object') return { key: String(value), type: typeof value };
  if (typeof value.$oid === 'string' && Object.keys(value).length === 1) return { key: value.$oid, type: 'oid' };
  return { key: stableJson(value), type: 'object' };
}
/**
 * An instant from {$date: ms}, {$date: {$numberLong: "ms"}}, {$date: ISO} or a
 * bare ISO string, always with an explicit zone. An ISO text without zone would
 * be read in the zone of this machine, so it is refused and counted apart; a
 * bare number has no known unit.
 */
function instant(value) {
  let raw = value, wrapped = false;
  if (raw && typeof raw === 'object') { raw = raw.$date; wrapped = true; }
  if (raw && typeof raw === 'object') raw = typeof raw.$numberLong === 'string' && /^-?\d+$/.test(raw.$numberLong) ? Number(raw.$numberLong) : NaN;
  if (typeof raw === 'string') {
    if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/.test(raw)) return { problem: 'dateWithoutZone' };
    raw = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? Date.parse(raw) : NaN;
  } else if (!wrapped) raw = NaN;
  return typeof raw === 'number' && Number.isFinite(raw) && !Number.isNaN(new Date(raw).getTime()) ? { ms: raw } : { problem: 'invalidDate' };
}
const completion = snapshot => instant(snapshot?.data?.resultGeneral?.dateCompleted);
function updateMark(item) {
  for (const holder of [item, item?.data]) {
    for (const name of ['updatedAt', 'updated_at', 'dateUpdated', 'lastModified', 'modifiedAt']) {
      const { ms } = instant(holder?.[name]);
      if (ms !== undefined) return ms;
    }
  }
  return undefined;
}
/**
 * Which of two different versions of the same item is the newer one: the later
 * update mark, else (snapshots) the later completion, else the archive given last.
 * A snapshot without a mark of its own borrows the one of the event that points
 * to it in its archive (`borrowed`).
 */
function newer(previous, next, isSnapshot, borrowed) {
  const own = [updateMark(previous), updateMark(next)], marks = [own[0] ?? borrowed.get(previous), own[1] ?? borrowed.get(next)];
  if (marks[0] !== undefined && marks[1] !== undefined && marks[0] !== marks[1]) return { winner: marks[1] > marks[0] ? next : previous, by: own.includes(undefined) ? 'eventUpdateMark' : 'updateMark' };
  const completed = isSnapshot ? [completion(previous).ms, completion(next).ms] : [];
  if (completed[0] !== undefined && completed[1] !== undefined && completed[0] !== completed[1]) return { winner: completed[1] > completed[0] ? next : previous, by: 'dateCompleted' };
  return { winner: next, by: 'argumentOrder' };
}
function duration(time) {
  if (!time || typeof time !== 'object') return null;
  const parts = [number(time.hours), number(time.minutes), number(time.seconds)];
  if (parts.some(part => part === null || part < 0)) return null;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}
// The source weight has no unit, so it stays in `weight` and `kg` is unknown.
function exerciseSets(exercise) {
  const match = typeof exercise.target === 'string' ? exercise.target.match(/^\s*(\d+)\s*repeticiones?\s*$/i) : null;
  const targetReps = match ? Number(match[1]) : null;
  return (Array.isArray(exercise.result?.sets) ? exercise.result.sets : []).flatMap(set => {
    const reps = number(set?.reps);
    const weight = number(set?.weight);
    if ((reps === null || reps === 0) && (weight === null || weight === 0)) return [];
    return [{ reps, kg: null, weight, targetReps }];
  });
}
/**
 * The only fields through which an entry that is not `simple` is unfolded: lists
 * of child exercises. Extend it after reading counts.notSimple.structure of the
 * real data; any other field (alternatives, template, result, sets...) may hold
 * exercises that were never done.
 */
export const CHILD_LIST_FIELDS = ['exercises', 'children', 'items', 'subExercises'];
const notDone = node => node.status != null && node.status !== 'completed';
const childrenOf = node => CHILD_LIST_FIELDS.flatMap(field => Array.isArray(node[field]) ? node[field] : []);
const members = node => Array.isArray(node.supersetExercises) ? node.supersetExercises.length : 0;
/**
 * A `block` entry of the monthly export is the header of a section: the exercises
 * of the section are the `simple` entries that follow it in the flat list. Only a
 * block with no identifier, no children and no superset members is a header.
 */
const isBlockHeader = node => node.type === 'block' && !identifier(node.exerciseId).key && !childrenOf(node).length && !members(node);
/**
 * Unfolds the children of a group that was done. A child with a child list is a
 * group itself; otherwise it is an exercise if it carries an exerciseId. A child
 * explicitly not completed is known not to have been done; one that cannot be
 * identified is counted in `unknown`. The identifier of a group is never used.
 */
function unfold(group, found = { done: [], unknown: 0, groupIds: 0 }, depth = 0) {
  if (identifier(group.exerciseId).key) found.groupIds++;
  for (const child of childrenOf(group)) {
    if (!child || typeof child !== 'object' || depth >= 8) found.unknown++;
    else if (notDone(child)) continue;
    else if (childrenOf(child).length) unfold(child, found, depth + 1);
    else if (identifier(child.exerciseId).key) found.done.push(child);
    else found.unknown++;
  }
  return found;
}
/** Field paths of an entry (`a.b`, `list[]`), names only. A key that looks like data is shown as <clave>. */
function fieldPaths(node, prefix = '', paths = new Set(), depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return paths;
  if (Array.isArray(node)) {
    if (node.length) paths.add(`${prefix}[]`);
    for (const item of node) fieldPaths(item, `${prefix}[]`, paths, depth + 1);
    return paths;
  }
  for (const [key, value] of Object.entries(node)) {
    const name = /^[A-Za-z_$][\w$-]{0,39}$/.test(key) && !/^[0-9a-f]{12,}$/i.test(key) && !/\d{4,}/.test(key) ? key : '<clave>';
    const path = prefix ? `${prefix}.${name}` : name;
    paths.add(path);
    fieldPaths(value, path, paths, depth + 1);
  }
  return paths;
}

/**
 * prepareArchive(archive | archives[], {onConflict = 'error' | 'latest', ownerId, archiveNames})
 * returns {rows, uncoveredDays, names, counts} with every completed session of every date.
 *
 * In the monthly export a session is a workout event with `completed: true`: its
 * identity is the _id of the event (workout._id is the template and repeats), its
 * date is the date of the event, as the export has no completion instant, and a
 * conflict between two versions is settled by updatedAt. A completed session in
 * which no exercise was done stays a session without rows: for the experiment
 * that day has no exercises.
 *
 * A `simple` entry gives a row when it is completed, or partly completed with at
 * least one real set (reps or weight above zero); `missed`, `pending` and any
 * other status give none. Its supersetExercises are never unfolded, only counted
 * when not empty (counts.simpleWithSupersetMembers). Block headers are counted
 * in exerciseEntries.blockHeaders and say nothing about the day.
 *
 * An entry whose type is not `simple` (superset, circuit...) is never an
 * exercise itself. If it was not completed it is only counted. Otherwise its
 * children, reached only through CHILD_LIST_FIELDS, become ordinary rows when
 * they carry an exerciseId and are not marked as not completed. When what was
 * done cannot be fully known (no child list, or a child that was done and has
 * no exerciseId) the date goes to uncoveredDays with reason NOT_SIMPLE: it gives
 * no labels and stays out of the metrics, while the identified children remain
 * as history. counts.notSimple.uncoveredDaysByCause tells why (a day may have
 * several causes): noChildList, rootIdOnly (no child list but an exerciseId on
 * the entry, which may be an exercise of another kind) and unidentifiedChild.
 */
export function prepareArchive(input, { onConflict = 'error', ownerId, archiveNames } = {}) {
  const given = Array.isArray(input) ? input : [input], embedded = new WeakSet();
  if (!given.length) throw new Error('Archivo inválido: no se ha dado ninguno.');
  const archives = given.map(archive => {
    const monthly = Boolean(archive) && typeof archive === 'object' && Object.hasOwn(archive, 'result');
    const valid = monthly ? Array.isArray(archive.result) && (archive.ok === true || archive.ok === undefined) : Boolean(archive) && Array.isArray(archive.events) && Array.isArray(archive.workoutSnapshots);
    if (!valid) throw new Error('Archivo inválido: se esperan events y workoutSnapshots, o bien result como lista de eventos con ok distinto de false.');
    if (!monthly) return archive;
    for (const event of archive.result) if (event && typeof event === 'object') embedded.add(event);
    return { events: archive.result, workoutSnapshots: [] };
  });
  if (!['error', 'latest'].includes(onConflict)) throw new Error('Valor inválido de --on-conflict: use error o latest.');
  if (archiveNames !== undefined && (!Array.isArray(archiveNames) || archiveNames.length !== archives.length)) throw new Error('Se espera un nombre por archivo.');
  const allEvents = archives.flatMap(archive => archive.events), allSnapshots = archives.flatMap(archive => archive.workoutSnapshots);
  const counts = {
    archives: archives.length, archiveOrder: archiveNames ?? null, firstDate: null, lastDate: null, sessions: 0, exercises: 0, sessionsWithoutExercises: 0,
    events: { input: allEvents.length, duplicatesCollapsed: 0, conflictsReplaced: 0, notWorkout: 0, removed: 0, notCompleted: 0, missingReference: 0, missingSnapshot: 0, missingWorkout: 0, invalidDate: 0, dateWithoutZone: 0, sessions: 0 },
    removedMissing: 0, simpleWithSupersetMembers: 0,
    snapshots: { input: allSnapshots.length, missingId: 0, duplicatesCollapsed: 0, conflictsReplaced: 0, unused: 0, used: 0 },
    conflicts: { decidedBy: { updateMark: 0, eventUpdateMark: 0, dateCompleted: 0, argumentOrder: 0 } },
    exerciseEntries: { input: 0, invalid: 0, simple: 0, simplePartial: 0, partialWithoutSets: 0, notCompleted: 0, missingExerciseId: 0, blockHeaders: 0, notSimpleUnfolded: 0, notSimplePartlyUnfolded: 0, notSimpleNestedNotCompleted: 0, notSimpleNotCompleted: 0, notSimpleRootIdOnly: 0, notSimpleUnidentified: 0 },
    notSimple: { types: {}, unfolded: { entries: 0, rows: 0, byParentType: {} }, rootIdIgnored: 0, uncoveredDays: 0, uncoveredDaysByCause: { noChildList: 0, rootIdOnly: 0, unidentifiedChild: 0 }, structure: {} },
    nonStringIds: { clientId: {}, eventId: {}, workoutRef: {}, snapshotId: {}, exerciseId: {} },
  };
  /** Canonical key of an identifier, counting the ones that did not come as a string. */
  const keyOf = (kind, value) => {
    const { key, type } = identifier(value);
    if (type) count(counts.nonStringIds[kind], type);
    return key;
  };
  /** Keeps one item per key: identical repeats collapse; of two different versions the newer stays. */
  const merge = (map, key, value, counter, isSnapshot) => {
    if (!map.has(key)) return map.set(key, value);
    if (stableJson(map.get(key)) === stableJson(value)) return counter.duplicatesCollapsed++;
    const { winner, by } = newer(map.get(key), value, isSnapshot, eventMarks);
    counter.conflictsReplaced++;
    count(counts.conflicts.decidedBy, by);
    return map.set(key, winner);
  };

  const snapshots = new Map(), eventMarks = new WeakMap();
  for (const archive of archives) {
    const marks = new Map();
    for (const event of archive.events) {
      const reference = identifier(event?.workoutRef).key, mark = updateMark(event);
      if (reference && mark !== undefined) marks.set(reference, Math.max(marks.get(reference) ?? mark, mark));
    }
    for (const snapshot of archive.workoutSnapshots) {
      const id = keyOf('snapshotId', snapshot?.id);
      if (!id) { counts.snapshots.missingId++; continue; }
      if (marks.has(id)) eventMarks.set(snapshot, marks.get(id));
      merge(snapshots, id, snapshot, counts.snapshots, true);
    }
  }
  // The same event may come in several archives; without an id only an identical copy is the same event.
  const events = new Map(), accounts = new Set();
  for (const event of allEvents) {
    const id = keyOf('eventId', event?._id), account = keyOf('clientId', event?.clientId);
    keyOf('workoutRef', event?.workoutRef);
    if (account) accounts.add(account);
    merge(events, id ? `id:${id}` : `content:${stableJson(event)}`, event, counts.events, false);
  }
  if (accounts.size > 1) throw new Error('El archivo mezcla varios usuarios.');
  const byReference = new Map(), carried = [];
  for (const [key, event] of events) {
    if (event?.type !== 'workout') { counts.events.notWorkout++; continue; }
    // A missing flag is not a deletion; otherwise an export without the field would lose every session.
    if (event.removed == null) counts.removedMissing++;
    else if (event.removed !== false) { counts.events.removed++; continue; }
    if (event.completed !== true) { counts.events.notCompleted++; continue; }
    if (!identifier(event.clientId).key.trim()) throw new Error('Hay sesiones sin usuario.');
    if (embedded.has(event)) { carried.push([key, event]); continue; }
    const reference = identifier(event.workoutRef).key;
    if (!reference) { counts.events.missingReference++; continue; }
    merge(byReference, reference, event, counts.events, false);
  }
  if (onConflict === 'error' && counts.events.conflictsReplaced + counts.snapshots.conflictsReplaced > 0) {
    throw new Error(`Duplicados en conflicto: eventos ${counts.events.conflictsReplaced}, snapshots ${counts.snapshots.conflictsReplaced}. Use --on-conflict latest para conservar la versión más reciente (por marca de actualización o fecha de finalización y, si no la hay, la del último archivo indicado).`);
  }

  const sessions = [];
  for (const [reference, event] of byReference) {
    const snapshot = snapshots.get(reference);
    if (!snapshot) { counts.events.missingSnapshot++; continue; }
    for (const owner of [snapshot.clientId, snapshot.data?.clientId]) {
      if (identifier(owner).key && identifier(owner).key !== identifier(event.clientId).key) throw new Error('El archivo mezcla varios usuarios.');
    }
    // Only the completion instant of the snapshot dates a session; the event date is its schedule.
    const { ms, problem } = completion(snapshot);
    if (problem) { counts.events[problem]++; continue; }
    sessions.push({ data: snapshot.data, timestamp: ms, date: madridDate.format(ms), reference });
  }
  counts.snapshots.used = sessions.length;
  counts.snapshots.unused = snapshots.size - sessions.length;
  for (const [key, event] of carried) {
    const workout = event.workout;
    if (!workout || typeof workout !== 'object' || Array.isArray(workout)) { counts.events.missingWorkout++; continue; }
    // The monthly export has no completion instant: the date of the event is the only one.
    const { ms, problem } = instant(event.date);
    if (problem) { counts.events[problem]++; continue; }
    sessions.push({ data: workout, timestamp: ms, date: madridDate.format(ms), reference: key });
  }
  sessions.sort((a, b) => a.timestamp - b.timestamp || (a.reference < b.reference ? -1 : a.reference > b.reference ? 1 : 0));
  counts.events.sessions = counts.sessions = sessions.length;
  if (!sessions.length) throw new Error(`Ninguna sesión utilizable. Recuentos de eventos: ${JSON.stringify({ ...counts.events, removedMissing: counts.removedMissing })}`);

  const rows = [], names = {}, ids = new Map(), uncovered = new Set(), structure = {}, causes = { noChildList: new Set(), rootIdOnly: new Set(), unidentifiedChild: new Set() };
  for (const [index, session] of sessions.entries()) {
    const general = session.data.resultGeneral && typeof session.data.resultGeneral === 'object' ? session.data.resultGeneral : {}, entries = counts.exerciseEntries;
    const exercises = Array.isArray(session.data.exercises) ? session.data.exercises : [];
    entries.input += exercises.length;
    let included = 0;
    const leaveOut = cause => { uncovered.add(session.date); causes[cause].add(session.date); };
    const addRow = exercise => {
      const source = typeof exercise.name_provisional === 'string' ? exercise.name_provisional : '', key = keyOf('exerciseId', exercise.exerciseId);
      if (!ids.has(key)) {
        const id = `e${String(ids.size + 1).padStart(3, '0')}`;
        ids.set(key, id);
        names[id] = source;
      }
      const name = source.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
      rows.push({ ...(ownerId === undefined ? {} : { ownerId }), date: session.date, sessionId: `s${String(index + 1).padStart(3, '0')}`, exerciseId: ids.get(key), muscles: zones.filter(([, pattern]) => pattern.test(name)).map(([zone]) => zone), effort: null, pain: null, rating: null, difficulty: null, sessionRpe: number(general.rpe), sessionRating: number(general.rate), compliance: number(general.compliance), sets: exerciseSets(exercise), durationSeconds: duration(general.time) });
      included++;
    };
    for (const exercise of exercises) {
      if (!exercise || typeof exercise !== 'object') { entries.invalid++; continue; }
      if (exercise.type === 'simple') {
        if (members(exercise)) counts.simpleWithSupersetMembers++;
        const partial = exercise.status === 'partiallyCompleted';
        if (partial && !exerciseSets(exercise).length) entries.partialWithoutSets++;
        else if (!partial && exercise.status !== 'completed') entries.notCompleted++;
        else if (!identifier(exercise.exerciseId).key) entries.missingExerciseId++;
        else { entries[partial ? 'simplePartial' : 'simple']++; addRow(exercise); }
        continue;
      }
      const type = typeof exercise.type === 'string' && exercise.type ? exercise.type : 'unknown';
      count(counts.notSimple.types, type);
      structure[type] ??= { entries: 0, fields: {} };
      structure[type].entries++;
      for (const path of fieldPaths(exercise)) count(structure[type].fields, path);
      if (isBlockHeader(exercise)) { entries.blockHeaders++; continue; }
      if (notDone(exercise)) { entries.notSimpleNotCompleted++; continue; }
      if (!childrenOf(exercise).length) {
        const rootId = Boolean(identifier(exercise.exerciseId).key);
        entries[rootId ? 'notSimpleRootIdOnly' : 'notSimpleUnidentified']++;
        leaveOut(rootId ? 'rootIdOnly' : 'noChildList');
        continue;
      }
      const { done, unknown, groupIds } = unfold(exercise);
      counts.notSimple.rootIdIgnored += groupIds;
      if (unknown) leaveOut('unidentifiedChild');
      if (done.length) {
        entries[unknown ? 'notSimplePartlyUnfolded' : 'notSimpleUnfolded']++;
        counts.notSimple.unfolded.entries++;
        counts.notSimple.unfolded.rows += done.length;
        count(counts.notSimple.unfolded.byParentType, type, done.length);
        done.forEach(addRow);
      } else entries[unknown ? 'notSimpleUnidentified' : 'notSimpleNestedNotCompleted']++;
    }
    if (!included) counts.sessionsWithoutExercises++;
  }
  counts.exercises = rows.length;
  counts.firstDate = sessions[0].date;
  counts.lastDate = sessions.at(-1).date;
  counts.notSimple.uncoveredDays = uncovered.size;
  for (const cause of Object.keys(causes)) counts.notSimple.uncoveredDaysByCause[cause] = causes[cause].size;
  counts.notSimple.structure = Object.fromEntries(Object.keys(structure).sort().map(type => [type, { entries: structure[type].entries, fields: sorted(structure[type].fields) }]));
  return { rows, uncoveredDays: [...uncovered].sort().map(date => ({ date, reason: 'NOT_SIMPLE' })), names, counts };
}
