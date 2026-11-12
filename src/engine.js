import { catalogue } from './catalogue.js';
export { catalogue } from './catalogue.js';

// Demonstration rules only. No starting load is prescribed.
const goals = {
  strength: {targetReps: 8, rest: 120, setCount: 3},
  muscle: {targetReps: 10, rest: 90, setCount: 3},
  fitness: {targetReps: 12, rest: 60, setCount: 2},
};
const zones = ['rodilla', 'hombro', 'espalda', 'cadera', 'codo'];
const bounded = (value, fallback, min, max) =>
  Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback;
const movementCount = minutes => Math.min(5, Math.max(1, Math.floor(minutes / 10)));
const hasRecords = exercise => exercise.sets.some(set => set.done);
const hasPending = exercise => exercise.sets.some(set => !set.done);

function makeExercise(record, prescription) {
  const {setCount, ...targets} = prescription;
  return {
    ...structuredClone(record), ...targets,
    sets: Array.from({length: setCount}, () => ({reps: targets.targetReps, kg: 0, done: false})),
    effort: null, pain: null, blocked: false,
  };
}

/** Create seven calendar days with evenly spaced illustrative sessions. */
export function createWeek(profile = {}, mondayISO = new Date().toISOString().slice(0, 10)) {
  const date = new Date(`${mondayISO}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new RangeError('La fecha de inicio no es válida.');
  const days = Math.round(bounded(profile.days, 3, 1, 7));
  const minutes = bounded(profile.minutes, 45, 10, 120);
  const prescription = goals[profile.goal] || goals.strength;
  const scheduled = new Set(Array.from({length: days}, (_, i) => Math.floor(i * 7 / days)));
  const movements = catalogue.filter(ex => ex.equipment === (profile.place === 'home' ? 'bodyweight' : 'gym'));
  let session = 0;
  return Array.from({length: 7}, (_, index) => {
    const current = new Date(date);
    current.setUTCDate(date.getUTCDate() + index);
    const training = scheduled.has(index);
    if (training) session++;
    return {
      date: current.toISOString().slice(0, 10),
      title: training ? `Sesión ${session} · Cuerpo completo` : 'Recuperación',
      exercises: training ? movements.slice(0, movementCount(minutes)).map(ex => makeExercise(ex, prescription)) : [],
      status: 'pending', startedAt: null, elapsed: 0, note: '',
    };
  });
}

/** Adapt unstarted movements; keep every recorded set and completed session intact.
 * Pain pauses affected unfinished movements across the rest of the week. A home
 * variant is a catalogue example, never a claim that it is safe with an injury.
 */
export function adaptWeek(week, dayIndex, options = {}) {
  const result = structuredClone(week);
  if (!Number.isInteger(dayIndex) || !result[dayIndex]) return result;
  const day = result[dayIndex];
  if (day.status !== 'completed') {
    if (options.place === 'home' || options.place === 'gym') {
      day.exercises = day.exercises.map(exercise => {
        if (hasRecords(exercise) || exercise.blocked || exercise.pain || exercise.zones.includes(options.pain)) return exercise;
        const equipment = options.place === 'home' ? 'bodyweight' : 'gym';
        if (exercise.equipment === equipment) return exercise;
        const replacement = catalogue.find(ex => ex.id === exercise.alternativeId && ex.equipment === equipment)
          || catalogue.find(ex => ex.equipment === equipment && ex.group === exercise.group);
        if (!replacement) return exercise;
        return makeExercise(replacement, {
          targetReps: exercise.targetReps, rest: exercise.rest, setCount: exercise.sets.length,
        });
      });
    }
    if (options.minutes != null) {
      const limit = movementCount(bounded(options.minutes, 45, 10, 120));
      const recordedCount = day.exercises.filter(hasRecords).length;
      let remainingSlots = Math.max(0, limit - recordedCount);
      day.exercises = day.exercises.filter(exercise => {
        if (hasRecords(exercise)) return true;
        if (remainingSlots <= 0) return false;
        remainingSlots--;
        return true;
      });
    }
  }
  if (zones.includes(options.pain)) {
    for (const future of result.slice(dayIndex)) {
      if (future.status === 'completed') continue;
      for (const exercise of future.exercises) {
        if (exercise.zones.includes(options.pain) && hasPending(exercise)) {
          exercise.blocked = true;
          exercise.pain = options.pain;
          exercise.painIntensity = bounded(options.intensity, 0, 0, 10);
        }
      }
    }
  }
  return result;
}

/** Illustrate a next-session load from completed work and perceived effort. */
export function recommend(exercise) {
  if (exercise.blocked || exercise.pain) {
    return {kg: null, message: 'Movimiento en pausa por molestias. No se propone progresión; consulta a un profesional si persisten.'};
  }
  const sets = exercise.sets || [];
  const last = sets.findLast(set => Number.isFinite(set.kg) && set.kg >= 0);
  if (!last) return {kg: null, message: 'Registra tus series para revisar la próxima sesión.'};
  const kg = last.kg;
  if (kg === 0) return {kg, message: 'Sin carga inicial prescrita. Elige y registra tu carga o trabaja con peso corporal.'};
  if (!sets.every(set => set.done)) return {kg, message: 'Completa el registro antes de valorar un cambio de carga.'};
  if (!Number.isFinite(exercise.effort) || exercise.effort < 1 || exercise.effort > 10) {
    return {kg, message: 'Registra el esfuerzo del 1 al 10 para revisar la carga. Se mantiene como referencia.'};
  }
  if (exercise.effort >= 9) {
    return {kg: Math.round(kg * 95) / 100, message: 'Regla de ejemplo: esfuerzo alto; valora reducir un 5 % la próxima carga.'};
  }
  if (sets.every(set => Number.isFinite(set.reps) && set.reps >= exercise.targetReps) && exercise.effort <= 7) {
    // Round down so the illustrative increase never exceeds 5%.
    return {kg: Math.floor(kg * 105) / 100, message: 'Regla de ejemplo: series completas y esfuerzo moderado; valora hasta un 5 % más.'};
  }
  return {kg, message: 'Regla de ejemplo: mantén la carga como referencia y revisa repeticiones y esfuerzo.'};
}
