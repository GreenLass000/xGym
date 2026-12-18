import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateMetrics, evaluateWeek } from '../experiments/planning/metrics.js';

const pair = (date, exerciseId, variant = 'standard') => ({ date, exerciseId, variant });

test('evaluateWeek retains raw counts and computes hand-checked daily and weekly metrics', () => {
  const dates = Array.from({ length: 7 }, (_, day) => `2026-01-${String(day + 5).padStart(2, '0')}`);
  const coverage = dates.map(date => ({ date, evaluable: date !== '2026-01-11', reason: date === '2026-01-11' ? 'REST' : null }));
  const predictions = Array.from({ length: 40 }, (_, i) => pair(dates[i % 6], `e${i}`));
  const actuals = Array.from({ length: 36 }, (_, i) => pair(dates[i % 6], `e${i < 30 ? i : 100 + i}`));
  // Put the 30 exact overlaps on their predicted dates.
  for (let i = 0; i < 30; i++) actuals[i] = { ...predictions[i] };

  const result = evaluateWeek(predictions, actuals, coverage, []);
  assert.equal(result.counts.matches, 30);
  assert.equal(result.counts.recommendations, 40);
  assert.equal(result.counts.actuals, 36);
  assert.equal(result.hitRate.numerator, 30);
  assert.equal(result.hitRate.denominator, 40);
  assert.equal(result.hitRate.value, 0.75);
  assert.equal(result.coverage.numerator, 30);
  assert.equal(result.coverage.denominator, 36);
  assert.ok(Math.abs(result.f1.value - (60 / 76)) < 1e-12);
  assert.equal(result.exclusions.reasons.REST, 1);
});

test('an omitted day without predictions adds no hit', () => {
  const result = evaluateWeek([], [], [{ date: '2026-01-05', evaluable: true }], []);
  assert.equal(result.counts.matches, 0);
  assert.equal(result.hitRate.value, null);
  assert.equal(result.coverage.value, null);
  assert.equal(result.f1.value, null);
});

test('no recommendations against verified activity yields zero coverage and F1', () => {
  const result = evaluateWeek([], [pair('2026-01-05', 'deadlift')], [{ date: '2026-01-05', evaluable: true }], []);
  assert.equal(result.coverage.value, 0);
  assert.equal(result.f1.value, 0);
});

test('reports identified actual exercises that were unavailable in the catalogue', () => {
  const result = evaluateWeek(
    [],
    [pair('2026-01-05', 'unavailable'), pair('2026-01-05', 'available')],
    [{ date: '2026-01-05', evaluable: true, unavailableExerciseIds: ['unavailable'] }],
    [],
  );
  assert.equal(result.counts.unavailableActuals, 1);
  assert.equal(aggregateMetrics([result]).counts.unavailableActuals, 1);
});

test('moving a prediction to another day loses exact hit but remains a weekly match', () => {
  const predictions = [pair('2026-01-05', 'squat', 'variant-a'), pair('2026-01-06', 'squat', 'variant-a')];
  const actuals = [pair('2026-01-07', 'squat', 'variant-b')];
  const coverage = ['2026-01-05', '2026-01-06', '2026-01-07'].map(date => ({ date, evaluable: true }));
  const result = evaluateWeek(predictions, actuals, coverage, []);
  assert.equal(result.counts.matches, 0);
  assert.equal(result.weeklyMatches, 1);
});

test('fixed dates are excluded from both sides; aggregate sums counts before ratios', () => {
  const coverage = ['2026-01-05', '2026-01-06'].map(date => ({ date, evaluable: true }));
  const one = evaluateWeek([pair('2026-01-05', 'a')], [pair('2026-01-05', 'a')], coverage, ['2026-01-05']);
  const two = evaluateWeek([pair('2026-01-06', 'b'), pair('2026-01-06', 'c')], [pair('2026-01-06', 'b')], coverage, []);
  assert.equal(one.counts.recommendations, 0);
  assert.equal(one.exclusions.fixed, 1);
  const total = aggregateMetrics([one, two]);
  assert.equal(total.counts.recommendations, 2);
  assert.equal(total.counts.actuals, 1);
  assert.equal(total.counts.matches, 1);
  assert.equal(total.hitRate.value, 0.5);
  assert.equal(total.coverage.value, 1);
});
