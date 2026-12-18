const keyOf = ({ date, exerciseId, variant = '' }) => `${date}\u0000${exerciseId}\u0000${variant}`;
const exerciseKeyOf = ({ exerciseId }) => exerciseId;
const ratio = (numerator, denominator) => denominator === 0 ? null : numerator / denominator;

function uniquePairs(pairs) {
  const seen = new Set();
  return pairs.filter(pair => {
    const key = keyOf(pair);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function countsByExercise(pairs) {
  const counts = new Map();
  for (const pair of pairs) {
    const key = exerciseKeyOf(pair);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Evaluate one reserved week using only explicitly evaluable dates. */
export function evaluateWeek(predictions, actuals, coverage, fixed = []) {
  const fixedDates = new Set(fixed.map(item => typeof item === 'string' ? item : item.date));
  const exclusions = { fixed: 0, unevaluable: 0, missingCoverage: 0, reasons: {} };
  for (const day of coverage) {
    if (fixedDates.has(day.date)) exclusions.fixed++;
    else if (!day.evaluable) {
      exclusions.unevaluable++;
      const reason = day.reason || 'UNSPECIFIED';
      exclusions.reasons[reason] = (exclusions.reasons[reason] ?? 0) + 1;
    }
  }

  const evaluableDates = new Set(coverage
    .filter(day => day.evaluable && !fixedDates.has(day.date))
    .map(day => day.date));
  const coveredDates = new Set(coverage.map(day => day.date));
  const eligible = pairs => uniquePairs(pairs).filter(pair => {
    if (fixedDates.has(pair.date)) return false;
    if (!coveredDates.has(pair.date)) {
      exclusions.missingCoverage++;
      return false;
    }
    return evaluableDates.has(pair.date);
  });
  const proposed = eligible(predictions);
  const performed = eligible(actuals);
  const actualKeys = new Set(performed.map(keyOf));
  const matches = proposed.reduce((count, pair) => count + Number(actualKeys.has(keyOf(pair))), 0);

  const proposedByExercise = countsByExercise(proposed);
  const actualByExercise = countsByExercise(performed);
  let weeklyMatches = 0;
  for (const [key, count] of proposedByExercise) weeklyMatches += Math.min(count, actualByExercise.get(key) ?? 0);
  const unavailableByDate = new Map(coverage.map(day => [day.date, new Set(day.unavailableExerciseIds ?? [])]));
  const unavailableActuals = performed.filter(pair => unavailableByDate.get(pair.date)?.has(pair.exerciseId)).length;

  const hitRate = { numerator: matches, denominator: proposed.length, value: ratio(matches, proposed.length) };
  const actualCoverage = { numerator: matches, denominator: performed.length, value: ratio(matches, performed.length) };
  const f1Value = hitRate.value === null && actualCoverage.value === null
    ? null
    : hitRate.value === null || actualCoverage.value === null
      ? 0
      : ratio(2 * matches, proposed.length + performed.length);

  return {
    counts: { matches, recommendations: proposed.length, actuals: performed.length, unavailableActuals, evaluableDays: evaluableDates.size, reservedDays: coverage.length },
    hitRate,
    coverage: actualCoverage,
    f1: { numerator: 2 * matches, denominator: proposed.length + performed.length, value: f1Value },
    weeklyMatches,
    exclusions,
  };
}

/** Pool raw numerators and denominators before deriving global percentages. */
export function aggregateMetrics(weeks) {
  const counts = weeks.reduce((sum, week) => ({
    matches: sum.matches + week.counts.matches,
    recommendations: sum.recommendations + week.counts.recommendations,
    actuals: sum.actuals + week.counts.actuals,
    unavailableActuals: sum.unavailableActuals + (week.counts.unavailableActuals ?? 0),
    evaluableDays: sum.evaluableDays + week.counts.evaluableDays,
    reservedDays: sum.reservedDays + week.counts.reservedDays,
  }), { matches: 0, recommendations: 0, actuals: 0, unavailableActuals: 0, evaluableDays: 0, reservedDays: 0 });
  const exclusions = weeks.reduce((sum, week) => {
    sum.fixed += week.exclusions.fixed;
    sum.unevaluable += week.exclusions.unevaluable;
    sum.missingCoverage += week.exclusions.missingCoverage;
    for (const [reason, count] of Object.entries(week.exclusions.reasons)) {
      sum.reasons[reason] = (sum.reasons[reason] ?? 0) + count;
    }
    return sum;
  }, { fixed: 0, unevaluable: 0, missingCoverage: 0, reasons: {} });
  const hitRate = { numerator: counts.matches, denominator: counts.recommendations, value: ratio(counts.matches, counts.recommendations) };
  const coverage = { numerator: counts.matches, denominator: counts.actuals, value: ratio(counts.matches, counts.actuals) };
  return {
    counts,
    hitRate,
    coverage,
    f1: {
      numerator: 2 * counts.matches,
      denominator: counts.recommendations + counts.actuals,
      value: ratio(2 * counts.matches, counts.recommendations + counts.actuals),
    },
    weeklyMatches: weeks.reduce((sum, week) => sum + week.weeklyMatches, 0),
    coverageRate: { numerator: counts.evaluableDays, denominator: counts.reservedDays, value: ratio(counts.evaluableDays, counts.reservedDays) },
    exclusions,
  };
}
