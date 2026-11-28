import {validateInstant, validateLocalDate} from '../domain/dates.js';

export const HEALTH_LABELS = {
  sleep: 'Sueño',
  steps: 'Pasos y distancia',
  heartRate: 'Frecuencia cardíaca',
  cycle: 'Ciclo menstrual',
};
export const DEFAULT_HEALTH_PERMISSIONS = Object.freeze({
  sleep: true,
  steps: true,
  heartRate: false,
  cycle: false,
});
export const HEALTH_SETTINGS_ID = 'settings';
export const CYCLE_NOTE_LIMIT = 500;
export const SLEEP_FIELDS = {
  totalMinutes: 'Duración total',
  lightMinutes: 'Sueño ligero',
  deepMinutes: 'Sueño profundo',
  remMinutes: 'Sueño REM',
  awakenings: 'Despertares',
};
export const ACTIVITY_FIELDS = {
  steps: 'Pasos',
  distanceKm: 'Distancia',
  heartRateBpm: HEALTH_LABELS.heartRate,
};
export const HEALTH_FIELDS = {
  sleep: Object.keys(SLEEP_FIELDS),
  activity: Object.keys(ACTIVITY_FIELDS),
  cycle: ['note'],
};

function requireValue(condition, message) {
  if (!condition) throw new TypeError(message);
}

function validateMetric(value, label, isValid) {
  requireValue(value === null || isValid(value), `${label} debe ser un número válido o quedar en blanco.`);
}

export function validateHealthRecord(record) {
  requireValue(Object.hasOwn(HEALTH_FIELDS, record.kind), 'Tipo de registro de salud desconocido.');
  requireValue(['manual', 'health-connect'].includes(record.origin), 'Origen de salud inválido.');
  try {
    validateLocalDate(record.date);
  } catch {
    throw new TypeError('Introduce una fecha válida.');
  }
  validateInstant(record.capturedAt);
  requireValue(record.capturedAt.endsWith('Z'), 'La fecha de captura debe usar UTC.');
  const nonNegative = value => Number.isFinite(value) && value >= 0;
  const count = value => Number.isSafeInteger(value) && value >= 0;
  if (record.kind === 'cycle') {
    requireValue(typeof record.note === 'string' && record.note.length <= CYCLE_NOTE_LIMIT, 'La nota del ciclo es demasiado larga o no es válida.');
    return;
  }
  const labels = record.kind === 'sleep' ? SLEEP_FIELDS : ACTIVITY_FIELDS;
  for (const [field, label] of Object.entries(labels)) {
    validateMetric(record[field], label, ['awakenings', 'steps'].includes(field) ? count : nonNegative);
  }
  requireValue(HEALTH_FIELDS[record.kind].some(field => record[field] !== null), 'Introduce al menos un dato medido.');
}

export function validateHealthSettings(record) {
  requireValue(record.id === HEALTH_SETTINGS_ID && record.origin === 'local', 'Identidad de preferencias de salud inválida.');
  const permissions = record.permissions;
  requireValue(permissions && Object.keys(permissions).length === Object.keys(HEALTH_LABELS).length &&
    Object.keys(HEALTH_LABELS).every(key => Object.hasOwn(permissions, key) && typeof permissions[key] === 'boolean'),
  'Preferencias de permisos de salud inválidas.');
}
