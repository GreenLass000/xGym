import {validateLocalDate} from '../domain/dates.js';

const normalizedText = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const normalizedEquipment = value => {
 const items = Array.isArray(value) ? value : (normalizedText(value) ? value.split(',') : []);
 return [...new Set(items.map(normalizedText).filter(Boolean))].sort();
};
const sameOptionalValue = (a,b) => a == null || b == null || a === b;

/** Estimate a planned movement from completed, comparable sessions. */
export function createDurationEstimator(history, asOfDate, fallbackMinutes=10) {
 validateLocalDate(asOfDate);
 if (!Number.isFinite(fallbackMinutes) || fallbackMinutes <= 0) throw new TypeError('Invalid duration fallback');
 const samples = Array.isArray(history?.durationSamples) ? history.durationSamples : [];
 return (exercise, place) => {
  const fallback = {seconds:fallbackMinutes*60,sampleCount:0,apportioned:false};
  const id = normalizedText(exercise?.id), location = normalizedText(place);
  const count = Array.isArray(exercise?.sets) ? exercise.sets.length : 0;
  if (!id || !location || !count) return fallback;
  const equipment = normalizedEquipment(exercise.sourceEquipment ?? exercise.statsEvidence?.equipment ?? exercise.equipment);
  const observations = [];
  for (const sample of samples) {
   if (!(sample.date < asOfDate) || sample.place !== location || !Number.isFinite(sample.seconds) || sample.seconds <= 0 || !Array.isArray(sample.exercises)) continue;
   const total = sample.exercises.reduce((sum,item)=>sum+item.setCount,0);
   if (!Number.isFinite(total) || total <= 0) continue;
   const matching = sample.exercises.filter(item => item.exerciseId === id && normalizedText(item.variant) === normalizedText(exercise.variant ?? exercise.variantId) && normalizedText(item.machine) === normalizedText(exercise.machine) && JSON.stringify(normalizedEquipment(item.equipment)) === JSON.stringify(equipment) && sameOptionalValue(item.targetReps,exercise.targetReps) && sameOptionalValue(item.rest,exercise.rest) && sameOptionalValue(normalizedText(item.unit),normalizedText(exercise.unit ?? exercise.loadUnit)) && sameOptionalValue(normalizedText(item.loadMeaning),normalizedText(exercise.loadMeaning)));
   const matchingSets = matching.reduce((sum,item)=>sum+item.setCount,0);
   if (matchingSets !== count) continue;
   observations.push({seconds:sample.seconds*matchingSets/total,apportioned:matchingSets<total});
  }
  if (!observations.length) return fallback;
  observations.sort((a,b)=>a.seconds-b.seconds);
  const mid = Math.floor(observations.length/2);
  const seconds = observations.length%2 ? observations[mid].seconds : (observations[mid-1].seconds+observations[mid].seconds)/2;
  return {seconds,sampleCount:observations.length,apportioned:observations.some(item=>item.apportioned)};
 };
}

/** Round the total only once, allowing for floating-point allocation error. */
export function estimatedMinutes(estimates) {
 const totalMinutes = estimates.reduce((sum,item)=>sum+item.seconds,0)/60;
 const nearestMinute = Math.round(totalMinutes);
 const tolerance = Number.EPSILON * Math.max(1,Math.abs(totalMinutes)) * Math.max(2,estimates.length);
 return Math.ceil(Math.abs(totalMinutes-nearestMinute) <= tolerance ? nearestMinute : totalMinutes);
}

/** Keep the explanation free of source details. */
export function summarizeDuration(estimates) {
 const plannedMinutes = estimatedMinutes(estimates);
 const reasons = [];
 if (estimates.some(item=>item.sampleCount>0)) reasons.push('Estimación basada en el historial de sesiones comparables.');
 if (estimates.some(item=>item.apportioned)) reasons.push('Se ha repartido el tiempo entre los ejercicios según sus series.');
 const fallbackMinutes = [...new Set(estimates.filter(item=>item.sampleCount===0).map(item=>item.seconds/60))];
 if (fallbackMinutes.length) reasons.push(`Regla sin historial comparable: ${fallbackMinutes.join(' o ')} ${fallbackMinutes.length===1 && fallbackMinutes[0]===1?'minuto':'minutos'} por movimiento.`);
 return {plannedMinutes,reason:reasons.join(' ')};
}
