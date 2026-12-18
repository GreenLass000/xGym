import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitNetwork, scoreCandidates, lossAndGradient, NETWORK_CONFIG } from '../experiments/planning/network.js';

const X = Array.from({ length: 40 }, (_, i) => [i % 2, i % 2 ? 'row' : 'press', i % 3 ? null : 0]);
const y = X.map(row => row[0]);

// Synthetic weekly habit: squat on Mondays and row on Thursdays. The union of two
// day-and-movement conjunctions is not linearly separable, so it needs the hidden layer.
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], MOVES = ['squat', 'row', 'press'];
function habit(weeks) {
  const rows = [], labels = [];
  for (let week = 0; week < weeks; week++) for (const [d, day] of DAYS.entries()) for (const move of MOVES) {
    rows.push([day, move, (week * 7 + d) % 5, d % 3 ? week % 4 : null]);
    labels.push(Number((day === 'mon' && move === 'squat') || (day === 'thu' && move === 'row')));
  }
  return { rows, labels };
}
function auc(scores, labels) {
  let wins = 0, pairs = 0;
  for (let i = 0; i < scores.length; i++) if (labels[i] === 1) for (let j = 0; j < scores.length; j++) if (labels[j] === 0) {
    pairs++;
    wins += scores[i] > scores[j] ? 1 : scores[i] === scores[j] ? 0.5 : 0;
  }
  return wins / pairs;
}
/** Class-weighted mean cross-entropy of clipped scores, without L2. */
function weightedLoss(scores, labels, positiveWeight) {
  const clipped = scores.map(score => Math.min(1 - 1e-7, Math.max(1e-7, score)));
  return clipped.reduce((sum, p, i) => sum - (labels[i] ? positiveWeight * Math.log(p) : Math.log(1 - p)), 0) / scores.length;
}
const close = (actual, expected, tolerance = 1e-10) => Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected));

// The seeded generator is part of the reproducibility contract: seed -> initial weights.
function generator(seed) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let x = state; x = Math.imul(x ^ x >>> 15, x | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}

// Mixed fixture for the independent replica: a number with gaps, a category with gaps and a
// number that is never missing. 10 positives and 14 negatives, so the class weight is 1.4.
const MIXED = Array.from({ length: 24 }, (_, i) => [i % 5 === 4 ? null : (i * 7) % 11, i % 6 === 5 ? null : ['squat', 'row', 'press'][i % 3], i % 4]);
const MIXED_LABELS = MIXED.map((_, i) => Number(i % 3 === 0 || i % 8 === 1));
const PRESENT = MIXED.map(row => row[0]).filter(value => value !== null);
const MEAN0 = PRESENT.reduce((a, b) => a + b, 0) / PRESENT.length;
const SD0 = Math.sqrt(PRESENT.reduce((sum, value) => sum + (value - MEAN0) ** 2, 0) / PRESENT.length);
// Encoded inputs: 0 value, 1 missing | 2 press, 3 row, 4 squat, 5 unknown, 6 missing | 7 value, 8 missing.
// Inputs 5 and 8 never fire in MIXED.
const KNOWN = ['press', 'row', 'squat'], DEAD = [5, 8], INPUTS = 9, UNITS = 16;
const encodeMixed = ([a, b, c]) => [
  a === null ? 0 : (a - MEAN0) / SD0, Number(a === null),
  Number(b === 'press'), Number(b === 'row'), Number(b === 'squat'), Number(b !== null && !KNOWN.includes(b)), Number(b === null),
  c === null ? 0 : (c - 1.5) / Math.sqrt(1.25), Number(c === null),
];
const shape = flat => ({ hidden: Array.from({ length: UNITS }, (_, i) => flat.slice(i * INPUTS, (i + 1) * INPUTS)), hiddenBias: flat.slice(UNITS * INPUTS, UNITS * INPUTS + UNITS), output: flat.slice(UNITS * INPUTS + UNITS, UNITS * INPUTS + 2 * UNITS), outputBias: flat.at(-1) });
const flatten = weights => [...weights.hidden.flat(), ...weights.hiddenBias, ...weights.output, weights.outputBias];
/** He initialisation, dead inputs at zero and textbook Adam over a flat parameter vector. */
function replica(epochs, seed = 42) {
  const random = generator(seed), normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const theta = [];
  for (let i = 0; i < UNITS; i++) for (let j = 0; j < INPUTS; j++) { const draw = normal() * Math.sqrt(2 / INPUTS); theta.push(DEAD.includes(j) ? 0 : draw); }
  for (let i = 0; i < UNITS; i++) theta.push(0);
  for (let i = 0; i < UNITS; i++) theta.push(normal() * Math.sqrt(2 / UNITS));
  theta.push(0);
  const data = MIXED.map(encodeMixed), m = theta.map(() => 0), v = theta.map(() => 0), losses = [];
  const evaluate = () => lossAndGradient(shape(theta), data, MIXED_LABELS, { positiveWeight: 14 / 10, l2: 0.0001 });
  for (let t = 1; t <= epochs; t++) {
    const gradient = flatten(evaluate().gradient);
    for (let k = 0; k < theta.length; k++) {
      m[k] = 0.9 * m[k] + (1 - 0.9) * gradient[k];
      v[k] = 0.999 * v[k] + (1 - 0.999) * gradient[k] ** 2;
      theta[k] -= 0.01 * (m[k] / (1 - 0.9 ** t)) / (Math.sqrt(v[k] / (1 - 0.999 ** t)) + 1e-8);
    }
    losses.push(evaluate().loss);
  }
  return { weights: shape(theta), losses };
}
function replicaScore(weights, input) {
  let z = weights.outputBias;
  weights.hidden.forEach((unit, i) => { z += weights.output[i] * Math.max(0, unit.reduce((sum, weight, j) => sum + weight * input[j], weights.hiddenBias[i])); });
  return 1 / (1 + Math.exp(-z));
}

test('backpropagation agrees with finite differences for the single hidden layer', () => {
  const weights = { hidden: [[0.4, -0.3], [0.2, 0.5]], hiddenBias: [1, 0.8], output: [0.7, -0.4], outputBias: 0.1 };
  const rows = [[0.2, -0.1], [0.6, 0.3]];
  const labels = [1, 0];
  const options = { positiveWeight: 2, l2: 0.0001 };
  const analytic = lossAndGradient(weights, rows, labels, options);
  assert.deepEqual(Object.keys(analytic.gradient).sort(), ['hidden', 'hiddenBias', 'output', 'outputBias']);
  // First example: h=[1.11, 0.79], z=0.1+0.777-0.316=0.561.
  // Second example: h=[1.15, 1.07], z=0.1+0.805-0.428=0.477.
  const bce = (2 * Math.log1p(Math.exp(-0.561)) + Math.log1p(Math.exp(0.477))) / 2;
  // Biases are not penalised.
  const penalty = 0.0001 / 2 * (0.4**2 + (-0.3)**2 + 0.2**2 + 0.5**2 + 0.7**2 + (-0.4)**2);
  assert.ok(Math.abs(analytic.loss - (bce + penalty)) < 1e-12);
  for (const [name, index, subindex] of [['hidden', 0, 0], ['hidden', 0, 1], ['hidden', 1, 0], ['hidden', 1, 1], ['hiddenBias', 0], ['hiddenBias', 1], ['output', 0], ['output', 1], ['outputBias']]) {
    const plus = structuredClone(weights), minus = structuredClone(weights);
    const change = (obj, delta) => { if (subindex !== undefined) obj[name][index][subindex] += delta; else if (index !== undefined) obj[name][index] += delta; else obj[name] += delta; };
    change(plus, 1e-5); change(minus, -1e-5);
    const numerical = (lossAndGradient(plus, rows, labels, options).loss - lossAndGradient(minus, rows, labels, options).loss) / 2e-5;
    const actual = subindex !== undefined ? analytic.gradient[name][index][subindex] : index !== undefined ? analytic.gradient[name][index] : analytic.gradient[name];
    assert.ok(Number.isFinite(actual));
    assert.ok(Math.abs(actual - numerical) / Math.max(1e-8, Math.abs(actual), Math.abs(numerical)) < 0.0001);
  }
});

test('backpropagation agrees with finite differences at random points with strong L2 and class weight', () => {
  const random = generator(2026), draw = () => 2 * random() - 1;
  const inputs = 4, units = 3, options = { positiveWeight: 3.7, l2: 0.5 };
  const sizes = [units * inputs, units, units, 1];
  const build = flat => ({ hidden: Array.from({ length: units }, (_, i) => flat.slice(i * inputs, (i + 1) * inputs)), hiddenBias: flat.slice(sizes[0], sizes[0] + units), output: flat.slice(sizes[0] + units, sizes[0] + 2 * units), outputBias: flat.at(-1) });
  let points = 0, active = 0, inactive = 0;
  while (points < 6) {
    const flat = Array.from({ length: sizes.reduce((a, b) => a + b) }, draw);
    const rows = Array.from({ length: 5 }, () => Array.from({ length: inputs }, draw)), labels = [1, 0, 0, 1, 0];
    const weights = build(flat);
    const sums = rows.flatMap(row => weights.hidden.map((unit, i) => unit.reduce((sum, weight, j) => sum + weight * row[j], weights.hiddenBias[i])));
    // Stay away from the ReLU discontinuity (plan 8.4, N2).
    if (sums.some(sum => Math.abs(sum) < 0.01)) continue;
    points++;
    active += sums.filter(sum => sum > 0).length;
    inactive += sums.filter(sum => sum < 0).length;
    const analytic = flatten(lossAndGradient(weights, rows, labels, options).gradient);
    flat.forEach((_, k) => {
      const shifted = delta => lossAndGradient(build(flat.map((value, index) => index === k ? value + delta : value)), rows, labels, options).loss;
      const numerical = (shifted(1e-5) - shifted(-1e-5)) / 2e-5;
      assert.ok(Math.abs(analytic[k] - numerical) / Math.max(1e-8, Math.abs(analytic[k]), Math.abs(numerical)) < 0.0001, `point ${points}, parameter ${k}`);
    });
  }
  assert.ok(active > 10 && inactive > 10);
});

test('beyond the probability clip the loss is constant and its gradient is zero', () => {
  const weights = { hidden: [[0.4, -0.3], [0.2, 0.5]], hiddenBias: [1, 0.8], output: [0.7, -0.4], outputBias: 40 };
  const { loss, gradient } = lossAndGradient(weights, [[0.2, -0.1], [0.6, 0.3]], [0, 1], { positiveWeight: 3, l2: 0 });
  assert.ok(close(loss, -(Math.log(1 - (1 - 1e-7)) + 3 * Math.log(1 - 1e-7)) / 2, 1e-12));
  assert.deepEqual(gradient, { hidden: [[0, 0], [0, 0]], hiddenBias: [0, 0], output: [0, 0], outputBias: 0 });
});

test('a non-finite loss stops with an error', () => {
  const weights = { hidden: [[NaN]], hiddenBias: [0], output: [1], outputBias: 0 };
  assert.throws(() => lossAndGradient(weights, [[1]], [1]), /non-finite/i);
});

test('a non-finite loss during training names the set and the epoch', () => {
  // The column sum overflows, so the training mean and every scaled value are not finite.
  const overflow = Array.from({ length: 20 }, (_, i) => [1e308, i % 2]);
  assert.throws(() => fitNetwork(overflow, overflow.map(row => row[1]), { epochs: 3 }), /non-finite network loss.*training set.*epoch 0/i);
  // Training is finite; the scaled validation value overflows.
  const validation = { X: [[1e308, 'row', 0]], y: [1], score: () => 0.5 };
  assert.throws(() => fitNetwork(X, y, { epochs: 3, validation }), /non-finite network loss.*validation set.*epoch 1/i);
});

test('training is bit-for-bit reproducible with one hidden layer of 16 units', () => {
  const config = { epochs: 50, seed: 42 };
  const a = fitNetwork(X, y, config), b = fitNetwork(X, y, config);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.deepEqual(fitNetwork(X, y, { epochs: 50 }), a);
  assert.notDeepEqual(fitNetwork(X, y, { epochs: 50, seed: 7 }).weights, a.weights);
  assert.equal(a.version, 'planning-network-3');
  assert.deepEqual(Object.keys(a.weights).sort(), ['hidden', 'hiddenBias', 'output', 'outputBias']);
  assert.equal(a.weights.hidden.length, 16);
  // Columns: number + missing, two categories + unknown + missing, number + missing.
  assert.ok(a.weights.hidden.every(unit => unit.length === 8));
  assert.equal(a.weights.hiddenBias.length, 16);
  assert.equal(a.weights.output.length, 16);
  assert.equal(typeof a.weights.outputBias, 'number');
  for (const key of ['status', 'weights', 'normalizer', 'categories', 'types', 'version', 'lossCurve', 'counts', 'seed', 'bestEpoch', 'config']) assert.ok(key in a, key);
  assert.equal(a.status, 'ok');
  assert.equal(a.seed, 42);
  assert.deepEqual(a.counts, { positive: 20, negative: 20 });
  const scores = scoreCandidates(a, [[0, 'press', 0], [1, 'row', null], [1, 'new', null]]);
  assert.equal(scores.length, 3);
  assert.ok(scores.every(Number.isFinite));
  assert.ok(scores[1] > scores[0]);
});

test('weights and losses match an independent He and Adam replica bit for bit', () => {
  for (const [epochs, seed] of [[1, 42], [25, 42], [12, 7]]) {
    const model = fitNetwork(MIXED, MIXED_LABELS, { epochs, seed }), expected = replica(epochs, seed);
    assert.deepEqual(model.weights, expected.weights, `epochs ${epochs}, seed ${seed}`);
    assert.deepEqual(model.lossCurve.map(entry => entry.loss), expected.losses);
    assert.equal(model.config.positiveWeight, 14 / 10);
  }
});

test('encoding uses the training mean, population deviation, a missing flag and a separate unknown bucket', () => {
  const model = fitNetwork(MIXED, MIXED_LABELS, { epochs: 25 });
  assert.deepEqual(model.types, ['number', 'string', 'number']);
  assert.deepEqual(model.categories, [null, KNOWN, null]);
  assert.deepEqual(model.normalizer, [{ mean: MEAN0, divisor: SD0 }, null, { mean: 1.5, divisor: Math.sqrt(1.25) }]);
  assert.ok(close(MEAN0, 92 / 20, 1e-15));
  const probes = [[null, 'row', 2], [3, 'burpee', 1], [3, null, 1], [3, 'squat', null], [10, 'press', 0]];
  const scores = scoreCandidates(model, probes), { weights } = replica(25);
  probes.forEach((probe, i) => assert.ok(close(scores[i], replicaScore(weights, encodeMixed(probe)), 1e-12), `probe ${i}`));
  // An unknown category is not a missing one.
  assert.notEqual(scores[1], scores[2]);
});

test('inputs that never fire in training carry no random weight', () => {
  for (const seed of [42, 7, 1]) {
    const model = fitNetwork(MIXED, MIXED_LABELS, { epochs: 100, seed });
    for (const unit of model.weights.hidden) unit.forEach((weight, j) => assert.equal(weight === 0, DEAD.includes(j), `seed ${seed}, input ${j}`));
    // Two different unseen movements with the same remaining features.
    assert.deepEqual(scoreCandidates(model, [[3, 'burpee', 1]]), scoreCandidates(model, [[3, 'kettlebell swing', 1]]));
    // A missing flag never seen in training adds nothing to the neutral (mean) value.
    assert.deepEqual(scoreCandidates(model, [[3, 'row', null]]), scoreCandidates(model, [[3, 'row', 1.5]]));
  }
});

test('default training converges on a separable synthetic habit', () => {
  const { rows, labels } = habit(12);
  const model = fitNetwork(rows, labels);
  assert.equal(model.lossCurve.length, NETWORK_CONFIG.epochs);
  assert.equal(model.bestEpoch, NETWORK_CONFIG.epochs);
  assert.ok(model.lossCurve.at(-1).loss < model.lossCurve[0].loss / 10);
  assert.ok(auc(scoreCandidates(model, rows), labels) >= 0.99);
  const later = habit(1);
  assert.ok(auc(scoreCandidates(model, later.rows), later.labels) >= 0.99);
});

test('training constants are named and traced in the model', () => {
  assert.deepEqual(NETWORK_CONFIG, { hiddenUnits: 16, seed: 42, optimizer: 'adam-full-batch', learningRate: 0.01, beta1: 0.9, beta2: 0.999, adamEpsilon: 1e-8, l2: 0.0001, probabilityClip: 1e-7, epochs: 400, maxEpochs: 2000, minEpochs: 50, patience: 30 });
  assert.ok(Object.isFrozen(NETWORK_CONFIG));
  const traced = { hiddenUnits: 16, optimizer: 'adam-full-batch', learningRate: 0.01, beta1: 0.9, beta2: 0.999, adamEpsilon: 1e-8, l2: 0.0001, probabilityClip: 1e-7, positiveWeight: 1 };
  assert.deepEqual(fitNetwork(X, y, { epochs: 3 }).config, { ...traced, epochs: 3, minEpochs: null, patience: null, selection: 'fixed-epochs' });
  const validation = { X: X.slice(0, 4), score: () => 0.5 };
  assert.deepEqual(fitNetwork(X, y, { epochs: 3, validation }).config, { ...traced, epochs: 3, minEpochs: 50, patience: 30, selection: 'validation-f1-then-training-loss' });
  assert.deepEqual(fitNetwork(X, y, { epochs: 3, validation: { ...validation, y: [0, 1, null, 1] } }).config, { ...traced, epochs: 3, minEpochs: 50, patience: 30, selection: 'validation-f1-then-validation-loss' });
  const skewed = habit(12);
  assert.equal(fitNetwork(skewed.rows, skewed.labels, { epochs: 1 }).config.positiveWeight, 228 / 24);
});

test('epochs accepts the wider range and rejects values outside it', () => {
  assert.equal(fitNetwork(X, y, { epochs: 51 }).lossCurve.length, 51);
  for (const epochs of [0, 1.5, NETWORK_CONFIG.maxEpochs + 1]) assert.throws(() => fitNetwork(X, y, { epochs }), RangeError);
});

test('training statistics and unknown categories are derived only from training rows', () => {
  const model = fitNetwork(X, y, { epochs: 1 });
  assert.equal(model.normalizer[0].mean, 0.5);
  assert.deepEqual(model.categories[1], ['press', 'row']);
  assert.deepEqual(scoreCandidates(model, [[null, 'unseen', null]]), scoreCandidates(model, [[null, 'another unseen', null]]));
});

test('a higher validation F1 wins over any loss, patience needs consecutive misses and fixed retraining skips validation', () => {
  const seen = [], peaks = new Map([[60, 0.5], [84, 0.6], [108, 0.7]]);
  const validation = { X: [[0, 'press', null], [1, 'row', 0]], y: [0, 1], score: (scores, epoch) => { seen.push([scores.length, epoch]); return peaks.get(epoch) ?? (epoch < 60 ? 0.2 : 0.1); } };
  const selected = fitNetwork(X, y, { validation });
  // 23 misses after each of the first two peaks never add up to the patience of 30.
  assert.equal(selected.bestEpoch, 108);
  assert.equal(selected.lossCurve.length, 108 + NETWORK_CONFIG.patience);
  assert.deepEqual(seen, selected.lossCurve.map(entry => [2, entry.epoch]));
  assert.deepEqual(selected.lossCurve.map(entry => entry.epoch), Array.from({ length: selected.lossCurve.length }, (_, i) => i + 1));
  assert.ok(selected.lossCurve.every(entry => Number.isFinite(entry.loss) && Number.isFinite(entry.validationLoss)));
  assert.deepEqual(selected.lossCurve.map(entry => entry.validationF1), selected.lossCurve.map(entry => peaks.get(entry.epoch) ?? (entry.epoch < 60 ? 0.2 : 0.1)));
  const fixed = fitNetwork(X, y, { epochs: selected.bestEpoch });
  assert.equal(fixed.bestEpoch, 108);
  assert.equal(fixed.lossCurve.length, 108);
  assert.deepEqual(fixed.lossCurve, selected.lossCurve.slice(0, 108).map(({ epoch, loss }) => ({ epoch, loss })));
  assert.deepEqual(selected.weights, fixed.weights);
  assert.deepEqual(selected.normalizer, fixed.normalizer);
  assert.deepEqual(scoreCandidates(selected, X), scoreCandidates(fixed, X));
});

test('an F1 peak before minEpochs is recorded but neither selected nor counted for patience', () => {
  const validation = { X: [[0, 'press', null], [1, 'row', 0]], y: [0, 1], score: (_scores, epoch) => epoch === 3 ? 0.9 : epoch === 70 ? 0.4 : 0.2 };
  const selected = fitNetwork(X, y, { validation });
  assert.equal(selected.lossCurve[2].validationF1, 0.9);
  assert.ok(Number.isFinite(selected.lossCurve[2].validationLoss));
  assert.equal(selected.bestEpoch, 70);
  assert.equal(selected.lossCurve.length, 70 + NETWORK_CONFIG.patience);
  assert.deepEqual(fitNetwork(X, y, { epochs: selected.bestEpoch }).weights, selected.weights);
  // Without the later peak the first candidate is epoch minEpochs or a later tie-break winner.
  const early = fitNetwork(X, y, { validation: { ...validation, score: (_scores, epoch) => epoch === 3 ? 0.9 : 0.2 } });
  assert.ok(early.bestEpoch >= NETWORK_CONFIG.minEpochs);
  assert.deepEqual(fitNetwork(X, y, { epochs: early.bestEpoch }).weights, early.weights);
  // Runs shorter than minEpochs can only select their last epoch.
  for (const epochs of [1, 2, 3, 49]) {
    const short = fitNetwork(X, y, { epochs, validation: { ...validation, score: (_scores, epoch) => epoch === 1 ? 0.9 : 0.2 } });
    assert.equal(short.bestEpoch, epochs);
    assert.equal(short.lossCurve.length, epochs);
    assert.deepEqual(short.weights, fitNetwork(X, y, { epochs }).weights);
  }
});

test('a complete tie of F1 and loss keeps the first candidate epoch', () => {
  // The scaled validation value is so large that its probability stays beyond the clip,
  // so the validation loss is the same number at every epoch.
  const validation = { X: [[1e9, 'row', 0]], y: [1], score: () => 0.5 };
  const model = fitNetwork(X, y, { validation });
  const losses = model.lossCurve.map(entry => entry.validationLoss);
  assert.ok(losses.slice(NETWORK_CONFIG.minEpochs - 1).every(loss => loss === losses.at(-1)));
  assert.equal(model.bestEpoch, NETWORK_CONFIG.minEpochs);
  assert.equal(model.lossCurve.length, NETWORK_CONFIG.minEpochs + NETWORK_CONFIG.patience);
});

test('a flat validation F1 is settled by the labelled validation loss instead of an early epoch', () => {
  const train = habit(12), held = habit(4);
  const labels = held.labels.map((label, i) => i % 10 === 9 ? null : label);
  const model = fitNetwork(train.rows, train.labels, { validation: { X: held.rows, y: labels, score: () => 0.5 } });
  const losses = model.lossCurve.map(entry => entry.validationLoss);
  assert.ok(losses.every(Number.isFinite));
  assert.ok(model.lossCurve.every(entry => entry.validationF1 === 0.5));
  assert.ok(model.bestEpoch > 50, `bestEpoch ${model.bestEpoch}`);
  assert.equal(losses[model.bestEpoch - 1], Math.min(...losses));
  assert.ok(losses[model.bestEpoch - 1] < losses[0] / 10);
  const heldLabels = held.labels;
  assert.ok(auc(scoreCandidates(model, held.rows), heldLabels) >= 0.99);
  // Rows without a label reach score() but never the validation loss.
  const altered = held.rows.map((row, i) => labels[i] === null ? ['sun', 'press', 99, 99] : row);
  const other = fitNetwork(train.rows, train.labels, { validation: { X: altered, y: labels, score: () => 0.5 } });
  assert.deepEqual(other.lossCurve, model.lossCurve);
  assert.deepEqual(other.weights, model.weights);
  // The selected epoch can be replayed without validation.
  assert.deepEqual(fitNetwork(train.rows, train.labels, { epochs: model.bestEpoch }).weights, model.weights);
});

test('without validation labels a flat F1 is settled by the training loss', () => {
  const train = habit(12), held = habit(4);
  const model = fitNetwork(train.rows, train.labels, { epochs: 120, validation: { X: held.rows, score: () => 0.5 } });
  const losses = model.lossCurve.map(entry => entry.loss);
  assert.ok(model.lossCurve.every(entry => !('validationLoss' in entry)));
  assert.ok(model.bestEpoch > 50, `bestEpoch ${model.bestEpoch}`);
  assert.equal(losses[model.bestEpoch - 1], Math.min(...losses));
});

test('patience counts epochs without improvement of F1 and then of the weighted validation loss without L2', () => {
  const train = habit(12), held = habit(4);
  // Contradictory validation labels: fitting the training habit makes this loss worse.
  const inverted = held.labels.map(label => 1 - label);
  const model = fitNetwork(train.rows, train.labels, { validation: { X: held.rows, y: inverted, score: () => 0.5 } });
  const losses = model.lossCurve.map(entry => entry.validationLoss);
  assert.ok(model.lossCurve.length < NETWORK_CONFIG.epochs);
  assert.equal(model.lossCurve.length, model.bestEpoch + NETWORK_CONFIG.patience);
  assert.ok(model.bestEpoch >= NETWORK_CONFIG.minEpochs);
  assert.equal(losses[model.bestEpoch - 1], Math.min(...losses.slice(NETWORK_CONFIG.minEpochs - 1)));
  assert.equal(model.config.positiveWeight, 9.5);
  const expected = weightedLoss(scoreCandidates(model, held.rows), inverted, 9.5);
  assert.ok(close(losses[model.bestEpoch - 1], expected), `${losses[model.bestEpoch - 1]} vs ${expected}`);
  assert.deepEqual(fitNetwork(train.rows, train.labels, { epochs: model.bestEpoch }).weights, model.weights);
});

test('validation input is checked before training', () => {
  const base = { X: X.slice(0, 3), score: () => 0.5 };
  assert.throws(() => fitNetwork(X, y, { validation: { X: [], score: () => 0.5 } }), TypeError);
  assert.throws(() => fitNetwork(X, y, { validation: { X: base.X } }), TypeError);
  assert.throws(() => fitNetwork(X, y, { validation: { ...base, y: [0, 1] } }), /validation\.y/);
  assert.throws(() => fitNetwork(X, y, { validation: { ...base, y: [0, 1, 2] } }), /validation\.y/);
  assert.throws(() => fitNetwork(X, y, { validation: { ...base, y: [null, null, null] } }), /validation\.y/);
  for (const present of [0, '', null, false, { length: 3 }]) assert.throws(() => fitNetwork(X, y, { epochs: 2, validation: { ...base, y: present } }), /validation\.y/);
  assert.equal(fitNetwork(X, y, { epochs: 2, validation: { ...base, y: undefined } }).config.selection, 'validation-f1-then-training-loss');
  assert.throws(() => fitNetwork(X, y, { epochs: 2, validation: { ...base, score: () => 1.5 } }), /F1/);
});

test('configuration is checked even when the data are insufficient', () => {
  const few = [[0], [1]], labels = [1, 0], validation = { X: few, score: () => 0.5 };
  assert.throws(() => fitNetwork(few, labels, { epochs: 0 }), RangeError);
  assert.throws(() => fitNetwork(few, labels, { seed: 1.5 }), RangeError);
  assert.throws(() => fitNetwork(few, labels, { validation: { X: [] , score: () => 0.5 } }), TypeError);
  assert.throws(() => fitNetwork(few, labels, { validation: { X: few } }), TypeError);
  assert.throws(() => fitNetwork(few, labels, { validation: { ...validation, y: [0] } }), /validation\.y/);
  assert.throws(() => fitNetwork(few, labels, { validation: { ...validation, y: 0 } }), /validation\.y/);
  assert.deepEqual(fitNetwork(few, labels, { epochs: 5, seed: 7, validation: { ...validation, y: [1, null] } }), { status: 'insufficient-data', counts: { positive: 1, negative: 1 }, version: 'planning-network-3' });
});

test('insufficient classes return counts without training', () => {
  const result = fitNetwork([[0], [1]], [1, 0]);
  assert.equal(result.status, 'insufficient-data');
  assert.deepEqual(result.counts, { positive: 1, negative: 1 });
  const nine = Array.from({ length: 30 }, (_, i) => [i]);
  assert.deepEqual(fitNetwork(nine, nine.map((_, i) => Number(i < 9))).counts, { positive: 9, negative: 21 });
});

test('an entirely missing training column accepts an unseen category without refitting', () => {
  const training = Array.from({ length: 20 }, (_, i) => [i % 2, null]);
  const model = fitNetwork(training, training.map(row => row[0]), { epochs: 2 });
  const before = structuredClone(model);
  assert.deepEqual(scoreCandidates(model, [[1, 'cable']]), scoreCandidates(model, [[1, null]]));
  assert.deepEqual(model, before);
});

test('sparse labels are rejected before training', () => {
  const sparse = [...y];
  delete sparse[3];
  assert.throws(() => fitNetwork(X, sparse), /binary label/);
});

test('scoring rejects incompatible model versions before evaluating weights', () => {
  const model = fitNetwork(X, y, { epochs: 1 });
  assert.equal(scoreCandidates(model, [[1, 'row', null]]).length, 1);
  model.version = 'planning-network-2';
  delete model.weights.hidden;
  assert.throws(() => scoreCandidates(model, [[1, 'row', null]]), /incompatible.*version/i);
});
