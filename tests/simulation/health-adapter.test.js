import test from 'node:test';
import assert from 'node:assert/strict';
import {createHealthService} from '../../src/health/records.js';
import {validateHealthRecord, validateHealthSettings} from '../../src/health/schema.js';

// Synthetic adapter contract, not an Android implementation. The service has no
// import API; this fixture inserts validated source records at its repository edge.
const owner = 'local:synthetic-health';
const instant = '2026-11-12T08:00:00.000Z';
function fixture() {
  let entities = [], nextId = 0;
  const transact = async build => {
    const tx = build({ownerId: owner, entities: structuredClone(entities), queue: []});
    const saved = tx.changes.map(({collection, record, expectedRevision}) => {
      const existing = entities.find(row => row.collection === collection && row.id === record.id)?.value;
      assert.equal(existing?.revision ?? 0, expectedRevision);
      if (collection === 'healthRecords') validateHealthRecord(record);
      if (collection === 'healthSettings') validateHealthSettings(record);
      const value = {...record, revision: expectedRevision + 1, updatedAt: instant};
      entities = entities.filter(row => row.collection !== collection || row.id !== record.id);
      entities.push({ownerId: owner, collection, id: value.id, value});
      return structuredClone(value);
    });
    return tx.result(saved);
  };
  const service = createHealthService({ownerId: owner, transact, now: () => instant, newId: () => `manual-${++nextId}`});
  const imported = new Set();
  let available = true, granted = new Set(['sleep', 'steps', 'heartRate']);
  return {
    service,
    unavailable() { available = false; },
    revoke(category) { granted.delete(category); },
    async ingest(sourceId, category, data) {
      if (!available) return 'unavailable';
      if (!granted.has(category)) return 'permission-denied';
      if (imported.has(sourceId)) return 'duplicate';
      const filtered = data.kind === 'activity' ? {...data,
        ...(!granted.has('steps') ? {steps: null, distanceKm: null} : {}),
        ...(!granted.has('heartRate') ? {heartRateBpm: null} : {}),
      } : data;
      const record = {id: `source:${sourceId}`, ownerId: owner, schemaVersion: 1, revision: 0, updatedAt: instant,
        capturedAt: instant, origin: 'health-connect', ...filtered};
      validateHealthRecord(record);
      await transact(() => ({changes: [{collection: 'healthRecords', record, expectedRevision: 0}], result: () => null}));
      imported.add(sourceId);
      return 'imported';
    },
  };
}
const sleep = {kind: 'sleep', date: '2026-11-12', totalMinutes: 420, lightMinutes: 240, deepMinutes: 90, remMinutes: null, awakenings: 0};
const activity = {kind: 'activity', date: '2026-11-12', steps: 7314, distanceKm: 4.25, heartRateBpm: 67};

test('synthetic unavailable and denied Android sources do not create records', async () => {
  const f = fixture();
  f.revoke('sleep');
  assert.equal(await f.ingest('night', 'sleep', sleep), 'permission-denied');
  f.unavailable();
  assert.equal(await f.ingest('day', 'steps', activity), 'unavailable');
  assert.deepEqual((await f.service.read(owner)).records, []);
});

test('synthetic import preserves missing REM and a correction survives duplicate delivery', async () => {
  const f = fixture();
  assert.equal(await f.ingest('night', 'sleep', sleep), 'imported');
  let [night] = (await f.service.read(owner)).records;
  assert.equal(night.remMinutes, null);
  assert.equal(night.awakenings, 0);
  night = await f.service.saveSleep(owner, {id: night.id, revision: night.revision, remMinutes: 25});
  assert.equal(night.origin, 'health-connect');
  assert.equal(await f.ingest('night', 'sleep', sleep), 'duplicate');
  assert.equal((await f.service.read(owner)).records[0].remMinutes, 25);
  await assert.rejects(() => f.service.saveSleep(owner, {id: night.id, revision: 1, remMinutes: 30}), /revisión/i);
});

test('local revocation hides imported activity and limits private exports', async () => {
  const f = fixture();
  await f.service.setPermission(owner, 'heartRate', true);
  assert.equal(await f.ingest('day', 'steps', activity), 'imported');
  assert.equal((await f.service.read(owner)).records[0].heartRateBpm, 67);
  await f.service.setPermission(owner, 'heartRate', false);
  const visible = (await f.service.read(owner)).records[0];
  assert.equal(visible.steps, 7314);
  assert.equal(visible.heartRateBpm, null);
  const exported = (await f.service.exportPrivate(owner, ['steps'])).records[0];
  assert.equal('heartRateBpm' in exported, false);
  await assert.rejects(() => f.service.exportPrivate(owner, ['heartRate']), /cardíaca/i);
});

test('platform heart-rate revocation filters mixed activity while steps continue', async () => {
  const f = fixture();
  await f.service.setPermission(owner, 'heartRate', true);
  f.revoke('heartRate');
  assert.equal(await f.ingest('day-revoked', 'steps', activity), 'imported');
  const [record] = (await f.service.read(owner)).records;
  assert.equal(record.steps, 7314);
  assert.equal(record.heartRateBpm, null);
  assert.equal((await f.service.exportPrivate(owner, ['heartRate'])).records.length, 0);
});

test('separately permitted platform heart rate can be imported', async () => {
  const f = fixture();
  await f.service.setPermission(owner, 'heartRate', true);
  assert.equal(await f.ingest('heart-only', 'heartRate', {...activity, steps: null, distanceKm: null}), 'imported');
  const [record] = (await f.service.read(owner)).records;
  assert.equal(record.heartRateBpm, 67);
  assert.equal(record.steps, null);
});
