import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {mountHealth} from '../src/views/health.js';
import {mountPersistentApp} from '../src/bootstrap.js';
import {createWeek as legacyWeek} from './fixtures/legacy-engine.js';
import {createPlanningService} from '../src/planning/proposals.js';
import {createHealthService} from '../src/health/records.js';
import {validateHealthRecord,validateHealthSettings} from '../src/health/schema.js';
import {legacyFixture} from './fixtures/legacy.js';
import {migrateV1} from '../src/data/migration.js';
import {exercises, profile} from './fixtures/planning.js';

const owner = 'local:health-fixture';
const capturedAt = '2026-11-12T07:30:00.000Z';
const updatedAt = '2026-11-12T08:00:00.000Z';
const date = '2026-11-12';
const night = {date, totalMinutes: 360, lightMinutes: 240, deepMinutes: 120, awakenings: 0};
const activity = {date, steps: 7314, distanceKm: 4.25, heartRateBpm: 67};

function transactions(entities = []) {
  let snapshot = {ownerId: owner, entities: structuredClone(entities), queue: []};
  const changes = [];
  return {
    capture: () => structuredClone(snapshot),
    changes,
    transact: async build => {
      const transaction = await build(structuredClone(snapshot));
      const records = transaction.changes.map(({collection, record, expectedRevision}) => {
        const current = snapshot.entities.find(row => row.collection === collection && row.id === record.id)?.value;
        assert.equal(expectedRevision, current?.revision ?? 0);
        if (collection === 'healthRecords') validateHealthRecord(record);
        if (collection === 'healthSettings') validateHealthSettings(record);
        const saved = {...record, revision: expectedRevision + 1, updatedAt};
        snapshot.entities = snapshot.entities.filter(row => row.collection !== collection || row.id !== record.id);
        snapshot.entities.push({collection, id: record.id, value: saved, ownerId: owner});
        changes.push({collection, previousVersion: current ?? null, saved});
        return structuredClone(saved);
      });
      return transaction.result(records);
    },
  };
}
function fixture(store = transactions()) {
  let id = 0;
  const health = createHealthService({ownerId: owner, transact: store.transact, now: () => capturedAt, newId: () => `health-${++id}`});
  return {health, store};
}

test('records a partial manual night with explicit missing stages and an actual zero', async () => {
  const {health} = fixture();
  const saved = await health.saveSleep(owner, night);
  assert.equal(saved.remMinutes, null);
  assert.equal(saved.awakenings, 0);
  assert.equal(saved.origin, 'manual');
  assert.equal(saved.capturedAt, capturedAt);
  assert.equal(saved.updatedAt, updatedAt);
  assert.equal(saved.revision, 1);
  assert.deepEqual((await health.read(owner)).records, [saved]);
});

test('an edit preserves provenance and the prior value in the transaction boundary', async () => {
  const {health: first} = fixture();
  const saved = await first.saveSleep(owner, night);
  const existing = {...saved, origin: 'health-connect'};
  const {health, store} = fixture(transactions([{ownerId: owner, collection: 'healthRecords', id: saved.id, value: existing}]));
  const revised = await health.saveSleep(owner, {id: saved.id, revision: 1, remMinutes: 30});
  assert.equal(revised.origin, 'health-connect');
  assert.equal(revised.capturedAt, existing.capturedAt);
  assert.equal(revised.lightMinutes, 240);
  assert.equal(revised.remMinutes, 30);
  assert.equal(revised.revision, 2);
  assert.equal(store.changes.at(-1).previousVersion.remMinutes, null);
  await assert.rejects(() => health.saveSleep(owner, {id: saved.id, revision: 1, remMinutes: null}), /revisión/i);
  assert.deepEqual((await health.read(owner)).records, [revised]);
});

test('category controls gate their own writes and keep disabled metrics out of reads', async () => {
  const {health, store} = fixture();
  assert.deepEqual((await health.read(owner)).permissions, {sleep: true, steps: true, heartRate: false, cycle: false});
  await assert.rejects(() => health.saveCycle(owner, {date, note: 'Solo mío'}), /ciclo/i);
  await assert.rejects(() => health.saveActivity(owner, activity), /cardíaca/i);
  await health.setPermission(owner, 'heartRate', true);
  await health.setPermission(owner, 'cycle', true);
  const saved = await health.saveActivity(owner, activity);
  const cycle = await health.saveCycle(owner, {date, note: 'Solo mío'});
  await health.setPermission(owner, 'steps', false);
  await health.setPermission(owner, 'sleep', false);
  await assert.rejects(() => health.saveSleep(owner, night), /sueño/i);
  await assert.rejects(() => health.saveActivity(owner, {...activity, heartRateBpm: null}), /pasos/i);
  const revised = await health.saveActivity(owner, {id: saved.id, revision: 1, heartRateBpm: 69});
  assert.equal(revised.steps, null);
  assert.equal(revised.distanceKm, null);
  assert.equal(revised.heartRateBpm, 69);
  assert.equal(store.changes.at(-1).saved.steps, 7314);
  assert.deepEqual((await health.read(owner)).records.find(row => row.kind === 'cycle'), cycle);
  await health.setPermission(owner, 'heartRate', false);
  assert.deepEqual((await health.read(owner)).records, [cycle]);
  await health.setPermission(owner, 'steps', true);
  const visible = (await health.read(owner)).records.find(row => row.kind === 'activity');
  assert.equal(visible.steps, 7314);
  assert.equal(visible.heartRateBpm, null);
});

test('activity export includes only explicitly selected and currently enabled metrics', async () => {
  const {health, store} = fixture();
  await health.setPermission(owner, 'heartRate', true);
  await health.setPermission(owner, 'cycle', true);
  await health.saveActivity(owner, activity);
  await health.saveSleep(owner, night);
  await health.saveCycle(owner, {date, note: 'Solo mío'});
  const exported = await health.exportPrivate(owner, ['steps']);
  assert.deepEqual(exported.categories, ['steps']);
  assert.equal(exported.records.length, 1);
  const [record] = exported.records;
  assert.equal(record.steps, 7314);
  assert.equal(record.distanceKm, 4.25);
  assert.equal('heartRateBpm' in record, false);
  await health.setPermission(owner, 'steps', false);
  await assert.rejects(() => health.exportPrivate(owner, ['steps']), /pasos/i);
  const heartRate = (await health.exportPrivate(owner, ['heartRate'])).records[0];
  assert.equal(heartRate.heartRateBpm, 67);
  assert.equal('steps' in heartRate, false);
  assert.equal('distanceKm' in heartRate, false);
  await assert.rejects(() => health.exportPrivate(owner, []), /elige/i);
  assert.deepEqual(store.capture().queue, []);
});

test('health writes and reads reject cross-owner or invalid data before committing', async () => {
  const {health, store} = fixture();
  assert.throws(() => health.read('local:unrelated'), /propietario/i);
  assert.throws(() => health.saveSleep('local:unrelated', night), /propietario/i);
  await assert.rejects(() => health.saveSleep(owner, {...night, ownerId: 'local:unrelated'}), /propietario/i);
  await assert.rejects(() => health.saveSleep(owner, {...night, date: '2026-02-30'}), /fecha/i);
  await assert.rejects(() => health.saveSleep(owner, {...night, awakenings: 0.5}), /despertares/i);
  await assert.rejects(() => health.saveActivity(owner, {date, steps: '0'}), /pasos/i);
  await assert.rejects(() => health.saveActivity(owner, {date}), /al menos/i);
  assert.equal(store.changes.length, 0);
});

test('the persisted health schemas validate used fields without accepting fabricated numbers', () => {
  const envelope = {id: 'health-1', ownerId: owner, schemaVersion: 1, revision: 1, updatedAt, capturedAt, origin: 'manual'};
  const sleep = {...envelope, kind: 'sleep', ...night, remMinutes: null};
  validateHealthRecord(sleep);
  assert.throws(() => validateHealthRecord({...sleep, remMinutes: undefined}), /REM/);
  assert.throws(() => validateHealthRecord({...sleep, origin: 'harbiz'}), /origen/i);
  assert.throws(() => validateHealthRecord({...sleep, capturedAt: '2026-11-12T08:00:00+01:00'}), /UTC/);
  assert.throws(() => validateHealthSettings({...envelope, id: 'settings', origin: 'local', permissions: {sleep: true, steps: true, heartRate: true}}), /permisos/i);
});

test('saving and editing sleep and cycle leaves the real planning proposal unchanged', async () => {
  const migration = migrateV1(JSON.stringify(legacyFixture()), null, owner);
  const {health, store} = fixture(transactions(Object.entries(migration.records).flatMap(([collection, values]) =>
    values.map(value => ({collection, id: value.id, value, ownerId: owner})))));
  let id = 0;
  const planning = createPlanningService({
    ownerId: owner,
    transact: store.transact,
    library: {recommendable: () => exercises(), resolveExerciseId: value => value},
    newId: () => `plan-${++id}`,
    currentState: () => null,
  });
  const before = await planning.proposeWeek(profile, '2026-11-12');
  const saved = await health.saveSleep(owner, night);
  await health.saveSleep(owner, {id: saved.id, revision: 1, remMinutes: 9});
  await health.setPermission(owner, 'cycle', true);
  const cycle = await health.saveCycle(owner, {date, note: 'Privado'});
  await health.saveCycle(owner, {id: cycle.id, revision: 1, note: 'Corrección'});
  await health.setPermission(owner, 'sleep', false);
  const after = await planning.proposeWeek(profile, '2026-11-12');
  assert.equal(store.changes.filter(change => change.collection === 'healthRecords').length, 4);
  assert.deepEqual(after.changes, before.changes);
  assert.deepEqual(after.reasons, before.reasons);
  assert.equal(after.baseRevision, before.baseRevision);
  assert.equal(after.workoutContext, before.workoutContext);
});

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
function mountFixture(options = {}) {
  const dom = new JSDOM('<main id="health"></main>');
  const root = dom.window.document.querySelector('main');
  const {health, store} = fixture();
  const view = mountHealth(root, {health, ownerId: owner, now: () => Date.parse(capturedAt), ...options});
  const query = selector => root.querySelector(selector);
  const change = input => input.dispatchEvent(new dom.window.Event('change', {bubbles: true}));
  const submit = form => form.dispatchEvent(new dom.window.Event('submit', {bubbles: true, cancelable: true}));
  return {root, store, view, query, change, submit, destroy() { view.destroy(); dom.window.close(); }};
}

test('the Spanish view saves a partial night and edits it without substituting zero for missing REM', async () => {
  let notified = 0;
  const ui = mountFixture({onSaved() { notified++; }});
  try {
    const {root, query, submit} = ui;
    await flush();
    assert.equal(query('h1')?.textContent, 'Salud');
    assert.match(root.textContent, /Health Connect.*pendiente/is);
    assert.match(root.textContent, /No hay noches registradas/);
    assert.equal(query('[name=remMinutes]').labels.length, 1);
    query('[name=date]').value = date;
    query('[name=totalMinutes]').value = '345';
    query('[name=awakenings]').value = '0';
    submit(query('[data-health-form=sleep]'));
    await flush();
    assert.match(root.textContent, /Sueño REM.*Sin datos/is);
    assert.match(root.textContent, /Despertares.*0/is);
    assert.match(root.textContent, /Registro manual/);
    assert.equal(query('[data-health-updated]').dateTime, updatedAt);
    assert.equal(notified, 1);
    query('[data-health-edit]').click();
    assert.equal(query('[name=remMinutes]').value, '');
    assert.equal(query('[name=awakenings]').value, '0');
    assert.equal(root.ownerDocument.activeElement, query('[name=date]'));
    query('[name=remMinutes]').value = '28';
    submit(query('[data-health-form=sleep]'));
    await flush();
    assert.equal(ui.store.changes.at(-1).previousVersion.remMinutes, null);
    assert.equal(ui.store.changes.at(-1).saved.remMinutes, 28);
    assert.equal(query('[data-health-edit]').textContent, 'Editar');
  } finally {
    ui.destroy();
  }
});

test('cycle and heart-rate permission changes control their own private forms and downloads', async () => {
  const downloads = [];
  const ui = mountFixture({download: (data, name) => downloads.push({data, name})});
  try {
    const {root, query, change, submit} = ui;
    await flush();
    query('[data-health-section=cycle]').click();
    assert.match(root.textContent, /seguimiento del ciclo está desactivado/i);
    assert.equal(query('[data-health-form=cycle]'), null);
    query('[data-health-section=activity]').click();
    assert.equal(query('[name=heartRateBpm]'), null);
    query('[data-health-section=privacy]').click();
    const checkbox = query('[data-health-permission=cycle]');
    checkbox.checked = true;
    change(checkbox);
    await flush();
    query('[data-health-section=cycle]').click();
    query('[name=date]').value = date;
    query('[name=note]').value = 'Día registrado';
    submit(query('[data-health-form=cycle]'));
    await flush();
    assert.match(root.textContent, /Día registrado/);
    assert.ok(query('[data-health-cycle-calendar] [data-health-day="2026-11-12"]'));
    query('[data-health-section=privacy]').click();
    assert.equal(query('[data-health-permission=heartRate]').checked, false);
    assert.equal(query('[data-health-export] :checked'), null);
    query('[data-health-export] [value=cycle]').checked = true;
    submit(query('[data-health-export]'));
    await flush();
    assert.equal(downloads[0].name, 'xgym-salud.json');
    assert.deepEqual(downloads[0].data.categories, ['cycle']);
    assert.equal(downloads[0].data.records[0].note, 'Día registrado');
    const enabled = query('[data-health-permission=cycle]');
    enabled.checked = false;
    change(enabled);
    await flush();
    assert.equal(query('[data-health-export] [value=cycle]').disabled, true);
    query('[data-health-section=cycle]').click();
    assert.doesNotMatch(root.textContent, /Día registrado/);
    assert.equal(query('[data-health-cycle-calendar]'), null);
  } finally {
    ui.destroy();
  }
});

test('health reports active form drafts and clears them after cancel or successful save', async () => {
  const ui = mountFixture();
  try {
    await flush();
    assert.equal(ui.view.hasUnsavedChanges(), false);
    const dateInput = ui.query('[data-health-form] [name=date]');
    dateInput.value = '2026-11-13';
    dateInput.dispatchEvent(new ui.root.ownerDocument.defaultView.Event('input', {bubbles: true}));
    assert.equal(ui.view.hasUnsavedChanges(), true);
    ui.query('[data-health-section=activity]').click();
    assert.equal(ui.view.hasUnsavedChanges(), true);
    ui.query('[data-health-section=sleep]').click();
    ui.query('[name=totalMinutes]').value = '320';
    ui.submit(ui.query('[data-health-form=sleep]'));
    await flush();
    assert.equal(ui.view.hasUnsavedChanges(), false);
    ui.query('[data-health-edit]').click();
    ui.query('[name=totalMinutes]').value = '350';
    ui.query('[name=totalMinutes]').dispatchEvent(new ui.root.ownerDocument.defaultView.Event('input', {bubbles: true}));
    assert.equal(ui.view.hasUnsavedChanges(), true);
    ui.query('[data-health-cancel]').click();
    assert.equal(ui.view.hasUnsavedChanges(), false);
  } finally { ui.destroy(); }
});

test('changing an Activity permission preserves still-enabled draft fields', async () => {
  const ui = mountFixture();
  try {
    const {root, store, query, change, submit} = ui;
    const setValue = (name, value) => {
      const input = query(`[name=${name}]`);
      input.value = value;
      input.dispatchEvent(new root.ownerDocument.defaultView.Event('input', {bubbles: true}));
    };
    const setHeartRatePermission = async enabled => {
      query('[data-health-section=privacy]').click();
      const permission = query('[data-health-permission=heartRate]');
      permission.checked = enabled;
      change(permission);
      await flush();
      query('[data-health-section=activity]').click();
    };
    await flush();
    query('[data-health-section=activity]').click();
    setValue('steps', '3205');
    await setHeartRatePermission(true);
    assert.equal(query('[name=steps]').value, '3205');
    setValue('heartRateBpm', '68');
    await setHeartRatePermission(false);
    assert.equal(query('[name=steps]').value, '3205');
    assert.equal(query('[name=heartRateBpm]'), null);
    await setHeartRatePermission(true);
    assert.equal(query('[name=heartRateBpm]').value, '');
    setValue('heartRateBpm', '68');
    submit(query('[data-health-form=activity]'));
    await flush();
    await setHeartRatePermission(false);
    query('[data-health-edit]').click();
    setValue('steps', '3280');
    await setHeartRatePermission(true);
    assert.equal(query('[name=heartRateBpm]').value, '68');
    submit(query('[data-health-form=activity]'));
    await flush();
    const saved = store.changes.at(-1).saved;
    assert.equal(saved.heartRateBpm, 68);
    assert.equal(saved.steps, 3280);
  } finally {
    ui.destroy();
  }
});

test('health default download revokes its object URL when the mounted view is destroyed', async () => {
  const ui = mountFixture();
  const win = ui.root.ownerDocument.defaultView;
  const revoked = [];
  let timer;
  win.URL.createObjectURL = () => 'blob:health-export';
  win.URL.revokeObjectURL = url => revoked.push(url);
  win.setTimeout = fn => { timer = fn; return 1; };
  win.clearTimeout = () => {};
  try {
    await flush();
    ui.query('[data-health-section=privacy]').click();
    ui.query('[data-health-export] [value=sleep]').checked = true;
    ui.submit(ui.query('[data-health-export]'));
    await flush();
    assert.deepEqual(revoked, []);
    ui.view.destroy();
    assert.deepEqual(revoked, ['blob:health-export']);
  } finally { ui.destroy(); }
});

test('Health drafts survive app route remounts and failed lock but stay inside their workspace', async () => {
  const dom = new JSDOM('<main id="app"></main>', {url: 'https://xgym.test'});
  const root = dom.window.document.querySelector('main');
  dom.window.scrollTo = () => {};
  const makePersistence = workspaceOwner => ({
    ownerId: workspaceOwner,
    initialState: {profile: {name: workspaceOwner, days: 3, minutes: 45, place: 'gym', goal: 'strength'}, week: legacyWeek(profile, date), history: [], selectedDay: 0},
    health: {
      read: async () => ({permissions: {sleep: true, steps: true, heartRate: false, cycle: false}, records: []}),
      saveSleep: async (_owner, record) => ({...record, id: 'saved', kind: 'sleep', revision: 1, date: record.date, updatedAt}),
    },
    flush: async () => {}, save: async () => {}, close: async () => {},
  });
  let service = makePersistence('local:health-A');
  let handle = mountPersistentApp(root, {requirePersistence: true, localAccess: {protected: true, name: 'A'}, createPersistence: async () => service});
  const openHealth = () => {
    root.querySelector('.shell-toolbar [data-view="more"]').click();
    root.querySelector('.destination-grid [data-view="health"]').click();
  };
  const flushUi = () => new Promise(resolve => setTimeout(resolve, 0));
  try {
    await handle.ready;
    openHealth();
    await flushUi();
    const dateField = root.querySelector('[data-health-form] [name=date]');
    dateField.value = '2026-11-13';
    dateField.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    const minutes = root.querySelector('[name=totalMinutes]');
    minutes.value = '333';
    minutes.dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    await assert.rejects(handle.prepareLock(), /cambios sin guardar/i);
    root.querySelector('.shell-toolbar [data-view="settings"]').click();
    root.querySelector('[data-view="health"]').click();
    await flushUi();
    assert.equal(root.querySelector('[name=date]').value, '2026-11-13');
    assert.equal(root.querySelector('[name=totalMinutes]').value, '333');
    root.querySelector('.shell-toolbar [data-view="settings"]').click();
    await assert.rejects(handle.prepareLock(), /cambios sin guardar/i);
    root.querySelector('[data-view="health"]').click();
    await handle.destroy();

    service = makePersistence('local:health-B');
    handle = mountPersistentApp(root, {requirePersistence: true, localAccess: {protected: true, name: 'B'}, createPersistence: async () => service});
    await handle.ready;
    openHealth();
    await flushUi();
    assert.equal(root.querySelector('[name=totalMinutes]').value, '');
    await handle.prepareLock();
  } finally {
    await handle.destroy();
    dom.window.close();
  }
});

test('a successful Health save clears shared draft state even after route teardown', async () => {
  const dom = new JSDOM('<main></main>');
  const root = dom.window.document.querySelector('main');
  const draftState = {};
  let finishSave;
  const savePending = new Promise(resolve => { finishSave = resolve; });
  const health = {
    read: async () => ({permissions: {sleep: true, steps: true, heartRate: false, cycle: false}, records: []}),
    saveSleep: () => savePending,
  };
  let view = mountHealth(root, {health, ownerId: owner, now: () => Date.parse(capturedAt), draftState});
  try {
    await flush();
    root.querySelector('[name=date]').value = date;
    root.querySelector('[name=totalMinutes]').value = '300';
    root.querySelector('[name=totalMinutes]').dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    root.querySelector('[data-health-form]').dispatchEvent(new dom.window.Event('submit', {bubbles: true, cancelable: true}));
    await flush();
    view.destroy({preserveDrafts: true});
    finishSave({id: 'saved', kind: 'sleep', date, totalMinutes: 300, updatedAt, revision: 1});
    await flush();
    view = mountHealth(root, {health, ownerId: owner, now: () => Date.parse(capturedAt), draftState});
    await flush();
    assert.equal(view.hasUnsavedChanges(), false);
    assert.equal(root.querySelector('[name=totalMinutes]').value, '');
  } finally {
    view.destroy();
    dom.window.close();
  }
});

test('an older Health save cannot clear a newer draft entered after route remount', async () => {
  const dom = new JSDOM('<main></main>');
  const root = dom.window.document.querySelector('main');
  const draftState = {};
  let finishSave;
  const health = {
    read: async () => ({permissions: {sleep: true, steps: true, heartRate: false, cycle: false}, records: []}),
    saveSleep: () => new Promise(resolve => { finishSave = resolve; }),
  };
  let view = mountHealth(root, {health, ownerId: owner, now: () => Date.parse(capturedAt), draftState});
  try {
    await flush();
    const edit = (dateValue, minutesValue) => {
      root.querySelector('[name=date]').value = dateValue;
      root.querySelector('[name=totalMinutes]').value = minutesValue;
      root.querySelector('[name=totalMinutes]').dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    };
    edit('2026-11-13', '300');
    root.querySelector('[data-health-form]').dispatchEvent(new dom.window.Event('submit', {bubbles: true, cancelable: true}));
    await flush();
    view.destroy({preserveDrafts: true});
    view = mountHealth(root, {health, ownerId: owner, now: () => Date.parse(capturedAt), draftState});
    await flush();
    edit('2026-11-14', '310');
    finishSave({id: 'saved', kind: 'sleep', date: '2026-11-13', totalMinutes: 300, updatedAt, revision: 1});
    await flush();
    assert.equal(view.hasUnsavedChanges(), true);
    assert.equal(root.querySelector('[name=date]').value, '2026-11-14');
    assert.equal(root.querySelector('[name=totalMinutes]').value, '310');
  } finally {
    view.destroy();
    dom.window.close();
  }
});
