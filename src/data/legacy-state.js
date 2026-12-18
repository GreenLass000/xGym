// Pure compatibility parser. Never reads or writes storage.
export const DEFAULT_PROFILE_NAME = 'Patri';
const defaults = { name: DEFAULT_PROFILE_NAME, days: 3, minutes: 45, place: 'gym', goal: 'strength' };
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const finite = (value, min = 0, max = Infinity) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
  const strings = value => Array.isArray(value) && value.every(v => typeof v === 'string');
  function requireSaved(condition) { if (!condition) throw new Error('Datos locales no válidos'); }
  function normalizeExercise(e) {
    requireSaved(record(e) && typeof e.id === 'string' && typeof e.name === 'string');
    requireSaved(typeof e.equipment === 'string' && strings(e.zones));
    requireSaved(finite(e.targetReps, 0, 100) && finite(e.rest));
    requireSaved(Array.isArray(e.sets) && e.sets.every(s => record(s) && (s.reps === null || finite(s.reps, 0, 100)) && (s.kg === null || finite(s.kg, 0, 500)) && typeof s.done === 'boolean'));
    const result = { group: '', description: '', tags: [], muscles: [], video: { id: `video-${e.id}`, url: null }, effort: null, pain: null, blocked: false, ...e };
    requireSaved(typeof result.group === 'string' && typeof result.description === 'string' && strings(result.tags) && strings(result.muscles));
    requireSaved(record(result.video) && typeof result.video.id === 'string' && (result.video.url === null || typeof result.video.url === 'string'));
    requireSaved((result.effort === null || finite(result.effort, 1, 10)) && (result.pain === null || typeof result.pain === 'string') && typeof result.blocked === 'boolean');
    return result;
  }
  export function normalizeDay(d) {
    requireSaved(record(d) && typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date));
    const date = new Date(`${d.date}T12:00:00Z`);
    requireSaved(Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === d.date);
    requireSaved(typeof d.title === 'string' && ['pending', 'completed'].includes(d.status) && Array.isArray(d.exercises));
    const result = { elapsed: 0, startedAt: null, note: '', ...d, exercises: d.exercises.map(normalizeExercise) };
    requireSaved(finite(result.elapsed) && (result.startedAt === null || finite(result.startedAt, 1)) && typeof result.note === 'string');
    requireSaved(result.status !== 'completed' || result.startedAt === null);
    result.timerStarted ??= Boolean(result.startedAt || result.elapsed);
    requireSaved(typeof result.timerStarted === 'boolean');
    return result;
  }
  export function normalizeLegacyState(saved) {
    requireSaved(record(saved) && record(saved.profile) && Array.isArray(saved.week) && saved.week.length === 7 && Array.isArray(saved.history));
    const profile = { ...defaults, ...saved.profile };
    requireSaved(typeof profile.name === 'string' && Number.isInteger(profile.days) && finite(profile.days, 1, 7) && finite(profile.minutes) && profile.minutes > 0);
    requireSaved(['home', 'gym', 'outdoor'].includes(profile.place) && ['strength', 'muscle', 'fitness'].includes(profile.goal));
    const week = saved.week.map(normalizeDay);
    const history = saved.history.map(normalizeDay);
    requireSaved(history.every(d => d.status === 'completed'));
    return { ...saved, profile, week, history, selectedDay: Number.isInteger(saved.selectedDay) && saved.selectedDay >= 0 && saved.selectedDay < week.length ? saved.selectedDay : 0 };
  }
