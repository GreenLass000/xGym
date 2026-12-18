/**
 * Experimental, local binary ranker. X is a rectangular array of rows containing
 * finite numbers, strings or null. A column has one non-null type; an all-null
 * training column has a neutral encoding for any later value. y contains dense
 * binary labels aligned with X.
 *
 * The network has one hidden layer of 16 ReLU units and a sigmoid output. It is
 * trained with full-batch Adam on class-weighted binary cross-entropy plus L2 on
 * the weights (not the biases). Every constant is named in NETWORK_CONFIG and the
 * values used by a run are traced in model.config. Probabilities are clipped to
 * [1e-7, 1 - 1e-7] in the loss; beyond the clip the loss is constant, so those
 * rows contribute a zero gradient and a saturated mistake is not corrected.
 * Hidden weights of inputs that are zero in every training row (an unknown
 * category bucket, a missing flag never seen, a constant number) start at zero
 * and stay there, so such inputs cannot shift a later score at random.
 *
 * fitNetwork(X, y, {seed=42, epochs=400, validation}) returns status, weights,
 * normalizer, categories, types, version, lossCurve, counts, seed, bestEpoch and
 * config. epochs is an integer in 1..2000. The configuration is checked first;
 * then at least ten examples of each class are required, otherwise status is
 * 'insufficient-data' and counts are returned.
 *
 * With validation, {X, score(scores, epoch), y?} must calculate global ranking F1
 * externally, using only the chronological validation set. F1 is discrete and is
 * often flat, so epochs are compared by (higher F1; on equal F1, lower loss; on a
 * complete tie, the earlier epoch). The loss of that tie-break is the
 * class-weighted cross-entropy, without L2, of the validation rows labelled in
 * validation.y (an array of 0, 1, or null for rows that cannot be evaluated,
 * aligned with validation.X); when validation.y is undefined it is the training
 * loss. Epochs before min(50, epochs) are scored and recorded but cannot be
 * selected and do not count for patience: an F1 peak of barely trained weights
 * is chance. From then on the best epoch is kept and training stops after 30
 * consecutive epochs without improvement of that pair. lossCurve holds, per
 * epoch, the training loss and, with validation, validationF1 and validationLoss.
 * Without validation, epochs fixes the training duration; call again on
 * training + validation with epochs: model.bestEpoch to retrain.
 * A non-finite loss stops with an error naming the set and the epoch (epoch 0 is
 * the evaluation before the first step).
 *
 * scoreCandidates(model, X) returns finite scores in input order. Unknown string
 * categories have their own bucket; null numeric values get a missing indicator.
 * F1 sufficiency for validation/test and temporal partitioning are the caller's
 * responsibility. Scores are rankings, not personal success probabilities.
 */
const VERSION = 'planning-network-3';
/**
 * epochs is the default limit, maxEpochs the largest accepted value and minEpochs
 * the first epoch that validation may select.
 */
export const NETWORK_CONFIG = Object.freeze({ hiddenUnits: 16, seed: 42, optimizer: 'adam-full-batch', learningRate: 0.01, beta1: 0.9, beta2: 0.999, adamEpsilon: 1e-8, l2: 0.0001, probabilityClip: 1e-7, epochs: 400, maxEpochs: 2000, minEpochs: 50, patience: 30 });
const EPS = NETWORK_CONFIG.probabilityClip;
const NON_FINITE_LOSS = 'Non-finite network loss';

function checkMatrix(X, width) {
  if (!Array.isArray(X)) throw new TypeError('X must be an array');
  const n = width ?? (X[0]?.length ?? 0);
  for (const row of X) {
    if (!Array.isArray(row) || row.length !== n) throw new TypeError('X must be rectangular');
    for (const value of row) if (value !== null && typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) throw new TypeError('Features must be finite numbers, strings or null');
  }
  return n;
}

function learnTransform(X, width) {
  const normalizer = Array(width).fill(null), categories = Array(width).fill(null), types = [];
  for (let j = 0; j < width; j++) {
    const values = X.map(row => row[j]).filter(value => value !== null);
    const type = values.length ? typeof values[0] : 'unknown';
    if (values.some(value => typeof value !== type)) throw new TypeError('A column cannot mix numbers and strings');
    types.push(type);
    if (type === 'string') categories[j] = [...new Set(values)].sort();
    else if (type === 'number') {
      const mean = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
      const deviation = values.length ? Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length) : 0;
      normalizer[j] = { mean, divisor: deviation || 1 };
    }
  }
  return { normalizer, categories, types };
}

function transform(X, model) {
  checkMatrix(X, model.types.length);
  return X.map(row => {
    const output = [];
    row.forEach((value, j) => {
      if (model.types[j] === 'unknown') {
        output.push(0, 1);
      } else if (value !== null && typeof value !== model.types[j]) {
        throw new TypeError('Feature type differs from training');
      } else if (model.types[j] === 'number') {
        const { mean, divisor } = model.normalizer[j];
        output.push(value === null ? 0 : (value - mean) / divisor, value === null ? 1 : 0);
      } else {
        const known = model.categories[j];
        for (const category of known) output.push(value === category ? 1 : 0);
        output.push(value !== null && !known.includes(value) ? 1 : 0, value === null ? 1 : 0);
      }
    });
    return output;
  });
}

function randomGenerator(seed) {
  let state = seed >>> 0;
  return () => { state = (state + 0x6d2b79f5) >>> 0; let x = state; x = Math.imul(x ^ x >>> 15, x | 1); x ^= x + Math.imul(x ^ x >>> 7, x | 61); return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}
/** He-scaled normal weights and zero biases. */
function initialize(inputs, seed) {
  const units = NETWORK_CONFIG.hiddenUnits, random = randomGenerator(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const vector = size => Array.from({ length: size }, () => normal() * Math.sqrt(2 / size));
  return { hidden: Array.from({ length: units }, () => vector(inputs)), hiddenBias: Array(units).fill(0), output: vector(units), outputBias: 0 };
}
/** Same nested shape as the weights, filled with zeros. */
function zerosLike(value) {
  if (typeof value === 'number') return 0;
  return Array.isArray(value) ? value.map(zerosLike) : Object.fromEntries(Object.entries(value).map(([name, part]) => [name, zerosLike(part)]));
}
function forward(weights, row) {
  const activations = weights.hidden.map((unit, i) => {
    let value = weights.hiddenBias[i];
    for (let j = 0; j < unit.length; j++) value += unit[j] * row[j];
    return Math.max(0, value);
  });
  let z = weights.outputBias;
  for (let i = 0; i < weights.output.length; i++) z += weights.output[i] * activations[i];
  const probability = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
  return { activations, probability };
}

/** Weighted mean BCE plus L2 on weights, and its full-batch gradient; the loss may be non-finite. */
function evaluate(weights, X, y, { positiveWeight = 1, l2 = NETWORK_CONFIG.l2 } = {}) {
  const gradient = zerosLike(weights);
  let loss = 0;
  for (let k = 0; k < X.length; k++) {
    const row = X[k], { activations, probability } = forward(weights, row);
    const p = Math.min(1 - EPS, Math.max(EPS, probability));
    const classWeight = y[k] === 1 ? positiveWeight : 1;
    loss -= classWeight * (y[k] * Math.log(p) + (1 - y[k]) * Math.log(1 - p)) / X.length;
    // The clipped loss is locally constant beyond its bounds.
    const delta = probability <= EPS || probability >= 1 - EPS ? 0 : classWeight * (probability - y[k]) / X.length;
    gradient.outputBias += delta;
    for (let i = 0; i < activations.length; i++) {
      gradient.output[i] += delta * activations[i];
      if (activations[i] <= 0) continue;
      const hiddenDelta = delta * weights.output[i];
      gradient.hiddenBias[i] += hiddenDelta;
      for (let j = 0; j < row.length; j++) gradient.hidden[i][j] += hiddenDelta * row[j];
    }
  }
  for (let i = 0; i < weights.output.length; i++) {
    loss += l2 * weights.output[i] ** 2 / 2;
    gradient.output[i] += l2 * weights.output[i];
    for (let j = 0; j < weights.hidden[i].length; j++) {
      loss += l2 * weights.hidden[i][j] ** 2 / 2;
      gradient.hidden[i][j] += l2 * weights.hidden[i][j];
    }
  }
  return { loss, gradient };
}

/** Weighted mean BCE plus L2 on weights, and its full-batch gradient. Throws on a non-finite loss. */
export function lossAndGradient(weights, X, y, options) {
  const result = evaluate(weights, X, y, options);
  if (!Number.isFinite(result.loss)) throw new Error(NON_FINITE_LOSS);
  return result;
}

/** One bias-corrected Adam step in place; first and second mirror the weights. */
function adamStep(weights, gradient, first, second, step) {
  const { learningRate, beta1, beta2, adamEpsilon } = NETWORK_CONFIG;
  for (const key of Object.keys(weights)) {
    if (typeof weights[key] !== 'number') { adamStep(weights[key], gradient[key], first[key], second[key], step); continue; }
    first[key] = beta1 * first[key] + (1 - beta1) * gradient[key];
    second[key] = beta2 * second[key] + (1 - beta2) * gradient[key] ** 2;
    weights[key] -= learningRate * (first[key] / (1 - beta1 ** step)) / (Math.sqrt(second[key] / (1 - beta2 ** step)) + adamEpsilon);
  }
}

export function fitNetwork(X, y, config = {}) {
  const width = checkMatrix(X);
  if (!Array.isArray(y) || y.length !== X.length || Array.from(y).some(label => label !== 0 && label !== 1)) throw new TypeError('y must contain one binary label per row');
  const { hiddenUnits, optimizer, learningRate, beta1, beta2, adamEpsilon, l2, probabilityClip, maxEpochs, minEpochs, patience } = NETWORK_CONFIG;
  const epochs = config.epochs ?? NETWORK_CONFIG.epochs, seed = config.seed ?? NETWORK_CONFIG.seed, validation = config.validation;
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > maxEpochs || !Number.isInteger(seed)) throw new RangeError(`epochs must be 1..${maxEpochs} and seed an integer`);
  if (validation && (typeof validation.score !== 'function' || !Array.isArray(validation.X) || !validation.X.length)) throw new TypeError('validation needs nonempty X and a score function');
  const heldLabels = validation?.y;
  if (heldLabels !== undefined && (!Array.isArray(heldLabels) || heldLabels.length !== validation.X.length || Array.from(heldLabels).some(label => label !== 0 && label !== 1 && label !== null) || heldLabels.every(label => label === null))) throw new TypeError('validation.y must be an array aligned with validation.X, hold 0, 1 or null and label at least one row');
  const counts = { positive: y.filter(label => label === 1).length, negative: y.filter(label => label === 0).length };
  if (counts.positive < 10 || counts.negative < 10) return { status: 'insufficient-data', counts, version: VERSION };
  if (!width) throw new TypeError('X must have at least one column');
  const options = { positiveWeight: counts.negative / counts.positive };
  const selection = !validation ? 'fixed-epochs' : heldLabels ? 'validation-f1-then-validation-loss' : 'validation-f1-then-training-loss';
  const model = { status: 'ok', version: VERSION, counts, seed, config: { hiddenUnits, optimizer, learningRate, beta1, beta2, adamEpsilon, l2, probabilityClip, ...options, epochs, minEpochs: validation ? minEpochs : null, patience: validation ? patience : null, selection }, ...learnTransform(X, width), lossCurve: [] };
  const rows = transform(X, model), validationRows = validation ? transform(validation.X, model) : null;
  const held = heldLabels && { rows: validationRows.filter((_, i) => heldLabels[i] !== null), labels: heldLabels.filter(label => label !== null) };
  const weights = initialize(rows[0].length, seed), first = zerosLike(weights), second = zerosLike(weights);
  // An input that is zero in every training row has a zero gradient, so its weight would keep its random start.
  for (let j = 0; j < rows[0].length; j++) if (rows.every(row => row[j] === 0)) for (const unit of weights.hidden) unit[j] = 0;
  const measure = (set, epoch, data, labels, settings) => {
    const result = evaluate(weights, data, labels, settings);
    if (!Number.isFinite(result.loss)) throw new Error(`${NON_FINITE_LOSS} on the ${set} set at epoch ${epoch}`);
    return result;
  };
  const firstCandidate = Math.min(minEpochs, epochs);
  let best = null, misses = 0;
  let evaluation = measure('training', 0, rows, y, options);
  for (let epoch = 1; epoch <= epochs; epoch++) {
    adamStep(weights, evaluation.gradient, first, second, epoch);
    evaluation = measure('training', epoch, rows, y, options);
    const entry = { epoch, loss: evaluation.loss };
    model.lossCurve.push(entry);
    if (!validation) continue;
    const validationLoss = held ? measure('validation', epoch, held.rows, held.labels, { ...options, l2: 0 }).loss : undefined;
    const f1 = validation.score(validationRows.map(row => forward(weights, row).probability), epoch);
    if (!Number.isFinite(f1) || f1 < 0 || f1 > 1) throw new Error('Validation score must be a finite F1 between 0 and 1');
    entry.validationF1 = f1;
    if (held) entry.validationLoss = validationLoss;
    // Barely trained weights are recorded but can neither be selected nor use up patience.
    if (epoch < firstCandidate) continue;
    // F1 first; a tie is settled by the validation loss, or the training loss without labels; then the earlier epoch.
    const tieLoss = validationLoss ?? entry.loss;
    if (!best || f1 > best.f1 || (f1 === best.f1 && tieLoss < best.tieLoss)) { best = { epoch, f1, tieLoss, weights: structuredClone(weights) }; misses = 0; }
    else if (++misses >= patience) break;
  }
  model.weights = best?.weights ?? weights;
  model.bestEpoch = best?.epoch ?? epochs;
  return model;
}

export function scoreCandidates(model, X) {
  if (model?.status !== 'ok') throw new TypeError('A trained model is required');
  if (model.version !== VERSION) throw new TypeError('Incompatible network model version');
  return transform(X, model).map(row => {
    const score = forward(model.weights, row).probability;
    if (!Number.isFinite(score)) throw new Error('Non-finite network score');
    return score;
  });
}
