// Explicit synthetic v1 fixture. Never imported by product code.
import { catalogue } from '../../src/catalogue.js';
export { catalogue } from '../../src/catalogue.js';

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
