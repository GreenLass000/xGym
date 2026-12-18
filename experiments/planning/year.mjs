/**
 * Local experiment over a long pseudonymous history (plan §7.1–§7.4, §8.3).
 *
 *   prepare   Harbiz archives -> rows.json, names.json (local only), counts.json
 *   fit       rows.json -> frozen model.json; never reads the test period
 *   evaluate  rows.json + model.json -> results.json for the reserved test weeks
 *
 * Weeks run Monday–Sunday in Europe/Madrid civil dates. Everything predicted for
 * a week is computed at 00:00 of its Monday: weekFeatures() drops every row dated
 * on or after that Monday, so no day of a week can correct that week.
 *
 * One example per (day of the week × exercise already seen before the cutoff).
 * The label is 1 if the exercise was done that day and 0 otherwise, so rest days
 * are negatives. A day gives no label and stays out of the metrics when what was
 * done is not fully known (NOT_SIMPLE, decided by prepare) or when it lies in a
 * long stretch without sessions (NO_COVERAGE, see coverageOf).
 */
import {readFileSync, writeFileSync, mkdirSync, realpathSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname, basename, join, relative, isAbsolute, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fitNetwork, scoreCandidates, NETWORK_CONFIG} from './network.js';
import {feedbackFeatures} from './feedback.js';
import {evaluateWeek, aggregateMetrics} from './metrics.js';
import {prepareArchive, stableJson} from './archive.js';

const VERSION = 'planning-year-3';
const ROWS_SCHEMA = 'planning-rows-2';
const TIME_ZONE = 'Europe/Madrid';
const DAY = 86400000;
const MAX_GAP_DAYS = 14;
const METHODS = ['network', 'weekday-frequency', 'weekday-frequency-4w', 'last-week', 'global-frequency'];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const sum = values => values.reduce((total, value) => total + value, 0);
const time = date => Date.parse(`${date}T00:00:00Z`);
const addDays = (date, days) => new Date(time(date) + days * DAY).toISOString().slice(0, 10);
const daysBetween = (later, earlier) => Math.round((time(later) - time(earlier)) / DAY);
const weekdayOf = date => new Date(time(date)).getUTCDay();
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(time(value)) && new Date(time(value)).toISOString().slice(0, 10) === value;
const fingerprint = value => createHash('sha256').update(stableJson(value)).digest('hex');
const mondaysOf = period => Array.from({length:(daysBetween(period.end, period.start) + 1) / 7}, (_, week) => addDays(period.start, week * 7));
const weekDates = monday => Array.from({length:7}, (_, day) => addDays(monday, day));

// Issues are optional; when present every row and issue must share a nonempty
// pseudonymous ownerId. recordedAt is an actual UTC ISO timestamp (Z), not an
// inferred date. It must not be in the future or precede the symptom date.
// Revised or uncertain records must not be supplied as if their current state
// were known. A week only sees issues recorded before its Monday in Madrid.
const madridDate = new Intl.DateTimeFormat('en-CA', {timeZone:TIME_ZONE, year:'numeric', month:'2-digit', day:'2-digit'});
function recordedDay(issue) {
  const match = typeof issue?.recordedAt === 'string' && /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/.exec(issue.recordedAt);
  if (!match) throw new Error('Incidencia sin instante UTC en recordedAt');
  if ((issue.updatedAt != null && issue.updatedAt !== issue.recordedAt) || issue.editedAt != null || issue.revision != null || issue.revisions != null) throw new Error('Incidencia revisada: hacen falta sus versiones históricas');
  const timestamp = Date.parse(issue.recordedAt);
  const canonical = `${match[1]}.${(match[2] || '').padEnd(3, '0')}Z`;
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== canonical || timestamp < Date.UTC(2000, 0, 1) || timestamp > Date.now()) throw new Error('Incidencia con recordedAt inválido');
  const date = madridDate.format(timestamp);
  if (!validDate(issue.date) || issue.date > date) throw new Error('Incidencia con fecha inválida');
  return date;
}
function validateIssues(rows, issues) {
  if (!Array.isArray(issues)) throw new Error('Las incidencias deben ser una lista');
  if (!issues.length) return;
  const owner = rows[0].ownerId;
  if (typeof owner !== 'string' || !owner.trim() || issues.some(issue => issue?.ownerId !== owner)) throw new Error('Las incidencias exigen un único ownerId que coincida con el de las filas');
  for (const issue of issues) recordedDay(issue);
}
const issuesBefore = (issues, date) => issues.filter(issue => recordedDay(issue) < date);
const issuesFingerprint = issues => fingerprint(issues.map(stableJson).sort());

/** Rows of one owner in a canonical order, so that results do not depend on the input order. */
function validateRows(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('Filas: se espera una lista no vacía');
  const invalid = input.filter(row => !(row && validDate(row.date) && typeof row.exerciseId === 'string' && row.exerciseId && typeof row.sessionId === 'string' && row.sessionId && Array.isArray(row.muscles) && row.muscles.every(muscle => typeof muscle === 'string'))).length;
  if (invalid) throw new Error(`Filas inválidas: ${invalid} de ${input.length}`);
  if (new Set(input.map(row => row.ownerId)).size > 1) throw new Error('Las filas mezclan varios usuarios');
  return input.map(row => ({row, text:stableJson(row)}))
    .sort((a, b) => compare(a.row.date, b.row.date) || compare(a.row.exerciseId, b.row.exerciseId) || compare(a.row.sessionId, b.row.sessionId) || compare(a.text, b.text))
    .map(item => item.row);
}
/**
 * The history fit and evaluate work on: {rows, excluded: date -> reason, sessions}.
 * `excluded` holds the days whose sessions prepare could not fully identify
 * (uncoveredDays of the versioned rows file); `sessions` are the dates with any
 * session. A bare list of rows is accepted from code and has no excluded days.
 */
function readHistory(input) {
  const versioned = !Array.isArray(input);
  if (versioned && input?.schema !== ROWS_SCHEMA) throw new Error(`Filas: se espera el esquema ${ROWS_SCHEMA}; repita prepare`);
  const rows = validateRows(versioned ? input.rows : input), days = versioned ? input.uncoveredDays ?? [] : [];
  if (!Array.isArray(days) || days.some(day => !validDate(day?.date) || typeof day.reason !== 'string' || !day.reason)) throw new Error('Filas: uncoveredDays debe listar fechas válidas con su motivo');
  const excluded = new Map([...days].sort((a, b) => compare(a.date, b.date) || compare(a.reason, b.reason)).map(day => [day.date, day.reason]));
  return {rows, excluded, sessions:[...new Set([...rows.map(row => row.date), ...excluded.keys()])].sort()};
}
const historyBefore = (history, date) => ({rows:history.rows.filter(row => row.date < date), excluded:new Map([...history.excluded].filter(([day]) => day < date)), sessions:history.sessions.filter(day => day < date)});
const historyFingerprint = history => fingerprint({rows:history.rows, uncoveredDays:[...history.excluded]});

/**
 * Complete weeks between the first Monday on or after firstDate and the last
 * Sunday on or before lastDate. 16 or more: the last 4 are the test, the 4
 * before them validation and the rest training. 4 to 15: 1, 1 and the rest,
 * marked exploratory.
 */
export function splitPeriods(firstDate, lastDate) {
  const start = addDays(firstDate, (8 - weekdayOf(firstDate)) % 7), end = addDays(lastDate, -weekdayOf(lastDate));
  const weeks = Math.max(0, (daysBetween(end, start) + 1) / 7);
  if (weeks < 4) throw new Error(`Datos insuficientes: ${weeks} semanas completas de lunes a domingo entre ${firstDate} y ${lastDate} (mínimo 4)`);
  const reserved = weeks >= 16 ? 4 : 1;
  const testStart = addDays(end, 1 - 7 * reserved), validationStart = addDays(testStart, -7 * reserved);
  return {
    exploratory: weeks < 16, weeks,
    train: {start, end:addDays(validationStart, -1), weeks:weeks - 2 * reserved},
    validation: {start:validationStart, end:addDays(testStart, -1), weeks:reserved},
    test: {start:testStart, end, weeks:reserved},
  };
}

/** Stretches of more than MAX_GAP_DAYS consecutive days without any session, observed up to `end`. */
function uncoveredRanges(sessionDates, end) {
  const ranges = [];
  const between = (previous, next) => {
    const days = daysBetween(next, previous) - 1;
    if (days > MAX_GAP_DAYS) ranges.push({start:addDays(previous, 1), end:addDays(next, -1), days});
  };
  for (let i = 1; i < sessionDates.length; i++) between(sessionDates[i - 1], sessionDates[i]);
  if (sessionDates.length) between(sessionDates.at(-1), addDays(end, 1));
  return ranges;
}
/**
 * Why a day cannot be evaluated, or null. NOT_SIMPLE days come with the rows.
 * NO_COVERAGE is a heuristic, applied with the sessions up to `end` and nothing
 * later: a stretch of more than MAX_GAP_DAYS days without any session, either
 * between two sessions or between the last session and `end`. A shorter stretch
 * still open at `end` counts as covered, whatever happens afterwards. fit uses
 * the end of validation as `end` and evaluate the end of the test.
 */
function coverageOf(history, end) {
  const uncovered = uncoveredRanges(history.sessions.filter(date => date <= end), end);
  return {uncovered, reasonOf:date => history.excluded.get(date) ?? (uncovered.some(range => date >= range.start && date <= range.end) ? 'NO_COVERAGE' : null)};
}
/** date -> set of exercises done that day. Several sets or sessions are one choice. */
function actualByDate(rows) {
  const actual = new Map();
  for (const row of rows) {
    if (!actual.has(row.date)) actual.set(row.date, new Set());
    actual.get(row.date).add(row.exerciseId);
  }
  return actual;
}

/**
 * Everything known at 00:00 of `monday` about its seven days: one feature row
 * per (day, exercise seen before). Rows dated on or after the Monday and issues
 * recorded on or after it are ignored here, whatever the caller passes.
 * Counts are given as shares or recent windows so that they keep their range
 * as the history grows.
 */
export function weekFeatures(rows, monday, issues = []) {
  if (!validDate(monday) || weekdayOf(monday) !== 1) throw new Error('El corte debe ser un lunes');
  const history = rows.filter(row => row.date < monday), known = issuesBefore(issues, monday);
  const dates = weekDates(monday), weekdays = dates.map(weekdayOf);
  const exercises = new Map(), sessionDays = new Set(), weekdaySessions = Array(7).fill(0);
  let first = monday;
  for (const row of history) {
    let item = exercises.get(row.exerciseId);
    if (!item) exercises.set(row.exerciseId, item = {dates:new Set(), rows:[], byWeekday:Array(7).fill(0), last:row.date});
    if (!item.dates.has(row.date)) { item.dates.add(row.date); item.byWeekday[weekdayOf(row.date)]++; }
    if (row.date > item.last) item.last = row.date;
    item.rows.push(row);
    if (!sessionDays.has(row.date)) { sessionDays.add(row.date); weekdaySessions[weekdayOf(row.date)]++; }
    if (row.date < first) first = row.date;
  }
  const candidates = [...exercises.keys()].sort(compare);
  const recentStart = addDays(monday, -28), weekStart = addDays(monday, -7), weeksSeen = Math.max(1, daysBetween(monday, first) / 7);
  const recentRows = history.filter(row => row.date >= recentStart);
  const activeDays28 = [...sessionDays].filter(date => date >= recentStart).length;
  // The same weekday one to eight weeks earlier, and how many of those weekdays the history spans.
  const earlier = dates.map(date => Array.from({length:8}, (_, k) => addDays(date, -7 * (k + 1))));
  const spans = dates.map(date => Math.floor(daysBetween(date, first) / 7));
  const features = dates.map(() => []);
  for (const id of candidates) {
    const item = exercises.get(id), muscles = item.rows.at(-1).muscles;
    // feedback.js only reads the candidate's own rows and the last 28 days.
    const relevant = [...item.rows.filter(row => row.date < recentStart), ...recentRows];
    const shared = {
      exerciseId: id,
      frequency7: [...item.dates].filter(date => date >= weekStart).length,
      frequency28: [...item.dates].filter(date => date >= recentStart).length,
      sessionsPerWeek: item.dates.size / weeksSeen,
      activeDays28,
      ...feedbackFeatures(relevant, {id, primaryMuscles:muscles, secondaryMuscles:[], zones:muscles}, monday, known),
    };
    dates.forEach((date, day) => {
      const weekday = weekdays[day], onWeekday = item.byWeekday[weekday], sessions = weekdaySessions[weekday];
      features[day].push({
        ...shared,
        weekday: String(weekday),
        weekdayShare: spans[day] ? onWeekday / spans[day] : null,
        weekdayRecent4: earlier[day].slice(0, 4).filter(previous => item.dates.has(previous)).length,
        weekdayRecent8: earlier[day].filter(previous => item.dates.has(previous)).length,
        sameDayLastWeek: Number(item.dates.has(earlier[day][0])),
        daysSinceExercise: daysBetween(date, item.last),
        weekdayActiveShare: spans[day] ? sessions / spans[day] : null,
        weekdayActiveRecent8: earlier[day].filter(previous => sessionDays.has(previous)).length,
        exerciseShareOfWeekday: sessions ? onWeekday / sessions : null,
      });
    });
  }
  // The last Monday-to-Sunday week before the cutoff with any session: which candidates were done on each of its weekdays.
  const weeksBack = Math.ceil(daysBetween(monday, [...sessionDays].reduce((last, date) => date > last ? date : last, first)) / 7);
  const lastActiveWeek = candidates.map(id => dates.map(date => Number(exercises.get(id).dates.has(addDays(date, -7 * weeksBack)))));
  const stats = {weekdayFrequency:candidates.map(id => exercises.get(id).byWeekday), totalFrequency:candidates.map(id => exercises.get(id).dates.size), weekdaySessions, lastActiveWeek};
  return {monday, dates, candidates, features, stats};
}
/** Matrix of a week in day-major order: row = day × candidates + candidate. */
function matrix(week, names) {
  return week.features.flatMap(day => day.map(features => names.map(name => {
    if (!(name in features)) throw new Error('El esquema de características no coincide con el del modelo');
    return features[name];
  })));
}

/** What happened in a week, for the metrics only: evaluable days and unique (date, exercise) pairs. */
function truth(week, actual, reasonOf) {
  const known = new Set(week.candidates);
  const days = week.dates.map(date => ({date, reason:reasonOf(date), done:[...(actual.get(date) ?? [])].sort(compare)}));
  return {
    actuals: days.flatMap(({date, reason, done}) => reason ? [] : done.map(exerciseId => ({date, exerciseId}))),
    coverage: days.map(({date, reason, done}) => ({date, evaluable:!reason, ...(reason ? {reason} : {}), unavailableExerciseIds:done.filter(id => !known.has(id))})),
  };
}
/** Labels in matrix order: 1 done, 0 not done on an evaluable day, null otherwise. */
function labels(week, actual, reasonOf) {
  return week.dates.flatMap(date => week.candidates.map(id => reasonOf(date) ? null : Number(actual.get(date)?.has(id) ?? false)));
}

function median(values) {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
/**
 * Proposal policy shared by every method: D = median active days per fully
 * evaluable week, K = median distinct exercises per evaluable active day.
 */
function proposalPolicy(actual, period, reasonOf) {
  const perWeek = [], perDay = [];
  for (const monday of mondaysOf(period)) {
    const dates = weekDates(monday);
    for (const date of dates) if (actual.has(date) && !reasonOf(date)) perDay.push(actual.get(date).size);
    if (!dates.some(reasonOf)) perWeek.push(dates.filter(date => actual.has(date)).length);
  }
  return {daysPerWeek:Math.min(7, Math.max(1, Math.round(median(perWeek)))), exercisesPerDay:Math.max(1, Math.round(median(perDay)))};
}
// How each method ranks the candidates of a day and what a day is worth to it:
//   network               ranks by network score; a day is worth the sum of its K best scores.
//   weekday-frequency     ranks by past sessions of the exercise on that weekday, over the whole
//                         history (then overall frequency, then ID); a day is worth the sum of
//                         those weekday counts for its K best.
//   weekday-frequency-4w  the same with the weekday counts of the last four weeks only.
//   last-week             repeats the last week before the cutoff that had any session (the one
//                         just before it, unless that week was empty): ranks by done on this
//                         weekday in that week, then weekday count of the last four weeks, then
//                         most recently done, then ID; a day is worth how many of its K best
//                         were done on it in that week (ties: the sum of their weekday counts
//                         of the last four weeks).
//   global-frequency      ranks by overall frequency (then ID), the same on every day; a day
//                         is worth the number of past sessions on that weekday.
// propose() keeps the K best candidates of each day and then the D days worth the most
// (ties: the tie-break of the method, if it has one, then the earlier day). Candidates are sorted by ID, so index order is ID order.
function rankers(week, scores, offset = 0) {
  const {weekdayFrequency, totalFrequency, weekdaySessions, lastActiveWeek} = week.stats, count = week.candidates.length;
  const weekdays = week.dates.map(weekdayOf);
  const order = better => day => Array.from({length:count}, (_, index) => index).sort((a, b) => better(day, a, b) || a - b);
  const worthOf = value => (day, top) => sum(top.map(index => value(day, index)));
  const score = (day, index) => scores[offset + day * count + index];
  const feature = name => (day, index) => week.features[day][index][name];
  const onWeekday = (day, index) => weekdayFrequency[index][weekdays[day]], recent4 = feature('weekdayRecent4'), lastWeek = (day, index) => lastActiveWeek[index][day], idle = feature('daysSinceExercise');
  const by = value => (day, a, b) => value(day, b) - value(day, a);
  const total = (day, a, b) => totalFrequency[b] - totalFrequency[a];
  return {
    network: {order:order(by(score)), worth:worthOf(score)},
    'weekday-frequency': {order:order((day, a, b) => by(onWeekday)(day, a, b) || total(day, a, b)), worth:worthOf(onWeekday)},
    'weekday-frequency-4w': {order:order((day, a, b) => by(recent4)(day, a, b) || total(day, a, b)), worth:worthOf(recent4)},
    'last-week': {order:order((day, a, b) => by(lastWeek)(day, a, b) || by(recent4)(day, a, b) || idle(day, a) - idle(day, b)), worth:worthOf(lastWeek), tie:worthOf(recent4)},
    'global-frequency': {order:order(total), worth:day => weekdaySessions[weekdays[day]]},
  };
}
/** Pairs proposed for a week. With knownDays the days are given instead of chosen. */
function propose(week, policy, method, knownDays) {
  const days = week.dates.map((date, day) => {
    const top = method.order(day).slice(0, policy.exercisesPerDay);
    return {day, date, top, worth:method.worth(day, top), tie:method.tie?.(day, top) ?? 0};
  });
  const chosen = knownDays ? days.filter(item => knownDays.has(item.date))
    : [...days].sort((a, b) => b.worth - a.worth || b.tie - a.tie || a.day - b.day).slice(0, policy.daysPerWeek).sort((a, b) => a.day - b.day);
  return chosen.flatMap(item => item.top.map(index => ({date:item.date, exerciseId:week.candidates[index]})));
}
/** What each reference would propose for the week of `monday` under {daysPerWeek, exercisesPerDay}. */
export function referenceProposals(rows, monday, policy, issues = []) {
  const week = weekFeatures(rows, monday, issues), methods = rankers(week, []);
  return Object.fromEntries(METHODS.slice(1).map(name => [name, propose(week, policy, methods[name])]));
}

/** Weekly examples of a period: features first, labels attached afterwards. */
function examplesOf(period, rows, issues, actual, reasonOf) {
  const weeks = mondaysOf(period).map(monday => weekFeatures(rows, monday, issues));
  return {weeks, features:weeks.flatMap(week => week.features.flat()), y:weeks.flatMap(week => labels(week, actual, reasonOf))};
}
function exampleCounts(...sets) {
  const y = sets.flatMap(set => set.y);
  return {weeks:sum(sets.map(set => set.weeks.length)), rows:y.filter(label => label !== null).length, positive:y.filter(label => label === 1).length, negative:y.filter(label => label === 0).length, unlabelled:y.filter(label => label === null).length};
}
/** Pooled F1 of some weeks for network scores given in matrix order, with the policy evaluate uses. */
function networkScorer(weeks, policy, actual, reasonOf) {
  let offset = 0;
  const prepared = weeks.map(week => {
    const item = {week, offset, ...truth(week, actual, reasonOf)};
    offset += 7 * week.candidates.length;
    return item;
  });
  return scores => aggregateMetrics(prepared.map(item => evaluateWeek(propose(item.week, policy, rankers(item.week, scores, item.offset).network), item.actuals, item.coverage))).f1.value ?? 0;
}
function summariseCurve(curve, bestEpoch) {
  const step = Math.ceil(curve.length / 40);
  return curve.filter(entry => entry.epoch === 1 || entry.epoch % step === 0 || entry.epoch === bestEpoch || entry.epoch === curve.length);
}

/**
 * fitModel(rows, {issues, seed, maxEpochs, end}) returns the frozen model. The
 * test period only contributes its bounds: the history and issues handed to
 * fitKnown are the ones dated or recorded before its first Monday. `end` is the
 * last day the export covers, when the last session is earlier.
 */
export function fitModel(input, {issues = [], seed = NETWORK_CONFIG.seed, maxEpochs, end} = {}) {
  const history = readHistory(input);
  validateIssues(history.rows, issues);
  if (!Number.isSafeInteger(seed)) throw new Error('Semilla inválida');
  if (maxEpochs !== undefined && !(Number.isInteger(maxEpochs) && maxEpochs >= 1 && maxEpochs <= NETWORK_CONFIG.maxEpochs)) throw new Error(`--max-epochs debe ser un entero entre 1 y ${NETWORK_CONFIG.maxEpochs}`);
  if (end !== undefined && (!validDate(end) || end < history.sessions.at(-1))) throw new Error('--end debe ser una fecha AAAA-MM-DD no anterior a la última sesión');
  const periods = splitPeriods(history.sessions[0], end ?? history.sessions.at(-1));
  return fitKnown(historyBefore(history, periods.test.start), issuesBefore(issues, periods.test.start), periods, seed, maxEpochs, end ?? null);
}
function fitKnown(history, issues, periods, seed, maxEpochs, end) {
  const {rows} = history, actual = actualByDate(rows), {uncovered, reasonOf} = coverageOf(history, periods.validation.end);
  const train = examplesOf(periods.train, rows, issues, actual, reasonOf), validation = examplesOf(periods.validation, rows, issues, actual, reasonOf);
  const counts = {train:exampleCounts(train), validation:exampleCounts(validation), refit:exampleCounts(train, validation)};
  if (counts.train.positive < 10 || counts.train.negative < 10) throw new Error(`Datos insuficientes: entrenamiento con positivos ${counts.train.positive} y negativos ${counts.train.negative} (mínimo 10 de cada clase)`);
  if (counts.validation.positive < 1) throw new Error(`Datos insuficientes: validación con positivos ${counts.validation.positive} y negativos ${counts.validation.negative} (mínimo 1 positivo evaluable)`);
  // Columns that never change in the labelled training rows carry nothing; later periods cannot bring them back.
  const labelled = set => set.features.filter((_, index) => set.y[index] !== null);
  const trainRows = labelled(train), names = Object.keys(trainRows[0]).sort();
  const features = names.filter(name => trainRows.some(row => row[name] !== trainRows[0][name]));
  if (!features.length) throw new Error('Datos insuficientes: ninguna característica varía en entrenamiento');
  const X = rowsOf => rowsOf.map(row => features.map(name => row[name]));
  const y = set => set.y.filter(label => label !== null);

  // 1. Choose the epoch: train on the training weeks, score validation with a policy that only knows training.
  const selectionPolicy = proposalPolicy(actual, periods.train, reasonOf);
  const selected = fitNetwork(X(trainRows), y(train), {seed, ...(maxEpochs === undefined ? {} : {epochs:maxEpochs}), validation:{X:X(validation.features), y:validation.y, score:networkScorer(validation.weeks, selectionPolicy, actual, reasonOf)}});
  // 2. Retrain on training + validation for that many epochs and freeze.
  const frozen = fitNetwork([...X(trainRows), ...X(labelled(validation))], [...y(train), ...y(validation)], {seed, epochs:selected.bestEpoch});
  const {lossCurve:_, ...network} = frozen, best = selected.lossCurve[selected.bestEpoch - 1];
  // The network cannot select an epoch below its floor; when the best one is the floor itself, the floor chose it.
  const floor = Number.isInteger(selected.config.minEpochs) ? Math.min(selected.config.minEpochs, selected.config.epochs) : null;
  const epochFloor = selected.bestEpoch === floor;
  return {
    version: VERSION, rowsSchema: ROWS_SCHEMA, timeZone: TIME_ZONE, engine: process.version, exploratory: periods.exploratory, end, periods, seed,
    bestEpoch: selected.bestEpoch,
    selection: {config:selected.config, policy:selectionPolicy, epochsRun:selected.lossCurve.length, epochFloor, validationF1:best.validationF1, validationLoss:best.validationLoss, curve:summariseCurve(selected.lossCurve, selected.bestEpoch)},
    policy: {...proposalPolicy(actual, {start:periods.train.start, end:periods.validation.end}, reasonOf), daySelection:'K best candidates per day, then the D days worth the most to each method'},
    features, droppedFeatures: names.filter(name => !features.includes(name)),
    examples: counts,
    coverage: {maxGapDays:MAX_GAP_DAYS, uncovered, notSimpleDays:history.excluded.size},
    fingerprint: historyFingerprint(history), issuesFingerprint: issuesFingerprint(issues),
    notes: epochFloor ? [`bestEpoch coincide con el suelo de ${floor} épocas de la red: la época la decide ese suelo, no la validación.`] : [],
    network,
  };
}

const summary = metrics => ({hits:metrics.counts.matches, proposed:metrics.counts.recommendations, actual:metrics.counts.actuals, unseenActual:metrics.counts.unavailableActuals, hitRate:metrics.hitRate.value, coverage:metrics.coverage.value, f1:metrics.f1.value, weeklyMatches:metrics.weeklyMatches});
/** Differences in percentage points of pooled metrics and weeks won, tied and lost on weekly F1. */
function compareMethods(own, reference, name) {
  const a = aggregateMetrics(own), b = aggregateMetrics(reference);
  const delta = key => a[key].value === null || b[key].value === null ? null : (a[key].value - b[key].value) * 100;
  const result = {method:'network', reference:name, hitRateDeltaPP:delta('hitRate'), coverageDeltaPP:delta('coverage'), f1DeltaPP:delta('f1'), won:0, tied:0, lost:0};
  own.forEach((week, index) => {
    const mine = week.f1.value, theirs = reference[index].f1.value;
    if (mine === null || theirs === null) return;
    if (mine > theirs) result.won++; else if (mine < theirs) result.lost++; else result.tied++;
  });
  return result;
}
/**
 * §7.4 on weekly metrics {network:[...], reference:[...], ...}. The best
 * reference is the one with the highest pooled F1. The network must beat it,
 * and so every reference, and when any single week is left out it must still
 * beat the best reference of the remaining weeks, whichever that is. With a
 * single week nothing remains, so the verdict is never an improvement.
 */
export function verdict(weekly) {
  const f1 = (name, skipped) => aggregateMetrics(weekly[name].filter((_, index) => index !== skipped)).f1.value;
  const best = skipped => Object.keys(weekly).filter(name => name !== 'network').reduce((best, name) => (f1(name, skipped) ?? -1) > (f1(best, skipped) ?? -1) ? name : best);
  const bestReference = best(-1);
  const beats = skipped => {
    const own = f1('network', skipped);
    return own !== null && own > (f1(best(skipped), skipped) ?? 0);
  };
  const own = f1('network'), reference = f1(bestReference), f1DeltaPP = own === null || reference === null ? null : (own - reference) * 100;
  const against = `la mejor referencia (${bestReference}${f1DeltaPP === null ? '' : `, ${f1DeltaPP > 0 ? '+' : ''}${f1DeltaPP.toFixed(1)} puntos de F1`})`;
  const result = (code, text) => ({code, bestReference, f1DeltaPP, text});
  if (!beats(-1)) return result('no-improvement', `Sin mejora demostrada: la red no supera en F1 a ${against} en la prueba reservada. Conservar las reglas.`);
  if (weekly.network.some((_, index) => !beats(index))) return result('unstable', `Inestable: la ventaja sobre ${against} no se mantiene al quitar alguna semana y comparar con la mejor referencia de las restantes.`);
  return result('improvement', `Mejora de F1 sobre ${against}, y por tanto sobre todas, que se mantiene al quitar cualquier semana. Solo justifica estudiar el modelo, nunca activarlo automáticamente.`);
}
function report(weeks, key) {
  const weekly = Object.fromEntries(METHODS.map(name => [name, weeks.map(week => week[key][name])]));
  return {
    methods: Object.fromEntries(METHODS.map(name => [name, {...summary(aggregateMetrics(weekly[name])), weeks:weekly[name].map((metrics, index) => ({start:weeks[index].monday, ...summary(metrics)}))}])),
    comparisons: METHODS.slice(1).map(name => compareMethods(weekly.network, weekly[name], name)),
    verdict: verdict(weekly),
  };
}

/**
 * evaluateModel(rows, model, {issues}) scores the reserved weeks with frozen
 * weights, normalizer, features and policy. Each week is predicted from the rows
 * before its Monday, which may include earlier test weeks. Nothing dated after
 * the last day of the test takes part, not even in deciding the coverage.
 */
export function evaluateModel(input, model, {issues = []} = {}) {
  const history = readHistory(input), {rows} = history;
  validateIssues(rows, issues);
  if (model?.version !== VERSION) throw new Error(`Modelo de la versión ${typeof model?.version === 'string' ? model.version : 'desconocida'}: este flujo exige ${VERSION}; repita fit`);
  if (model.network?.status !== 'ok' || !Array.isArray(model.features) || !Number.isInteger(model.policy?.daysPerWeek) || !Number.isInteger(model.policy?.exercisesPerDay)) throw new Error('Modelo incompleto: repita fit');
  if (model.end != null && history.sessions.at(-1) > model.end) throw new Error('Hay sesiones posteriores a la fecha --end guardada en el modelo: repita fit');
  const periods = splitPeriods(history.sessions[0], model.end ?? history.sessions.at(-1));
  if (stableJson(periods) !== stableJson(model.periods)) throw new Error('Los periodos de estas filas no coinciden con los del modelo: hay que repetir fit');
  if (historyFingerprint(historyBefore(history, periods.test.start)) !== model.fingerprint) throw new Error('Las filas anteriores a la prueba no coinciden con la huella del modelo');
  if (issuesFingerprint(issuesBefore(issues, periods.test.start)) !== model.issuesFingerprint) throw new Error('Las incidencias anteriores a la prueba no coinciden con la huella del modelo');
  const actual = actualByDate(rows), {uncovered, reasonOf} = coverageOf(history, periods.test.end);

  const weeks = mondaysOf(periods.test).map(monday => {
    // Frozen predictions: weekFeatures ignores every row dated on or after this Monday.
    const week = weekFeatures(rows, monday, issues);
    const inputs = matrix(week, model.features), scores = inputs.length ? scoreCandidates(model.network, inputs) : [], methods = rankers(week, scores);
    const proposed = Object.fromEntries(METHODS.map(name => [name, propose(week, model.policy, methods[name])]));
    // Only now are the sessions of the week itself read.
    const {actuals, coverage} = truth(week, actual, reasonOf), everyDay = truth(week, actual, () => null), activeDays = new Set(actuals.map(pair => pair.date));
    const ids = (pairs, date) => pairs.filter(pair => pair.date === date).map(pair => pair.exerciseId);
    const scored = (pairs, days) => Object.fromEntries(METHODS.map(name => [name, evaluateWeek(pairs(name), days.actuals, days.coverage)]));
    return {
      monday,
      metrics: scored(name => proposed[name], {actuals, coverage}),
      allDays: scored(name => proposed[name], everyDay),
      knownDays: scored(name => propose(week, model.policy, methods[name], activeDays), {actuals, coverage}),
      detail: {start:monday, cutoff:monday, candidates:week.candidates.length, inputFingerprint:fingerprint(inputs), days:coverage.map((day, index) => {
        const done = ids(actuals, day.date);
        return {date:day.date, covered:day.evaluable, ...(day.reason ? {reason:day.reason} : {}), actual:done, unseenActual:day.evaluable ? day.unavailableExerciseIds : [], methods:Object.fromEntries(METHODS.map(name => {
          const own = ids(proposed[name], day.date);
          // The network scores are rankings kept as evidence of the frozen prediction, not probabilities.
          return [name, {proposed:own, hits:own.filter(id => done.includes(id)), ...(name === 'network' ? {scores:own.map(id => scores[index * week.candidates.length + week.candidates.indexOf(id)])} : {})}];
        }))};
      })},
    };
  });
  const days = weeks.flatMap(week => week.detail.days), excluded = reason => days.filter(day => day.reason === reason).length;
  if (!days.some(day => day.actual.length)) throw new Error(`Datos insuficientes: sin actividad verificable en la prueba (días evaluables ${days.filter(day => day.covered).length} de ${days.length})`);
  const clip = range => ({start:range.start < periods.test.start ? periods.test.start : range.start, end:range.end > periods.test.end ? periods.test.end : range.end});
  const everyDay = report(weeks, 'allDays'), known = report(weeks, 'knownDays');
  return {
    version: VERSION, timeZone: TIME_ZONE, exploratory: periods.exploratory, periods, seed: model.seed, bestEpoch: model.bestEpoch, policy: model.policy, fingerprint: model.fingerprint,
    dataCoverage: {
      evaluableDays: days.filter(day => day.covered).length, reservedDays: days.length, excludedDays: {NO_COVERAGE:excluded('NO_COVERAGE'), NOT_SIMPLE:excluded('NOT_SIMPLE')},
      uncovered: uncovered.filter(range => range.end >= periods.test.start && range.start <= periods.test.end).map(clip).map(range => ({...range, days:daysBetween(range.end, range.start) + 1})),
    },
    ...report(weeks, 'metrics'),
    weeks: weeks.map(week => week.detail),
    allDaysEvaluable: {warning:'Dato secundario: las mismas propuestas medidas con TODOS los días de la prueba como evaluables, sin la heurística de cobertura y con los días NOT_SIMPLE, cuyos ejercicios realizados están incompletos.', methods:everyDay.methods, comparisons:everyDay.comparisons},
    conditionalOnKnownDays: {warning:'Dato secundario: supone conocidos los días en que hubo sesión, que es información de la etiqueta. Equivale a la métrica antigua y no mide la pregunta del experimento.', methods:known.methods, comparisons:known.comparisons},
    notes: [
      'La coincidencia mide la capacidad de anticipar elecciones registradas, no la calidad de una recomendación.',
      `La cobertura es una heurística a posteriori: un tramo de más de ${MAX_GAP_DAYS} días seguidos sin sesión, observado sin mirar más allá del último día de la prueba, se da por no registrado. allDaysEvaluable repite las métricas sin ella.`,
      'De los métodos de §7.4, aquí no se evalúan el 1 (orden del catálogo) ni el 3 (motor de reglas) porque no hay catálogo ni perfil reconstruidos; se evalúan en run.mjs.',
      ...(model.notes ?? []),
      ...(periods.exploratory ? ['Simulación exploratoria: menos de 16 semanas completas.'] : []),
    ],
  };
}

// Command line. Outputs are private: never inside the repository, never overwritten.
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const USAGE = `Uso:
  year.mjs prepare  --archive <archivo.json> [--archive <otro.json> ...] --out <dir-privado> [--on-conflict latest] [--owner <alias>]
  year.mjs fit      --rows <rows.json> --model <model.json> [--end <AAAA-MM-DD>] [--issues <issues.json>] [--seed 42] [--max-epochs N]
  year.mjs evaluate --rows <rows.json> --model <model.json> --out <results.json> [--issues <issues.json>]`;
/** Flags of a command; `true` marks the ones that may be repeated. */
function options(args, allowed) {
  const result = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i], value = args[i + 1];
    if (!Object.hasOwn(allowed, key) || value === undefined || (!allowed[key] && Object.hasOwn(result, key))) throw new Error(USAGE);
    if (allowed[key]) (result[key] ??= []).push(value); else result[key] = value;
  }
  return result;
}
/** Real path of an output, resolved through its existing ancestors; anything inside the repository is refused. */
function privateOutput(path) {
  let existing = resolve(path);
  const missing = [];
  while (!existsSync(existing) && dirname(existing) !== existing) { missing.unshift(basename(existing)); existing = dirname(existing); }
  const real = join(realpathSync(existing), ...missing), inside = relative(realpathSync(repository), real);
  if (!inside || (!isAbsolute(inside) && inside !== '..' && !inside.startsWith(`..${sep}`))) throw new Error('La salida debe estar fuera del repositorio');
  return real;
}
/** Checked before any long computation; writePrivate's 'wx' flag is the final guard. */
function newOutput(path) {
  const real = privateOutput(path);
  if (existsSync(real)) throw new Error('La salida ya existe y no se sobrescribe');
  return real;
}
const writePrivate = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, {flag:'wx', mode:0o600});
/** A parse error would quote the private content, so only the role of the file is reported. */
function readJson(path, role) {
  const text = readFileSync(path, 'utf8');
  try { return JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text); } catch { throw new Error(`${role}: el archivo no contiene JSON válido`); }
}
/** A rows file always states its schema; a bare list comes from an earlier prepare without NOT_SIMPLE days. */
function readRows(path) {
  const rows = readJson(path, 'Filas');
  if (Array.isArray(rows)) throw new Error(`Filas: se espera el esquema ${ROWS_SCHEMA}; repita prepare`);
  return rows;
}
const integer = (value, name) => {
  if (!/^-?\d+$/.test(value)) throw new Error(`${name} debe ser un entero`);
  return Number(value);
};
const percent = value => value === null ? 'sin calcular' : `${(value * 100).toFixed(1)} %`;
function table(methods) {
  const lines = [['método', 'propuestas', 'realizados', 'coinciden', 'acierto', 'cobertura', 'F1', 'semanal'], ...METHODS.map(name => {
    const item = methods[name];
    return [name, item.proposed, item.actual, item.hits, percent(item.hitRate), percent(item.coverage), percent(item.f1), item.weeklyMatches];
  })];
  return lines.map(line => line.map((cell, index) => String(cell).padEnd(index ? 13 : 22)).join('')).join('\n');
}
const span = period => `${period.start}..${period.end} (${period.weeks} sem.)`;

function main([command, ...args]) {
  const started = performance.now(), seconds = () => `${((performance.now() - started) / 1000).toFixed(1)} s`;
  if (command === 'prepare') {
    const flags = options(args, {'--archive':true, '--out':false, '--on-conflict':false, '--owner':false});
    if (!flags['--archive'] || !flags['--out']) throw new Error(USAGE);
    const directory = privateOutput(flags['--out']);
    const files = ['rows.json', 'names.json', 'counts.json'].map(name => newOutput(join(directory, name)));
    const result = prepareArchive(flags['--archive'].map(path => readJson(path, 'Archivo Harbiz')), {onConflict:flags['--on-conflict'] ?? 'error', ownerId:flags['--owner'], archiveNames:flags['--archive'].map(path => basename(path))});
    mkdirSync(directory, {recursive:true, mode:0o700});
    [{schema:ROWS_SCHEMA, timeZone:TIME_ZONE, rows:result.rows, uncoveredDays:result.uncoveredDays}, result.names, result.counts].forEach((value, index) => writePrivate(files[index], value));
    console.log(JSON.stringify(result.counts, null, 2));
    console.log('names.json contiene nombres reales y no debe salir de esta máquina.');
  } else if (command === 'fit') {
    const flags = options(args, {'--rows':false, '--model':false, '--end':false, '--issues':false, '--seed':false, '--max-epochs':false});
    if (!flags['--rows'] || !flags['--model']) throw new Error(USAGE);
    const output = newOutput(flags['--model']);
    const model = fitModel(readRows(flags['--rows']), {
      issues: flags['--issues'] ? readJson(flags['--issues'], 'Incidencias') : [],
      ...(flags['--end'] === undefined ? {} : {end:flags['--end']}),
      ...(flags['--seed'] === undefined ? {} : {seed:integer(flags['--seed'], '--seed')}),
      ...(flags['--max-epochs'] === undefined ? {} : {maxEpochs:integer(flags['--max-epochs'], '--max-epochs')}),
    });
    writePrivate(output, model);
    const {periods, examples, selection, policy} = model;
    console.log([
      `${periods.weeks} semanas completas${model.exploratory ? ' (EXPLORATORIO)' : ''}: entrenamiento ${span(periods.train)}, validación ${span(periods.validation)}, prueba ${span(periods.test)}`,
      ...['train', 'validation', 'refit'].map(name => `ejemplos ${name}: ${examples[name].rows} (positivos ${examples[name].positive}, negativos ${examples[name].negative}, sin etiqueta ${examples[name].unlabelled})`),
      `antes de la prueba: ${model.coverage.uncovered.length} tramos sin cobertura (${sum(model.coverage.uncovered.map(range => range.days))} días) y ${model.coverage.notSimpleDays} días NOT_SIMPLE`,
      `características: ${model.features.length} usadas, ${model.droppedFeatures.length} constantes descartadas`,
      `bestEpoch ${model.bestEpoch} de ${selection.epochsRun} ejecutadas, F1 de validación ${percent(selection.validationF1)}`,
      `política: D=${policy.daysPerWeek} días por semana, K=${policy.exercisesPerDay} ejercicios por día`,
      ...model.notes.map(note => `nota: ${note}`),
      `tiempo: ${seconds()}`,
    ].join('\n'));
  } else if (command === 'evaluate') {
    const flags = options(args, {'--rows':false, '--model':false, '--out':false, '--issues':false});
    if (!flags['--rows'] || !flags['--model'] || !flags['--out']) throw new Error(USAGE);
    const output = newOutput(flags['--out']);
    const results = evaluateModel(readRows(flags['--rows']), readJson(flags['--model'], 'Modelo'), {issues:flags['--issues'] ? readJson(flags['--issues'], 'Incidencias') : []});
    writePrivate(output, results);
    const {dataCoverage} = results;
    console.log([
      `prueba ${span(results.periods.test)}${results.exploratory ? ' (EXPLORATORIO)' : ''}: ${dataCoverage.evaluableDays} de ${dataCoverage.reservedDays} días evaluables (sin cobertura ${dataCoverage.excludedDays.NO_COVERAGE}, NOT_SIMPLE ${dataCoverage.excludedDays.NOT_SIMPLE}); ejercicios nunca vistos antes del corte: ${results.methods.network.unseenActual}`,
      table(results.methods),
      ...results.comparisons.map(item => `red frente a ${item.reference}: F1 ${item.f1DeltaPP === null ? 'sin calcular' : `${item.f1DeltaPP.toFixed(1)} pp`}; semanas ganadas ${item.won}, empatadas ${item.tied}, perdidas ${item.lost}`),
      `veredicto: ${results.verdict.text}`,
      'allDaysEvaluable (dato secundario, todos los días de la prueba como evaluables):',
      table(results.allDaysEvaluable.methods),
      'conditionalOnKnownDays (dato secundario, supone conocidos los días con sesión):',
      table(results.conditionalOnKnownDays.methods),
      ...results.notes.map(note => `nota: ${note}`),
      `tiempo: ${seconds()}`,
    ].join('\n'));
  } else throw new Error(USAGE);
}
if (process.argv[1] && relative(resolve(process.argv[1]), fileURLToPath(import.meta.url)) === '') {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
