import test from 'node:test';
import assert from 'node:assert/strict';
import { renderReport } from '../experiments/planning/report.js';

const metrics = {
  counts: { matches: 30, recommendations: 40, actuals: 36, unavailableActuals: 2, evaluableDays: 25, reservedDays: 28 },
  hitRate: { numerator: 30, denominator: 40, value: 0.75 },
  coverage: { numerator: 30, denominator: 36, value: 30 / 36 },
  f1: { numerator: 60, denominator: 76, value: 60 / 76 },
  weeklyMatches: 32,
  coverageRate: { numerator: 25, denominator: 28, value: 25 / 28 },
  exclusions: { fixed: 1, unevaluable: 2, missingCoverage: 0, reasons: { '<conflict>': 2 } },
};

const fixture = () => ({
  origin: 'synthetic', status: 'complete', exploratory: false,
  periods: { train: ['2026-01-05', '2026-03-02'], test: ['2026-03-03', '2026-03-30'] },
  seed: 42, ruleVersion: 'rules-1', examples: { train: 80, validation: 20, test: 20 },
  methods: [{ name: '<Rules & baseline>', metrics, weeks: [{ start: '2026-03-03', cutoffAt: '2026-03-02T00:00:00Z', fingerprint: 'abc123', metrics }], days: [{
    date: '2026-03-03', predicted: ['squat'], actual: ['squat'], matches: ['squat'], omissions: [], reasons: ['<late & incomplete>'],
    notes: 'private note', ownerId: 'private-owner',
  }], known: metrics, novel: metrics, notes: 'private method note' }],
  comparisons: [{ method: '<Rules & baseline>', reference: 'catalogue', hitRateDeltaPP: 1.25, coverageDeltaPP: 3, f1DeltaPP: -2.5, won: 2, tied: 1, lost: 1 }],
  limitations: ['Synthetic only'], notes: 'secret', ownerId: 'private-owner',
});

test('renderReport returns escaped HTML and safe JSON using only the reporting contract', () => {
  const { html, json } = renderReport(fixture());
  assert.equal(typeof html, 'string');
  assert.equal(typeof json, 'string');
  assert.match(html, /Simulación con datos sintéticos/);
  assert.match(html, /&lt;Rules &amp; baseline&gt;/);
  assert.match(html, /&lt;late &amp; incomplete&gt;/);
  assert.match(html, /75\.0%/);
  assert.match(html, /30 \/ 40/);
  assert.match(html, /Entrenamiento/);
  assert.match(html, /80 ejemplos/);
  assert.match(html, /Coincidencia semanal/);
  assert.match(html, /&lt;Rules &amp; baseline&gt;.*catalogue/s);
  assert.doesNotMatch(html, /private-owner|private note|secret/);
  const parsed = JSON.parse(json);
  assert.deepEqual(Object.keys(parsed), ['origin', 'status', 'exploratory', 'periods', 'seed', 'ruleVersion', 'examples', 'methods', 'comparisons', 'limitations']);
  assert.deepEqual(Object.keys(parsed.methods[0]), ['name', 'metrics', 'days', 'weeks', 'known', 'novel']);
  assert.deepEqual(Object.keys(parsed.methods[0].days[0]), ['date', 'predicted', 'actual', 'matches', 'omissions', 'reasons']);
  assert.equal(parsed.methods[0].metrics.hitRate.value, 0.75);
  assert.equal(parsed.methods[0].metrics.f1.value, 60 / 76);
  assert.equal(parsed.methods[0].weeks[0].metrics.hitRate.value, 0.75);
  assert.equal(parsed.comparisons[0].f1DeltaPP, -2.5);
  assert.equal(parsed.comparisons[0].coverageDeltaPP, 3);
  assert.equal(parsed.methods[0].known.hitRate.value, 0.75);
  assert.doesNotMatch(json, /private-owner|private note|secret/);
});

test('invalid scalar values are replaced with safe contract defaults', () => {
  const input = fixture();
  input.origin = { ownerId: 'private-owner' };
  input.status = ['secret'];
  input.exploratory = 'yes';
  const { html, json } = renderReport(input);
  const parsed = JSON.parse(json);
  assert.equal(parsed.origin, 'unknown');
  assert.equal(parsed.status, 'unknown');
  assert.equal(parsed.exploratory, false);
  assert.match(html, /Origen no especificado/);
  assert.doesNotMatch(html + json, /private-owner|secret/);
});

test('renderReport labels private origin explicitly and preserves precomputed metric values', () => {
  const input = fixture();
  input.origin = 'private';
  input.methods[0].metrics.hitRate.value = null;
  input.methods[0].metrics.hitRate.numerator = 0;
  const { html, json } = renderReport(input);
  assert.match(html, /Experimento con datos privados/);
  assert.equal(JSON.parse(json).methods[0].metrics.hitRate.value, null);
  assert.equal(JSON.parse(json).methods[0].metrics.hitRate.numerator, 0);
});


test('renderReport shows the escaped decision verdict and keeps only its safe fields', () => {
  const input = fixture();
  input.decision = { bestReference: 'weekday-frequency', f1DeltaPP: 13.25, unstable: true, violations: 0, verdict: 'Sin mejora demostrada <inestable>', ownerId: 'private-owner' };
  const { html, json } = renderReport(input);
  assert.match(html, /Sin mejora demostrada &lt;inestable&gt;/);
  assert.match(html, /weekday-frequency/);
  assert.match(html, /13\.3 pp/);
  assert.match(html, /[Ii]nestable/);
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed.decision, { bestReference: 'weekday-frequency', f1DeltaPP: 13.25, unstable: true, violations: 0, verdict: 'Sin mejora demostrada <inestable>' });
  assert.doesNotMatch(json, /private-owner/);
});
