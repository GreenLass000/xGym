import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, statSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {splitPeriods, weekFeatures, fitModel, evaluateModel, verdict, referenceProposals} from '../experiments/planning/year.mjs';
import {evaluateWeek} from '../experiments/planning/metrics.js';

// Synthetic rows only. 2025-01-06 is a Monday.
const START = '2025-01-06';
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const row = (date, exerciseId, extra = {}) => ({date, sessionId:`s-${date}`, exerciseId, muscles:[], effort:null, pain:null, rating:null, difficulty:null, sessionRpe:null, sessionRating:null, compliance:null, sets:[], durationSeconds:null, ...extra});
const day = (week, offset) => addDays(START, week * 7 + offset);
/**
 * `weeks` complete weeks with A on Mondays and B on Thursdays, closed by the
 * Monday after them. With noise some Mondays are skipped and C appears on a
 * few Saturdays, always by a fixed rule.
 */
function habit(weeks, {noise = false, skip = () => false} = {}) {
  const rows = [];
  for (let week = 0; week < weeks; week++) {
    if (skip(week)) continue;
    if (!(noise && week % 7 === 3)) rows.push(row(day(week, 0), 'A'));
    rows.push(row(day(week, 3), 'B'));
    if (noise && week % 5 === 2) rows.push(row(day(week, 5), 'C'));
  }
  return [...rows, row(day(weeks, 0), 'A')];
}
const cache = new Map();
/** Fits are deterministic, so tests sharing rows share the model. */
function fitted(name, rows) {
  if (!cache.has(name)) cache.set(name, fitModel(rows));
  return structuredClone(cache.get(name));
}
const METHODS = ['network', 'weekday-frequency', 'weekday-frequency-4w', 'last-week', 'global-frequency'];
const covered = (evaluableDays, extra = {}) => ({evaluableDays, reservedDays:28, excludedDays:{NO_COVERAGE:0, NOT_SIMPLE:0}, uncovered:[], ...extra});
const proposals = (results, week, method) => results.weeks[week].days.map(item => item.methods[method].proposed);

test('splits complete Monday–Sunday weeks into train, validation and test', () => {
  const regular = splitPeriods('2025-01-01', '2025-05-01');
  assert.deepEqual(regular, {exploratory:false, weeks:16, train:{start:'2025-01-06', end:'2025-03-02', weeks:8}, validation:{start:'2025-03-03', end:'2025-03-30', weeks:4}, test:{start:'2025-03-31', end:'2025-04-27', weeks:4}});
  const long = splitPeriods('2025-01-06', '2025-08-03');
  assert.deepEqual([long.weeks, long.train.weeks, long.validation.weeks, long.test.weeks, long.exploratory], [30, 22, 4, 4, false]);
  assert.deepEqual([long.train.end, long.validation.start, long.test.start, long.test.end], ['2025-06-08', '2025-06-09', '2025-07-07', '2025-08-03']);
  const short = splitPeriods('2025-01-01', '2025-04-20');
  assert.deepEqual(short, {exploratory:true, weeks:15, train:{start:'2025-01-06', end:'2025-04-06', weeks:13}, validation:{start:'2025-04-07', end:'2025-04-13', weeks:1}, test:{start:'2025-04-14', end:'2025-04-20', weeks:1}});
  const minimum = splitPeriods('2025-01-06', '2025-02-02');
  assert.deepEqual([minimum.exploratory, minimum.train.weeks, minimum.validation.start, minimum.test.start], [true, 2, '2025-01-20', '2025-01-27']);
  assert.throws(() => splitPeriods('2025-01-06', '2025-02-01'), /Datos insuficientes: 3 semanas completas/);
  assert.throws(() => fitModel(habit(3)), /Datos insuficientes: 3 semanas completas/);
});

test('week features use only rows dated before the Monday cutoff', () => {
  const history = [row('2025-01-06', 'A'), row('2025-01-06', 'A'), row('2025-01-09', 'B'), row('2025-01-13', 'A'), row('2025-01-16', 'B')];
  const base = weekFeatures(history, '2025-01-20');
  const later = weekFeatures([...history, row('2025-01-20', 'A'), row('2025-01-20', 'Z'), row('2025-01-23', 'A'), row('2025-02-01', 'B')], '2025-01-20');
  assert.deepEqual(later, base);
  assert.deepEqual(base.candidates, ['A', 'B']);
  assert.deepEqual(base.dates, ['2025-01-20', '2025-01-21', '2025-01-22', '2025-01-23', '2025-01-24', '2025-01-25', '2025-01-26']);
  const mondayA = base.features[0][0], thursdayA = base.features[3][0], thursdayB = base.features[3][1];
  assert.deepEqual([mondayA.exerciseId, mondayA.weekday, mondayA.weekdayShare, mondayA.weekdayRecent4, mondayA.sameDayLastWeek, mondayA.daysSinceExercise, mondayA.frequency7, mondayA.frequency28], ['A', '1', 1, 2, 1, 7, 1, 2]);
  assert.deepEqual([thursdayA.weekday, thursdayA.weekdayShare, thursdayA.weekdayRecent4, thursdayA.sameDayLastWeek, thursdayA.daysSinceExercise], ['4', 0, 0, 0, 10]);
  assert.deepEqual([thursdayB.weekdayShare, thursdayB.exerciseShareOfWeekday, thursdayB.weekdayActiveShare], [1, 1, 1]);
  assert.throws(() => weekFeatures(history, '2025-01-21'), /lunes/);
});

test('issue features wait for the week after their recorded Madrid date', () => {
  const history = [row('2025-01-06', 'A', {muscles:['pierna']})];
  const issue = {ownerId:'owner', date:'2025-01-08', recordedAt:'2025-01-12T23:30:00Z', zone:'pierna', side:'front', intensity:4};
  // 23:30 UTC on Sunday is already Monday in Madrid.
  assert.equal(weekFeatures(history, '2025-01-13', [issue]).features[0][0].matchingIssueIntensity, null);
  assert.equal(weekFeatures(history, '2025-01-20', [issue]).features[0][0].matchingIssueIntensity, 4);
  assert.equal(weekFeatures(history, '2025-01-13', [{...issue, recordedAt:'2025-01-12T22:30:00Z'}]).features[0][0].matchingIssueIntensity, 4);
});

test('fit is deterministic, records its configuration and labels rest days as negatives', () => {
  const rows = habit(20), model = fitted('pure', rows);
  assert.deepEqual(fitModel([...rows].reverse()), model);
  assert.equal(model.version, 'planning-year-3');
  assert.deepEqual([model.exploratory, model.end, model.rowsSchema], [false, null, 'planning-rows-2']);
  assert.deepEqual(model.periods, splitPeriods(START, day(20, 0)));
  assert.deepEqual([model.periods.train.weeks, model.periods.test.start], [12, day(16, 0)]);
  assert.equal(model.seed, 42);
  // Week 0 has no earlier history. Each later week: 7 days × {A, B}, with 2 sessions.
  assert.deepEqual(model.examples.train, {weeks:12, rows:154, positive:22, negative:132, unlabelled:0});
  assert.deepEqual(model.examples.validation, {weeks:4, rows:56, positive:8, negative:48, unlabelled:0});
  assert.deepEqual(model.examples.refit, {weeks:16, rows:210, positive:30, negative:180, unlabelled:0});
  assert.deepEqual(model.network.counts, {positive:30, negative:180}, 'the frozen network is refitted on training + validation');
  assert.deepEqual([model.policy.daysPerWeek, model.policy.exercisesPerDay], [2, 1]);
  assert.ok(Number.isInteger(model.bestEpoch) && model.bestEpoch >= 1 && model.bestEpoch <= 400);
  assert.equal(model.network.config.epochs, model.bestEpoch);
  assert.equal(model.selection.config.selection, 'validation-f1-then-validation-loss');
  assert.equal(model.selection.validationF1, 1);
  assert.ok(model.selection.curve.some(entry => entry.epoch === model.bestEpoch && entry.validationF1 === 1));
  assert.ok(model.selection.curve.length <= 60);
  assert.match(model.fingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual(model.coverage, {maxGapDays:14, uncovered:[], notSimpleDays:0});
  const floor = Math.min(model.selection.config.minEpochs, model.selection.config.epochs);
  assert.equal(model.selection.epochFloor, model.bestEpoch === floor);
  assert.equal(model.notes.length, Number(model.bestEpoch === floor));
});

test('columns that are constant in training are left out of the matrix', () => {
  const model = fitted('pure', habit(20));
  for (const name of ['lastKgFeedback', 'lastVolumeKg', 'lastExerciseEffort', 'matchingIssueIntensity', 'hombroIssueIntensity']) {
    assert.ok(model.droppedFeatures.includes(name), name);
    assert.ok(!model.features.includes(name), name);
  }
  for (const name of ['exerciseId', 'weekday', 'weekdayShare', 'weekdayRecent4']) assert.ok(model.features.includes(name), name);
  assert.equal(model.network.types.length, model.features.length);
});

test('fit never reads the test period, and evaluate rejects changed earlier rows', () => {
  const rows = habit(20), model = fitted('pure', rows);
  const changedTest = [...rows.filter(item => item.date < day(16, 0) || item.date >= day(20, 0)), row(day(16, 1), 'B'), row(day(17, 4), 'A'), row(day(17, 4), 'Z'), row(day(19, 6), 'C')];
  assert.deepEqual(fitModel(changedTest), model);
  assert.equal(evaluateModel(changedTest, model).fingerprint, model.fingerprint);
  const changedEarlier = rows.map(item => item.date === day(15, 3) ? {...item, exerciseId:'A'} : item);
  assert.throws(() => evaluateModel(changedEarlier, model), /huella/);
  assert.throws(() => evaluateModel(rows, {...model, version:'planning-year-2'}), /versión planning-year-2: este flujo exige planning-year-3; repita fit/);
  assert.throws(() => evaluateModel([...rows, row(day(21, 0), 'A')], model), /periodos/);
});

test('no day of a week changes the predictions of that same week', () => {
  // A and B are tied before the cutoff, so one leaked session would flip the frequency references.
  const rows = habit(20), model = fitted('pure', rows), monday = day(16, 0);
  const changed = [...rows.filter(item => item.date !== monday), row(monday, 'B'), row(monday, 'C'), row(day(16, 1), 'B')];
  const before = evaluateModel(rows, model), after = evaluateModel(changed, model);
  const predicted = (results, week) => results.weeks[week].days.map(item => Object.values(item.methods).map(({proposed, scores}) => ({proposed, scores})));
  assert.deepEqual(predicted(after, 0), predicted(before, 0));
  assert.equal(after.weeks[0].inputFingerprint, before.weeks[0].inputFingerprint);
  assert.notEqual(after.weeks[1].inputFingerprint, before.weeks[1].inputFingerprint);
  assert.deepEqual(after.weeks[0].days[3].methods.network.proposed, ['B'], 'Thursday of the changed week');
  assert.equal(after.weeks[0].days[3].methods.network.scores.length, 1);
  for (const method of METHODS) assert.equal(proposals(before, 0, method).flat().length, 2, method);
  assert.notDeepEqual(after.weeks[0].days[0].actual, before.weeks[0].days[0].actual);
  assert.equal(after.weeks[0].cutoff, monday);
  // Once the week is over it may inform the next one.
  assert.notDeepEqual(predicted(after, 1), predicted(before, 1));
});

test('a clear weekly habit: the network matches weekday frequency and both beat misaligned global frequency', () => {
  const rows = habit(24, {noise:true}), model = fitted('habit24', rows), results = evaluateModel(rows, model);
  const {network, 'weekday-frequency':weekday, 'global-frequency':global} = results.methods;
  assert.ok(network.f1 >= weekday.f1, `${network.f1} >= ${weekday.f1}`);
  assert.ok(weekday.f1 > global.f1, `${weekday.f1} > ${global.f1}`);
  assert.ok(network.f1 > global.f1);
  assert.ok(network.f1 >= 0.8);
  // Pooled counts, not averaged weekly percentages.
  assert.deepEqual(Object.keys(results.methods), METHODS);
  for (const summary of Object.values(results.methods)) {
    assert.equal(summary.hits, summary.weeks.reduce((sum, week) => sum + week.hits, 0));
    assert.equal(summary.hitRate, summary.hits / summary.proposed);
    assert.equal(summary.coverage, summary.hits / summary.actual);
    assert.equal(summary.f1, 2 * summary.hits / (summary.proposed + summary.actual));
    assert.equal(summary.proposed, 8, 'every method has the same budget: D days × K exercises × 4 weeks');
  }
  assert.deepEqual(results.comparisons.map(item => item.reference), METHODS.slice(1));
  const againstGlobal = results.comparisons[3];
  assert.equal(againstGlobal.f1DeltaPP, (network.f1 - global.f1) * 100);
  assert.equal(againstGlobal.won + againstGlobal.tied + againstGlobal.lost, 4);
  assert.ok(againstGlobal.won >= 3);
  assert.match(results.verdict.text, /^(Sin mejora demostrada|Inestable|Mejora)/);
  if (network.f1 === weekday.f1) assert.equal(results.verdict.code, 'no-improvement');
  assert.ok(METHODS.slice(1).includes(results.verdict.bestReference));
  assert.equal(results.verdict.f1DeltaPP, (network.f1 - results.methods[results.verdict.bestReference].f1) * 100);
  assert.ok(results.verdict.text.includes(results.verdict.bestReference));
  assert.deepEqual(results.dataCoverage, covered(28));
  assert.deepEqual(results.allDaysEvaluable.methods, results.methods, 'every day was evaluable already');
  assert.match(results.allDaysEvaluable.warning, /secundario/i);
  assert.ok(results.notes.some(note => /heurística a posteriori/.test(note)));
  assert.ok(results.notes.some(note => /catálogo/.test(note) && /motor de reglas/.test(note) && /run\.mjs/.test(note)));
  const thursday = results.weeks[0].days[3];
  assert.deepEqual([thursday.date, thursday.covered, thursday.actual, thursday.methods['weekday-frequency'].proposed, thursday.methods['weekday-frequency'].hits], [day(20, 3), true, ['B'], ['B'], ['B']]);
  // Secondary figure: the days with a session are given, as the old metric assumed.
  assert.match(results.conditionalOnKnownDays.warning, /secundario/i);
  const known = results.conditionalOnKnownDays.methods;
  // 9 active days with one proposal each; C on its Saturday is now within reach.
  assert.deepEqual([known['weekday-frequency'].hits, known['weekday-frequency'].proposed, known['weekday-frequency'].actual, known['weekday-frequency'].f1], [9, 9, 9, 1]);
  assert.deepEqual([known['global-frequency'].hits, known['global-frequency'].proposed], [4, 9]);
  assert.equal(known.network.proposed, 9);
  assert.equal(results.conditionalOnKnownDays.comparisons.length, 4);
});

test('a stretch of more than 14 days without sessions has no coverage and gives no labels', () => {
  const rows = habit(24, {skip:week => week >= 5 && week <= 7}), model = fitted('hole', rows);
  // Friday of week 4 to Sunday of week 7: 24 days without a session.
  assert.deepEqual(model.coverage.uncovered, [{start:day(4, 4), end:day(7, 6), days:24}]);
  assert.deepEqual(model.examples.train, {weeks:16, rows:162, positive:24, negative:138, unlabelled:48});
  const fourteen = habit(24, {skip:week => week === 5 || week === 6});
  // Friday of week 4 to Sunday of week 6 is 17 days; shorten it to exactly 14.
  const exactly = [...fourteen, row(day(6, 4), 'B')];
  assert.deepEqual(fitModel(exactly).coverage.uncovered, []);
  // fit cannot see beyond validation: a stretch still open at its end counts once it is long enough by itself.
  const open = fitModel(habit(20, {skip:week => week === 14 || week === 15}));
  assert.deepEqual(open.coverage.uncovered, [{start:day(13, 4), end:day(15, 6), days:17}]);
  assert.deepEqual(open.examples.validation, {weeks:4, rows:22, positive:4, negative:18, unlabelled:34});
});

test('uncovered test days leave metrics, a week without proposals has no hit rate and new exercises count in coverage', () => {
  const base = habit(20), model = fitted('pure', base);
  const rows = [...base.filter(item => item.date <= day(16, 0) || item.date >= day(20, 0)), row(day(19, 6), 'NEW')];
  const results = evaluateModel(rows, model);
  assert.deepEqual(results.dataCoverage, covered(2, {excludedDays:{NO_COVERAGE:26, NOT_SIMPLE:0}, uncovered:[{start:day(16, 1), end:day(19, 5), days:26}]}));
  const weekday = results.methods['weekday-frequency'];
  assert.deepEqual(proposals(results, 3, 'weekday-frequency').map(ids => ids.length), [1, 0, 0, 1, 0, 0, 0], 'the method still plans its days without knowing the coverage');
  assert.deepEqual({...weekday.weeks[3], start:undefined}, {start:undefined, hits:0, proposed:0, actual:1, unseenActual:1, hitRate:null, coverage:0, f1:0, weeklyMatches:0});
  assert.deepEqual([weekday.weeks[1].hitRate, weekday.weeks[1].coverage, weekday.weeks[1].f1], [null, null, null]);
  assert.deepEqual([weekday.hits, weekday.proposed, weekday.actual, weekday.unseenActual, weekday.hitRate, weekday.coverage], [1, 1, 2, 1, 1, 0.5]);
  assert.deepEqual(results.weeks[3].days[6].unseenActual, ['NEW']);
  assert.deepEqual([results.weeks[3].days[0].covered, results.weeks[3].days[0].reason], [false, 'NO_COVERAGE']);
  const comparison = results.comparisons[0];
  assert.equal(comparison.won + comparison.tied + comparison.lost, 2, 'weeks without any evaluable pair are not compared');
});

test('the verdict needs an F1 gain over the best reference that survives dropping any week', () => {
  const week = (matches, proposed, actual) => evaluateWeek(
    Array.from({length:proposed}, (_, i) => ({date:'2025-01-06', exerciseId:`e${i}`})),
    Array.from({length:actual}, (_, i) => ({date:'2025-01-06', exerciseId:`e${i + proposed - matches}`})),
    [{date:'2025-01-06', evaluable:true}]);
  const better_network = () => [week(2, 2, 2), week(2, 2, 2), week(1, 2, 2), week(1, 2, 2)];
  const steady = [week(1, 2, 2), week(1, 2, 2), week(1, 2, 2), week(1, 2, 2)], weak = [week(0, 2, 2), week(0, 2, 2), week(1, 2, 2), week(1, 2, 2)];
  const none = verdict({network:steady, 'weekday-frequency':steady, 'global-frequency':weak});
  assert.equal(none.code, 'no-improvement'); assert.match(none.text, /^Sin mejora demostrada.*weekday-frequency, 0\.0 puntos/);
  assert.deepEqual([none.bestReference, none.f1DeltaPP], ['weekday-frequency', 0]);
  const single = verdict({network:[week(2, 2, 2), ...steady.slice(1)], 'weekday-frequency':steady, 'global-frequency':weak});
  assert.equal(single.code, 'unstable'); assert.match(single.text, /^Inestable.*weekday-frequency, \+12\.5 puntos/);
  assert.equal(single.f1DeltaPP, 12.5);
  const better = verdict({network:[week(2, 2, 2), week(2, 2, 2), ...steady.slice(2)], 'weekday-frequency':steady, 'global-frequency':weak});
  assert.equal(better.code, 'improvement'); assert.match(better.text, /^Mejora/);
  // Beating some references is not enough: the best one decides, wherever it is listed.
  const strong = [week(2, 2, 2), week(2, 2, 2), week(2, 2, 2), week(1, 2, 2)];
  const beaten = verdict({network:better_network(), 'weekday-frequency':steady, 'last-week':strong, 'global-frequency':weak});
  assert.deepEqual([beaten.code, beaten.bestReference, beaten.f1DeltaPP], ['no-improvement', 'last-week', -12.5]);
  // Stability is judged against the best reference: without week 0 the network only ties with it.
  const close = [week(1, 2, 2), week(2, 2, 2), week(1, 2, 2), week(1, 2, 2)];
  const shaky = verdict({network:better_network(), 'weekday-frequency':steady, 'last-week':close, 'global-frequency':weak});
  assert.deepEqual([shaky.code, shaky.bestReference], ['unstable', 'last-week']);
  // Each week left out is judged against the best reference of the remaining weeks, which may
  // be another one: without week 0 reference B (16/20) is ahead of the network (14/20).
  const rivals = {network:[week(6, 10, 10), week(7, 10, 10), week(7, 10, 10)], A:[week(6, 10, 10), week(6, 10, 10), week(6, 10, 10)], B:[week(0, 10, 10), week(8, 10, 10), week(8, 10, 10)]};
  const overtaken = verdict(rivals);
  assert.deepEqual([overtaken.code, overtaken.bestReference], ['unstable', 'A']);
  assert.match(overtaken.text, /^Inestable.*\(A, \+6\.7 puntos/);
  assert.equal(verdict({...rivals, B:[week(0, 10, 10), week(6, 10, 10), week(6, 10, 10)]}).code, 'improvement');
  // A single test week can never show a stable improvement.
  assert.equal(verdict({network:[week(2, 2, 2)], 'weekday-frequency':[week(1, 2, 2)]}).code, 'unstable');
  assert.equal(verdict({network:[week(0, 0, 0)], 'weekday-frequency':[week(0, 0, 0)]}).code, 'no-improvement');
});

test('a short history is exploratory and too little data is reported with counts', () => {
  const model = fitModel(habit(12));
  assert.equal(model.exploratory, true);
  assert.deepEqual([model.periods.train.weeks, model.periods.validation.weeks, model.periods.test.weeks], [10, 1, 1]);
  const results = evaluateModel(habit(12), model);
  assert.equal(results.exploratory, true);
  assert.equal(results.methods.network.weeks.length, 1);
  assert.throws(() => fitModel(habit(4)), /Datos insuficientes: .*positivos \d+.*negativos \d+/);
});

test('rejects invalid rows and mixed owners without echoing them', () => {
  assert.throws(() => fitModel([]), /Filas/);
  assert.throws(() => fitModel([...habit(20), row('2025-02-30', 'secret-exercise')]), error => /Filas inválidas: 1 de/.test(error.message) && !/secret/.test(error.message));
  assert.throws(() => fitModel([...habit(20), {...row('2025-02-03', 'A'), ownerId:'secret-owner'}]), error => /usuarios/.test(error.message) && !/secret/.test(error.message));
});

test('issues need one matching owner and a valid, unrevised recordedAt; the model is tied to them', () => {
  const rows = habit(20).map(item => ({...item, ownerId:'owner', muscles:['pierna']}));
  const issue = {ownerId:'owner', date:'2025-02-03', recordedAt:'2025-02-04T10:00:00Z', zone:'pierna', side:'front', intensity:4};
  assert.throws(() => fitModel(habit(20), {issues:[issue]}), /ownerId/);
  assert.throws(() => fitModel(rows, {issues:[{...issue, ownerId:'other'}]}), /ownerId/);
  assert.throws(() => fitModel(rows, {issues:{}}), /lista/);
  for (const extra of [{recordedAt:'2025-02-04'}, {recordedAt:'1970-01-01T00:00:00Z'}, {recordedAt:'2999-01-01T00:00:00Z'}, {updatedAt:'2025-02-09T10:00:00Z'}, {date:'2025-02-05'}]) {
    assert.throws(() => fitModel(rows, {issues:[{...issue, ...extra}]}), /incidencia/i, JSON.stringify(extra));
  }
  const model = fitModel(rows, {issues:[issue]});
  assert.ok(model.features.includes('matchingIssueIntensity'));
  assert.equal(evaluateModel(rows, model, {issues:[issue]}).methods.network.proposed, 8);
  // An issue recorded during the test is not known to fit; evaluate may use it for later weeks.
  const during = {...issue, date:day(17, 0), recordedAt:`${day(17, 1)}T10:00:00Z`};
  assert.deepEqual(fitModel(rows, {issues:[during, issue]}), model);
  assert.equal(evaluateModel(rows, model, {issues:[issue, during]}).fingerprint, model.fingerprint);
  assert.throws(() => evaluateModel(rows, model), /incidencias/);
});

test('reference methods: how each one ranks exercises and values days', () => {
  const history = [
    row(day(0, 0), 'A'), row(day(1, 0), 'A'), row(day(2, 0), 'A'), row(day(4, 4), 'A'),
    row(day(0, 1), 'B1'), row(day(1, 1), 'B2'), row(day(2, 1), 'B3'), row(day(3, 1), 'B4'),
    row(day(4, 2), 'C'), row(day(4, 2), 'D'),
    row(day(0, 3), 'E'), row(day(0, 3), 'F'), row(day(1, 3), 'E'), row(day(1, 3), 'F'),
    row(day(2, 5), 'H'), row(day(3, 5), 'H'), row(day(4, 5), 'H'),
    row(day(5, 0), 'B1'), row(day(5, 0), 'C'), row(day(5, 6), 'H'),
  ];
  const pairs = (policy, method) => referenceProposals(history, day(5, 0), policy)[method].map(pair => [pair.date, pair.exerciseId]);
  const one = {daysPerWeek:1, exercisesPerDay:1}, two = {daysPerWeek:1, exercisesPerDay:2};
  assert.deepEqual(Object.keys(referenceProposals(history, day(5, 0), one)), METHODS.slice(1));
  // Monday: A three times. Tuesday has more sessions, but no exercise more than once.
  assert.deepEqual(pairs(one, 'weekday-frequency'), [[day(5, 0), 'A']]);
  // A day is worth the sum over its K best: Thursday (E 2 + F 2) beats Monday (A 3 + 0).
  assert.deepEqual(pairs(two, 'weekday-frequency'), [[day(5, 3), 'E'], [day(5, 3), 'F']]);
  // In the last four weeks H was done on three Saturdays and A on two Mondays.
  assert.deepEqual(pairs(one, 'weekday-frequency-4w'), [[day(5, 5), 'H']]);
  // The most frequent exercise overall, on the weekday with most sessions.
  assert.deepEqual(pairs(one, 'global-frequency'), [[day(5, 1), 'A']]);
  // Last week: C and D on Wednesday, A on Friday, H on Saturday. With one exercise a day the
  // three days are worth the same, and Saturday wins on the last four weeks (H on three of them).
  assert.deepEqual(pairs(one, 'last-week'), [[day(5, 5), 'H']]);
  assert.deepEqual(pairs(two, 'last-week'), [[day(5, 2), 'C'], [day(5, 2), 'D']]);
  // Saturday keeps H and fills the second place with the exercise done most recently.
  assert.deepEqual(pairs({daysPerWeek:2, exercisesPerDay:2}, 'last-week'), [[day(5, 2), 'C'], [day(5, 2), 'D'], [day(5, 5), 'H'], [day(5, 5), 'A']]);
  assert.deepEqual(pairs({daysPerWeek:3, exercisesPerDay:1}, 'last-week'), [[day(5, 2), 'C'], [day(5, 4), 'A'], [day(5, 5), 'H']]);
});

test('last-week repeats the last week that had sessions, not an empty one', () => {
  // Weeks 0 to 2: A on Mondays. Week 3: C and D on Wednesday, A on Friday. Weeks 4 and 5: nothing.
  const history = [
    row(day(0, 0), 'A'), row(day(1, 0), 'A'), row(day(2, 0), 'A'),
    row(day(3, 2), 'C'), row(day(3, 2), 'D'), row(day(3, 4), 'A'),
    row(day(6, 0), 'Z'), row(day(6, 1), 'Z'),
  ];
  const pairs = (policy, monday = day(6, 0)) => referenceProposals(history, monday, policy)['last-week'].map(pair => [pair.date, pair.exerciseId]);
  assert.deepEqual(pairs({daysPerWeek:1, exercisesPerDay:2}), [[day(6, 2), 'C'], [day(6, 2), 'D']]);
  assert.deepEqual(pairs({daysPerWeek:2, exercisesPerDay:1}), [[day(6, 2), 'C'], [day(6, 4), 'A']]);
  // The week before the cutoff is used as it is when it has sessions: here only Z on Monday and Tuesday.
  assert.deepEqual(pairs({daysPerWeek:2, exercisesPerDay:1}, day(7, 0)), [[day(7, 0), 'Z'], [day(7, 1), 'Z']]);
  assert.deepEqual(referenceProposals([row(day(6, 0), 'Z')], day(6, 0), {daysPerWeek:1, exercisesPerDay:1})['last-week'], [], 'no history, nothing to repeat');
});

test('the policy that scores validation only knows the training weeks', () => {
  // Training: A on Mondays, B on Thursdays. Validation: three exercises every day.
  const rows = [];
  for (let week = 0; week < 16; week++) {
    if (week >= 8 && week < 12) for (let offset = 0; offset < 7; offset++) for (const id of ['A', 'B', 'C']) rows.push(row(day(week, offset), id));
    else rows.push(row(day(week, 0), 'A'), row(day(week, 3), 'B'));
  }
  const model = fitModel([...rows, row(day(16, 0), 'A')]);
  assert.deepEqual([model.periods.train.weeks, model.periods.validation.start, model.periods.test.start], [8, day(8, 0), day(12, 0)]);
  assert.deepEqual(model.selection.policy, {daysPerWeek:2, exercisesPerDay:1});
  assert.deepEqual([model.policy.daysPerWeek, model.policy.exercisesPerDay], [2, 3]);
});

test('test coverage never depends on sessions after the test', () => {
  const base = habit(20), model = fitted('pure', base), until = last => base.filter(item => item.date <= last);
  // Ten days without sessions at the end of the test; the next session comes 4 or 6 days later.
  const soon = evaluateModel([...until(day(18, 3)), row(day(20, 3), 'A')], model), late = evaluateModel([...until(day(18, 3)), row(day(20, 5), 'A')], model);
  assert.deepEqual(late, soon);
  assert.deepEqual(soon.dataCoverage, covered(28));
  // A stretch still open at the end of the test is uncovered only if it is long enough within the test.
  const open = evaluateModel([...until(day(17, 0)), row(day(20, 0), 'A')], model), weekday = open.methods['weekday-frequency'];
  assert.deepEqual(open.dataCoverage, covered(8, {excludedDays:{NO_COVERAGE:20, NOT_SIMPLE:0}, uncovered:[{start:day(17, 1), end:day(19, 6), days:20}]}));
  assert.deepEqual([weekday.hits, weekday.proposed, weekday.actual, weekday.f1], [3, 3, 3, 1]);
  const every = open.allDaysEvaluable.methods['weekday-frequency'];
  assert.deepEqual([every.hits, every.proposed, every.actual, every.weeks.length], [3, 8, 3, 4]);
  assert.equal(open.allDaysEvaluable.comparisons.length, 4);
});

test('days with unidentified non-simple entries give no labels and stay out of the metrics', () => {
  const input = {schema:'planning-rows-2', rows:habit(20), uncoveredDays:[{date:day(5, 0), reason:'NOT_SIMPLE'}, {date:day(17, 3), reason:'NOT_SIMPLE'}, {date:day(18, 2), reason:'NOT_SIMPLE'}]};
  const model = fitModel(input);
  // Monday of week 5: the two candidates lose their label, one of them a positive.
  assert.deepEqual(model.examples.train, {weeks:12, rows:152, positive:21, negative:131, unlabelled:2});
  assert.deepEqual(model.coverage, {maxGapDays:14, uncovered:[], notSimpleDays:1});
  assert.deepEqual([model.policy.daysPerWeek, model.policy.exercisesPerDay], [2, 1]);
  assert.deepEqual(fitModel({...input, uncoveredDays:input.uncoveredDays.slice(0, 1)}), model, 'days of the test period are not read by fit');
  assert.notEqual(model.fingerprint, fitted('pure', habit(20)).fingerprint);
  const results = evaluateModel(input, model), weekday = results.methods['weekday-frequency'];
  assert.deepEqual(results.dataCoverage, covered(26, {excludedDays:{NO_COVERAGE:0, NOT_SIMPLE:2}}));
  const thursday = results.weeks[1].days[3];
  assert.deepEqual([thursday.covered, thursday.reason, thursday.actual, thursday.methods['weekday-frequency'].proposed], [false, 'NOT_SIMPLE', [], ['B']]);
  assert.deepEqual([weekday.weeks[1].proposed, weekday.weeks[1].actual, weekday.weeks[1].hits], [1, 1, 1]);
  assert.deepEqual([weekday.proposed, weekday.actual, weekday.hits], [7, 7, 7]);
  const every = results.allDaysEvaluable.methods['weekday-frequency'];
  assert.deepEqual([every.proposed, every.actual, every.hits], [8, 8, 8]);
  assert.throws(() => evaluateModel({...input, uncoveredDays:input.uncoveredDays.slice(1)}, model), /huella/);
  assert.throws(() => fitModel({schema:'planning-rows-1', rows:habit(20)}), /esquema planning-rows-2/);
  assert.throws(() => fitModel({...input, uncoveredDays:[{date:'2025-02-30', reason:'NOT_SIMPLE'}]}), /uncoveredDays/);
  // A day whose only session could not be identified is still a session: it breaks a long stretch.
  const hole = habit(24, {skip:week => week >= 5 && week <= 7});
  assert.deepEqual(fitModel({schema:'planning-rows-2', rows:hole, uncoveredDays:[{date:day(6, 2), reason:'NOT_SIMPLE'}]}).coverage, {maxGapDays:14, uncovered:[], notSimpleDays:1});
});

test('an explicit end date keeps the last week when its Sunday has no session', () => {
  const rows = habit(20).filter(item => item.date < day(20, 0));
  assert.throws(() => fitModel(rows, {end:day(19, 2)}), /--end/);
  assert.throws(() => fitModel(rows, {end:'2025-13-01'}), /--end/);
  assert.equal(splitPeriods(START, rows.at(-1).date).weeks, 19);
  const model = fitModel(rows, {end:day(19, 6)});
  assert.deepEqual([model.end, model.periods.weeks, model.periods.test.end], [day(19, 6), 20, day(19, 6)]);
  const results = evaluateModel(rows, model);
  assert.deepEqual([results.periods.test.end, results.methods['weekday-frequency'].hits], [day(19, 6), 8]);
  assert.deepEqual(results.dataCoverage, covered(28));
  assert.throws(() => evaluateModel([...rows, row(day(20, 1), 'A')], model), /--end/);
});

test('a best epoch equal to the floor of the network is reported in the model and in the results', () => {
  const rows = habit(20), model = fitModel(rows, {maxEpochs:5});
  assert.deepEqual([model.bestEpoch, model.selection.epochFloor], [5, true]);
  assert.match(model.notes[0], /suelo de 5 épocas/);
  assert.ok(evaluateModel(rows, model).notes.includes(model.notes[0]));
});

// Command line: synthetic Harbiz archives in a temporary private folder.
const script = resolve('experiments/planning/year.mjs');
const run = (...args) => spawnSync(process.execPath, [script, ...args], {encoding:'utf8'});
function fixture(fn) { const dir = mkdtempSync(join(tmpdir(), 'xgym-year-')); try { fn(dir); } finally { rmSync(dir, {recursive:true, force:true}); } }
function put(dir, name, data) { const path = join(dir, name); writeFileSync(path, JSON.stringify(data)); return path; }
const read = path => JSON.parse(readFileSync(path, 'utf8'));
function harbiz(rows, from = 0, to = Infinity) {
  const dates = [...new Set(rows.map(item => item.date))].sort();
  const sessions = dates.map((date, index) => ({date, index})).slice(from, to);
  return {
    events: sessions.map(({index}) => ({_id:`event-${index}`, clientId:'synthetic-account', type:'workout', completed:true, removed:false, workoutRef:`workout-${index}`})),
    workoutSnapshots: sessions.map(({date, index}) => ({id:`workout-${index}`, data:{resultGeneral:{dateCompleted:{$date:Date.parse(`${date}T17:00:00Z`)}}, exercises:rows.filter(item => item.date === date).map(item => ({type:'simple', status:'completed', exerciseId:`source-${item.exerciseId}`, name_provisional:`Sentadilla ${item.exerciseId}`, target:'8 repeticiones', result:{sets:[{reps:'8', weight:'20'}]}}))}})),
  };
}
function assertPrivate(path) { if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600); }

test('CLI prepare merges overlapping archives, reports conflicts by count and never overwrites', () => fixture(dir => {
  const rows = habit(20, {noise:true}), first = put(dir, 'history_1.json', harbiz(rows, 0, 25)), second = join(dir, 'history_2.json');
  writeFileSync(second, String.fromCharCode(0xFEFF) + JSON.stringify(harbiz(rows, 20)), 'utf8'); // as saved by some Windows tools
  const out = join(dir, 'private'), prepared = run('prepare', '--archive', first, '--archive', second, '--out', out);
  assert.equal(prepared.status, 0, prepared.stderr);
  const counts = read(join(out, 'counts.json')), saved = read(join(out, 'rows.json')), names = read(join(out, 'names.json'));
  assert.deepEqual([saved.schema, saved.timeZone, saved.uncoveredDays], ['planning-rows-2', 'Europe/Madrid', []]);
  assert.deepEqual(saved.rows.map(item => item.date), rows.map(item => item.date).sort());
  assert.deepEqual(counts.archiveOrder, ['history_1.json', 'history_2.json']);
  assert.deepEqual([counts.archives, counts.events.duplicatesCollapsed, counts.sessions, counts.firstDate, counts.lastDate], [2, 5, new Set(rows.map(item => item.date)).size, START, day(20, 0)]);
  assert.deepEqual(Object.values(names).sort(), ['Sentadilla A', 'Sentadilla B', 'Sentadilla C']);
  assert.ok(!readFileSync(join(out, 'rows.json'), 'utf8').includes('Sentadilla'));
  for (const name of ['rows.json', 'names.json', 'counts.json']) assertPrivate(join(out, name));
  assert.notEqual(run('prepare', '--archive', first, '--archive', second, '--out', out).status, 0, 'existing outputs are kept');

  const edited = harbiz(rows, 20);
  edited.workoutSnapshots[0].data.exercises[0].exerciseId = 'source-secret';
  const third = put(dir, 'history_3.json', edited);
  const conflict = run('prepare', '--archive', first, '--archive', third, '--out', join(dir, 'conflict'));
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /eventos 0, snapshots 1/);
  assert.ok(!/secret|Sentadilla/.test(conflict.stderr));
  assert.ok(!existsSync(join(dir, 'conflict', 'rows.json')));
  const latest = run('prepare', '--archive', first, '--archive', third, '--out', join(dir, 'latest'), '--on-conflict', 'latest');
  assert.equal(latest.status, 0, latest.stderr);
  assert.equal(read(join(dir, 'latest', 'counts.json')).snapshots.conflictsReplaced, 1);

  const inside = resolve('experiments/planning/__year-test-output');
  assert.notEqual(run('prepare', '--archive', first, '--out', inside).status, 0);
  assert.ok(!existsSync(inside));
  const none = harbiz(rows, 0, 3);
  for (const item of none.events) item.completed = false;
  const empty = run('prepare', '--archive', put(dir, 'history_4.json', none), '--out', join(dir, 'empty'));
  assert.notEqual(empty.status, 0);
  assert.match(empty.stderr, /Ninguna sesión utilizable.*"notCompleted":3/);
  assert.ok(!existsSync(join(dir, 'empty')));
  assert.notEqual(run('prepare', '--out', join(dir, 'none')).status, 0);
  assert.notEqual(run('prepare', '--archive', first, '--out', join(dir, 'bad'), '--unknown', 'x').status, 0);
}));

test('CLI runs prepare, fit and evaluate, and evaluate refuses changed earlier rows', () => fixture(dir => {
  const source = habit(20, {noise:true}), out = join(dir, 'private');
  assert.equal(run('prepare', '--archive', put(dir, 'history.json', harbiz(source)), '--out', out).status, 0);
  const rowsPath = join(out, 'rows.json'), model = join(out, 'model.json'), again = join(out, 'model-2.json'), results = join(out, 'results.json');
  const fit = run('fit', '--rows', rowsPath, '--model', model);
  assert.equal(fit.status, 0, fit.stderr);
  assert.equal(run('fit', '--rows', rowsPath, '--model', again, '--seed', '42').status, 0);
  assert.deepEqual(read(again), read(model));
  assert.notEqual(run('fit', '--rows', rowsPath, '--model', model).status, 0, 'an existing model is kept');
  assert.notEqual(run('fit', '--rows', rowsPath, '--model', resolve('experiments/planning/__year-test-model.json')).status, 0);
  assert.ok(!existsSync(resolve('experiments/planning/__year-test-model.json')));
  const limited = join(out, 'model-3.json');
  assert.equal(run('fit', '--rows', rowsPath, '--model', limited, '--max-epochs', '3').status, 0);
  assert.ok(read(limited).bestEpoch <= 3);
  assert.ok(read(limited).notes.some(note => /suelo/.test(note)));
  const legacy = run('fit', '--rows', put(out, 'legacy.json', read(rowsPath).rows), '--model', join(out, 'legacy-model.json'));
  assert.notEqual(legacy.status, 0);
  assert.match(legacy.stderr, /esquema planning-rows-2; repita prepare/);
  assert.notEqual(run('fit', '--rows', rowsPath, '--model', join(out, 'model-4.json'), '--max-epochs', '0').status, 0);

  const evaluated = run('evaluate', '--rows', rowsPath, '--model', model, '--out', results);
  assert.equal(evaluated.status, 0, evaluated.stderr);
  const saved = read(results);
  assert.equal(saved.version, 'planning-year-3');
  assert.deepEqual(Object.keys(saved.methods), METHODS);
  for (const name of [...METHODS, 'veredicto', 'allDaysEvaluable']) assert.ok(evaluated.stdout.includes(name), name);
  // The export covered the whole week after the last session.
  const ended = join(out, 'model-end.json');
  assert.equal(run('fit', '--rows', rowsPath, '--model', ended, '--end', day(20, 6)).status, 0);
  assert.deepEqual([read(ended).end, read(ended).periods.weeks, read(model).periods.weeks], [day(20, 6), 21, 20]);
  assert.equal(run('evaluate', '--rows', rowsPath, '--model', ended, '--out', join(out, 'results-end.json')).status, 0);
  assert.equal(read(join(out, 'results-end.json')).periods.test.end, day(20, 6));
  assert.notEqual(run('fit', '--rows', rowsPath, '--model', join(out, 'model-bad-end.json'), '--end', day(19, 6)).status, 0);
  assert.ok(saved.weeks[0].days.every(item => [...item.actual, ...item.methods.network.proposed].every(id => /^e\d{3}$/.test(id))), 'only pseudonymous identifiers');
  for (const path of [model, results]) assertPrivate(path);

  // Issues need rows stamped with the same pseudonymous owner, and bind the model.
  const owned = join(dir, 'owned');
  assert.equal(run('prepare', '--archive', join(dir, 'history.json'), '--out', owned, '--owner', 'owner-1').status, 0);
  const issues = put(owned, 'issues.json', [{ownerId:'owner-1', date:day(3, 0), recordedAt:`${day(3, 1)}T10:00:00Z`, zone:'pierna', side:'front', intensity:4}]);
  const ownedArgs = ['--rows', join(owned, 'rows.json'), '--model', join(owned, 'model.json')];
  assert.notEqual(run('fit', '--rows', rowsPath, '--model', join(owned, 'other.json'), '--issues', issues).status, 0, 'rows without owner');
  assert.equal(run('fit', ...ownedArgs, '--issues', issues).status, 0);
  assert.ok(read(join(owned, 'model.json')).features.includes('piernaIssueIntensity'));
  assert.equal(run('evaluate', ...ownedArgs, '--out', join(owned, 'results.json'), '--issues', issues).status, 0);
  const unbound = run('evaluate', ...ownedArgs, '--out', join(owned, 'results-2.json'));
  assert.notEqual(unbound.status, 0);
  assert.match(unbound.stderr, /incidencias/);

  const changed = read(rowsPath);
  changed.rows[3].exerciseId = changed.rows[3].exerciseId === 'e001' ? 'e002' : 'e001';
  const failed = run('evaluate', '--rows', put(out, 'changed.json', changed), '--model', model, '--out', join(out, 'changed-results.json'));
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /huella/);
  assert.ok(!existsSync(join(out, 'changed-results.json')));
}));

test('CLI prepare reads the monthly export with the workout inside each event', () => fixture(dir => {
  const rows = habit(6), dates = [...new Set(rows.map(item => item.date))].sort();
  const entry = (item, status) => ({type:'simple', status, exerciseId:`source-${item.exerciseId}`, name_provisional:`Sentadilla ${item.exerciseId}`, notes:'private notes', target:'8 repeticiones', result:{sets:[{reps:'8', weight:'20'}]}, supersetExercises:[], comment:{comment:'private comment'}, url:'https://private.example/v'});
  const monthly = (from, to) => ({ok:true, result:[
    ...dates.map((date, index) => ({_id:`event-${index}`, clientId:'synthetic-account', professionalId:'private-professional', type:'workout', title:'private title', date:{$date:Date.parse(`${date}T17:00:00Z`)}, completed:true, removed:false, updatedAt:{$date:Date.parse(`${date}T18:00:00Z`)},
      workout:{_id:'template', name:'private name', description:'private description', ownerName:'private owner', mode:'standard', resultGeneral:{}, exercises:[
        {type:'block', blockId:'private-block', titleBlock:'private block', descriptionBlock:'private text', status:'completed', supersetExercises:[]},
        ...rows.filter(item => item.date === date).map(item => entry(item, 'completed')), entry({exerciseId:'Z'}, 'pending'), entry({exerciseId:'Y'}, 'missed')]}})).slice(from, to),
    {_id:`video-${from}`, clientId:'synthetic-account', type:'videoSession', title:'private title', date:{$date:Date.parse(`${START}T10:00:00Z`)}, completed:true, removed:false},
  ]});
  const out = join(dir, 'private');
  const prepared = run('prepare', '--archive', put(dir, '2025-01.json', monthly(0, 8)), '--archive', put(dir, '2025-02.json', monthly(8)), '--out', out);
  assert.equal(prepared.status, 0, prepared.stderr);
  const counts = read(join(out, 'counts.json')), saved = read(join(out, 'rows.json'));
  assert.deepEqual(saved.rows.map(item => item.date), rows.map(item => item.date).sort());
  assert.deepEqual(saved.uncoveredDays, []);
  assert.deepEqual([counts.sessions, counts.events.notWorkout, counts.exerciseEntries.blockHeaders, counts.exerciseEntries.notCompleted, counts.exerciseEntries.simple], [dates.length, 2, dates.length, 2 * dates.length, rows.length]);
  assert.deepEqual(Object.values(read(join(out, 'names.json'))).sort(), ['Sentadilla A', 'Sentadilla B']);
  for (const text of [prepared.stdout, prepared.stderr, readFileSync(join(out, 'rows.json'), 'utf8'), readFileSync(join(out, 'counts.json'), 'utf8'), readFileSync(join(out, 'names.json'), 'utf8')]) assert.ok(!/private|synthetic-account|template/.test(text));
  assert.ok(!/Sentadilla/.test(prepared.stdout + readFileSync(join(out, 'rows.json'), 'utf8')));
  const failed = run('prepare', '--archive', put(dir, 'failed.json', {ok:false, result:'private error'}), '--out', join(dir, 'failed'));
  assert.notEqual(failed.status, 0);
  assert.match(failed.stderr, /Archivo inválido/);
  assert.ok(!/private/.test(failed.stderr) && !existsSync(join(dir, 'failed')));
}));
