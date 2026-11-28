import {envelope} from '../data/migration.js';
import {
  DEFAULT_HEALTH_PERMISSIONS, HEALTH_FIELDS, HEALTH_LABELS, HEALTH_SETTINGS_ID,
  validateHealthRecord, validateHealthSettings,
} from './schema.js';

const ACTIVITY_PERMISSIONS = {steps: 'steps', distanceKm: 'steps', heartRateBpm: 'heartRate'};
const METADATA_FIELDS = ['id', 'ownerId', 'revision', 'updatedAt', 'origin', 'capturedAt', 'date', 'kind'];

function selectedRecord(record, selection, includeEmptyFields = false) {
  if (record.kind !== 'activity' && !selection[record.kind]) return null;
  const fields = HEALTH_FIELDS[record.kind].filter(field => record.kind !== 'activity' || selection[ACTIVITY_PERMISSIONS[field]]);
  if (record.kind === 'activity' && !fields.some(field => record[field] !== null)) return null;
  const result = Object.fromEntries([...METADATA_FIELDS, ...fields].map(field => [field, record[field]]));
  if (includeEmptyFields && record.kind === 'activity') {
    for (const field of HEALTH_FIELDS.activity) result[field] ??= null;
  }
  return result;
}

export function createHealthService({
  ownerId, transact,
  readSnapshot = () => transact(snapshot => ({changes: [], result: () => snapshot})),
  now = () => new Date().toISOString(), newId = () => crypto.randomUUID(),
}) {
  function checkOwner(owner) {
    if (typeof ownerId !== 'string' || !ownerId.trim() || owner !== ownerId) throw new Error('El propietario no coincide.');
  }

  const rows = (snapshot, collection) => snapshot.entities
    .filter(row => row.collection === collection && row.ownerId === ownerId && row.value.ownerId === ownerId && !row.value.deletedAt)
    .map(row => row.value);

  function settings(snapshot) {
    const record = rows(snapshot, 'healthSettings').find(item => item.id === HEALTH_SETTINGS_ID);
    return record ?? {...envelope(ownerId, HEALTH_SETTINGS_ID), permissions: {...DEFAULT_HEALTH_PERMISSIONS}};
  }

  function requirePermission(permissions, key) {
    if (!permissions[key]) throw new Error(`${HEALTH_LABELS[key]} está desactivado en tus permisos locales.`);
  }

  function recordsFor(snapshot, selection, includeEmptyFields) {
    return rows(snapshot, 'healthRecords')
      .map(record => selectedRecord(record, selection, includeEmptyFields))
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }

  function save(owner, kind, input) {
    checkOwner(owner);
    return transact(snapshot => {
      if (!input || typeof input !== 'object') throw new TypeError('Introduce los datos del registro.');
      if (input.ownerId !== undefined) checkOwner(input.ownerId);
      const previous = rows(snapshot, 'healthRecords').find(record => record.id === input.id);
      if (input.id !== undefined && (!previous || previous.kind !== kind)) throw new Error('Registro de salud desconocido.');
      if (previous && previous.revision !== input.revision) throw new Error('La revisión ha cambiado. Vuelve a abrir el registro.');
      const permissions = settings(snapshot).permissions;
      if (kind !== 'activity') requirePermission(permissions, kind);
      if (kind === 'activity' && !permissions.steps && !permissions.heartRate) requirePermission(permissions, 'steps');

      const fields = {};
      for (const field of HEALTH_FIELDS[kind]) {
        const fallback = previous ? previous[field] : kind === 'cycle' ? '' : null;
        fields[field] = Object.hasOwn(input, field) ? input[field] : fallback;
        if (kind === 'activity' && fields[field] !== fallback) requirePermission(permissions, ACTIVITY_PERMISSIONS[field]);
      }
      if (kind === 'activity' && !HEALTH_FIELDS.activity.some(field => permissions[ACTIVITY_PERMISSIONS[field]] && fields[field] !== null)) {
        throw new TypeError('Introduce al menos un dato medido en las categorías activas.');
      }

      const record = {
        ...envelope(ownerId, previous?.id ?? newId(), previous?.origin ?? 'manual'),
        kind, date: Object.hasOwn(input, 'date') ? input.date : previous?.date,
        capturedAt: previous?.capturedAt ?? now(),
        revision: previous?.revision ?? 0,
        ...fields,
      };
      validateHealthRecord(record);
      return {
        changes: [{collection: 'healthRecords', record, expectedRevision: record.revision}],
        result: ([saved]) => selectedRecord(saved, permissions, true),
      };
    });
  }

  return {
    saveSleep: (owner, record) => save(owner, 'sleep', record),
    saveActivity: (owner, record) => save(owner, 'activity', record),
    saveCycle: (owner, record) => save(owner, 'cycle', record),
    read(owner) {
      checkOwner(owner);
      return readSnapshot().then(snapshot => {
        const {permissions} = settings(snapshot);
        return {permissions, records: recordsFor(snapshot, permissions, true)};
      });
    },
    setPermission(owner, key, enabled) {
      checkOwner(owner);
      if (!Object.hasOwn(HEALTH_LABELS, key) || typeof enabled !== 'boolean') throw new TypeError('Permiso de salud inválido.');
      return readSnapshot().then(snapshot => {
        const {permissions} = settings(snapshot);
        if (permissions[key] === enabled) return permissions;
        return transact(baseline => {
          const current = settings(baseline);
          const record = {...current, permissions: {...current.permissions, [key]: enabled}};
          validateHealthSettings(record);
          return {
            changes: [{collection: 'healthSettings', record, expectedRevision: current.revision}],
            result: ([saved]) => saved.permissions,
          };
        });
      });
    },
    exportPrivate(owner, keys) {
      checkOwner(owner);
      return readSnapshot().then(snapshot => {
        if (!Array.isArray(keys) || !keys.length) throw new TypeError('Elige qué datos de salud quieres descargar.');
        if (keys.some(key => !Object.hasOwn(HEALTH_LABELS, key))) throw new TypeError('Categoría de exportación inválida.');
        const {permissions} = settings(snapshot);
        const categories = [...new Set(keys)];
        for (const key of categories) requirePermission(permissions, key);
        const selection = Object.fromEntries(categories.map(key => [key, true]));
        return {version: 1, exportedAt: now(), categories, records: recordsFor(snapshot, selection)};
      });
    },
  };
}
