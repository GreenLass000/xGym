import {toLocalDate, validateLocalDate} from '../domain/dates.js';
import {envelope} from '../data/migration.js';
import {validEmotion} from './schema.js';

export function createEmotionService({ownerId, transact, now = () => new Date(), timeZone}) {
  const checkOwner = owner => {
    if (owner !== ownerId) throw new Error('Owner mismatch');
  };
  const currentDate = () => toLocalDate(new Date(now()), timeZone);
  return {
    today(owner, day) {
      checkOwner(owner);
      validateLocalDate(day);
      return transact(snapshot => ({
        changes: [],
        result: () => structuredClone(snapshot.entities.find(row =>
          row.collection === 'emotionRecords' && row.id === day && !row.value.deletedAt
        )?.value ?? null),
      }));
    },
    recent(owner, day) {
      checkOwner(owner);
      validateLocalDate(day);
      const start = new Date(`${day}T00:00:00Z`);
      start.setUTCDate(start.getUTCDate() - 6);
      const first = start.toISOString().slice(0, 10);
      return transact(snapshot => ({changes: [], result: () => structuredClone(snapshot.entities
        .filter(row => row.collection === 'emotionRecords' && row.value.ownerId === ownerId && !row.value.deletedAt && row.id >= first && row.id <= day)
        .map(row => row.value).sort((a, b) => a.date.localeCompare(b.date)))}));
    },
    async save(owner, day, input) {
      checkOwner(owner);
      validateLocalDate(day);
      validEmotion(input);
      if (day !== currentDate()) {
        const error = new Error('Ha cambiado el día. Revisa la fecha y carga el registro de hoy.');
        error.code = 'EMOTION_DAY_CHANGED';
        throw error;
      }
      const values = {mood: input.mood, branch: input.branch, nuance: input.nuance,
        intensity: input.intensity, note: input.note};
      return transact(snapshot => {
        const previous = snapshot.entities.find(row => row.collection === 'emotionRecords' && row.id === day)?.value;
        const record = {...(previous ?? envelope(ownerId, day)), date: day, ...values};
        return {
          changes: [{collection: 'emotionRecords', record, expectedRevision: record.revision}],
          result: rows => rows[0],
        };
      });
    },
  };
}
