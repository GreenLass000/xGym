import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeWeek, compatible} from '../../src/planning/planner.js';
import {canRecommend} from '../../src/exercises/videos.js';
import {createPlanningService} from '../../src/planning/proposals.js';
import {migrateV1, envelope} from '../../src/data/migration.js';
import {legacyFixture} from '../fixtures/legacy.js';
import {profile, exercises} from '../fixtures/planning.js';

// Test-only contract: no remote calls, provider, key, or production AI adapter.
// Model output is merely a selection from local reviewed exercises; the real
// planner alone generates the preview. Anything else falls back locally.
async function simulate({consent, transport, input, catalogue = exercises()}) {
  const fallback = () => proposeWeek(profile, catalogue, [], '2026-11-09');
  if (!consent) return {source: 'local', preview: fallback()};
  const projected = {days: input.days, minutes: input.minutes, place: input.place,
    goal: input.goal, equipment: [...input.equipment], restrictions: [...input.restrictions]};
  let reply;
  try { reply = await transport(projected); } catch { return {source: 'local', preview: fallback()}; }
  if (!reply || !Array.isArray(reply.ids) || !reply.ids.length || Object.keys(reply).some(k => k !== 'ids')) return {source: 'local', preview: fallback()};
  const selected = reply.ids.map(id => catalogue.find(ex => ex.id === id));
  if (new Set(reply.ids).size !== reply.ids.length || selected.some(ex => !ex || !compatible(ex, profile) || !canRecommend(ex, ex.videos))) return {source: 'local', preview: fallback()};
  return {source: 'simulated-selection', preview: proposeWeek(profile, selected, [], '2026-11-09')};
}
const privateInput = {...profile, name: 'Synthetic name', health: {sleep: 420}, cycle: 'private', notes: 'private'};

test('without consent no simulated transport is invoked and local fallback remains available', async () => {
  let calls = 0;
  const result = await simulate({consent: false, input: privateInput, transport: async () => { calls++; }});
  assert.equal(calls, 0);
  assert.equal(result.source, 'local');
  assert.equal(result.preview.status, 'pending');
});

test('only explicitly projected planning fields reach the synthetic transport', async () => {
  let received;
  const result = await simulate({consent: true, input: privateInput, transport: async value => { received = value; return {ids: ['squat']}; }});
  assert.deepEqual(Object.keys(received).sort(), ['days', 'equipment', 'goal', 'minutes', 'place', 'restrictions']);
  assert.equal(JSON.stringify(received).includes('private'), false);
  assert.equal(result.source, 'simulated-selection');
  assert.equal(result.preview.status, 'pending');
});

test('offline, quota, malformed, unknown and unsafe output fall back to local planning', async () => {
  const replies = [() => {throw Error('offline');}, () => {throw Error('quota');}, () => 'not JSON', () => ({ids: ['unknown']}), () => ({ids: ['squat'], dose: 'unsafe'})];
  for (const transport of replies) {
    const result = await simulate({consent: true, input: privateInput, transport});
    assert.equal(result.source, 'local');
    assert.deepEqual(result.preview.changes, proposeWeek(profile, exercises(), [], '2026-11-09').changes);
  }
});

test('unreviewed video cannot be selected by the simulated AI boundary or local planner', async () => {
  const catalogue = exercises();
  catalogue[0].videos[0].reviewStatus = 'pending';
  const result = await simulate({consent: true, input: privateInput, catalogue, transport: async () => ({ids: ['squat']})});
  assert.equal(result.source, 'local');
  assert.ok(result.preview.changes[0].days.flatMap(day => day.exercises).every(ex => ex.id !== 'squat'));
});

function planningFixture() {
  const owner = 'local:test';
  const migration = migrateV1(JSON.stringify(legacyFixture()), null, owner);
  const records = {...migration.records, appStates: [{...envelope(owner, 'current'), profile: migration.state.profile,
    weekIds: migration.state.week.map(day => day._sessionId), historyIds: migration.state.history.map(day => day._sessionId), selectedDay: 0, extensions: {}}]};
  let entities = Object.entries(records).flatMap(([collection, values]) => values.map(value => ({collection, id: value.id, value}))), id = 0;
  const transact = async build => {
    const tx = await build({entities: structuredClone(entities)});
    const saved = tx.changes.map(({record}) => ({...record, revision: record.revision + 1}));
    for (const [index, change] of tx.changes.entries()) {
      entities = entities.filter(row => row.collection !== change.collection || row.id !== change.record.id);
      entities.push({collection: change.collection, id: change.record.id, value: saved[index]});
    }
    return tx.result(saved);
  };
  return createPlanningService({ownerId: owner, transact, library: {recommendable: exercises, resolveExerciseId: value => value}, newId: () => `sim-${++id}`, currentState: () => null});
}

test('real planning service requires explicit approval and rejects a stale preview', async () => {
  const service = planningFixture();
  const first = await service.proposeWeek(profile, '2026-11-09');
  const stale = await service.proposeWeek(profile, '2026-11-16');
  assert.equal((await service.load()).plan.revision, 0);
  assert.equal(first.status, 'pending');
  const approved = await service.approveProposal('local:test', first.id, 0);
  assert.equal(approved.revision, 1);
  await assert.rejects(() => service.approveProposal('local:test', stale.id, 0), /obsoleta|revision/i);
  assert.equal((await service.load()).plan.revision, 1);
});
