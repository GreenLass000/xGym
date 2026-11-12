import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWeek, adaptWeek, recommend } from '../src/engine.js';
const profile = { days: 3, minutes: 45, place: 'gym', goal: 'strength' };
test('creates spaced sessions matching availability', () => {
 const week = createWeek(profile, '2026-10-26');
 assert.equal(week.length, 7);
 assert.equal(week.filter(d => d.exercises.length).length, 3);
 assert.ok(week[0].exercises.length > 0);
 assert.equal(week[1].exercises.length, 0);
});
test('home adaptation preserves completed work and removes pending gym exercises', () => {
 const week = createWeek(profile, '2026-10-26');
 week[0].exercises[0].sets[0].done = true;
 const original = structuredClone(week);
 const result = adaptWeek(week, 0, { place: 'home', minutes: 20 });
 assert.deepEqual(week, original);
 assert.deepEqual(result[0].exercises[0], original[0].exercises[0]);
 assert.ok(result[0].exercises.slice(1).every(e => e.equipment === 'bodyweight'));
 assert.deepEqual(result[2], original[2]);
});
test('pain pauses remaining affected movements for the week without erasing records', () => {
 const week = createWeek(profile, '2026-10-26');
 week[0].exercises[0].sets[0].done = true;
 const result = adaptWeek(week, 0, { pain: 'rodilla', intensity: 5 });
 assert.equal(result[0].exercises[0].sets[0].done, true);
 for (const day of result) for (const ex of day.exercises.filter(e => e.zones.includes('rodilla'))) {
   assert.equal(ex.blocked, true);
 }
});
test('progression requires complete sets, known effort and no pain', () => {
 const exercise = { targetReps: 10, sets: Array.from({length:3}, () => ({done:true,reps:10,kg:40})), effort:7, pain:null };
 assert.equal(recommend(exercise).kg, 42);
 assert.equal(recommend({...exercise, pain:'hombro'}).kg, null);
 assert.equal(recommend({...exercise, effort:null}).kg, 40);
 assert.equal(recommend({...exercise, effort:10}).kg, 38);
 assert.equal(recommend({...exercise, sets:[...exercise.sets, {done:false,kg:40,reps:10}]}).kg, 40);
});

test('availability, goal and duration change the generated workload without sharing set records', () => {
 const strength = createWeek(profile, '2026-10-26');
 const fitness = createWeek({...profile, days:5, minutes:20, goal:'fitness'}, '2026-10-26');
 assert.equal(fitness.filter(d => d.exercises.length).length, 5);
 assert.equal(strength[6].date, '2026-11-01');
 assert.ok(fitness[0].exercises.length < strength[0].exercises.length);
 assert.notEqual(fitness[0].exercises[0].targetReps, strength[0].exercises[0].targetReps);
 assert.ok(strength[0].exercises.every(ex => ex.sets.every(set => set.kg === 0)));
 strength[0].exercises[0].sets[0].done = true;
 assert.equal(strength[2].exercises[0].sets[0].done, false);
});

test('generated movements carry replaceable sample video and muscle metadata', async () => {
 const {catalogue} = await import('../src/engine.js');
 assert.ok(catalogue.length >= 6);
 for (const ex of catalogue) {
  assert.equal(typeof ex.id, 'string');
  assert.equal(ex.sample, true);
  assert.equal(typeof ex.video.id, 'string');
  assert.equal(ex.video.url, null);
  assert.ok(ex.tags.length > 0);
  assert.ok(ex.muscles.length > 0);
  assert.ok(ex.description.length > 0);
 }
 const home = createWeek({...profile, place:'home'}, '2026-10-26');
 assert.ok(home.flatMap(day => day.exercises).every(ex => ex.equipment === 'bodyweight' && ex.video.id));
});

test('shortening a session preserves partial records and adapts only unstarted work', () => {
 const week = createWeek(profile, '2026-10-26');
 const ex = week[0].exercises[0];
 ex.sets[0] = {done:true, kg:37.5, reps:7};
 ex.effort = 8;
 const snapshot = structuredClone(week);
 const result = adaptWeek(week, 0, {minutes:10, place:'home'});
 assert.deepEqual(result[0].exercises[0], snapshot[0].exercises[0]);
 assert.ok(result[0].exercises.length < snapshot[0].exercises.length);
 assert.deepEqual(week, snapshot);
});

test('pain leaves earlier days and finished exercises intact and blocks progression on pending affected work', () => {
 const week = createWeek(profile, '2026-10-26');
 const earlier = structuredClone(week[0]);
 const finished = week[2].exercises.find(ex => ex.zones.includes('rodilla'));
 finished.sets.forEach(set => {set.done = true; set.kg = 30;});
 const finishedCopy = structuredClone(finished);
 const result = adaptWeek(week, 2, {pain:'rodilla', intensity:3, place:'home'});
 assert.deepEqual(result[0], earlier);
 assert.deepEqual(result[2].exercises.find(ex => ex.id === finished.id), finishedCopy);
 const affected = result.slice(2).flatMap(day => day.exercises).filter(ex => ex.zones.includes('rodilla') && ex.sets.some(set => !set.done));
 assert.ok(affected.length > 0);
 assert.ok(affected.every(ex => ex.blocked && ex.pain === 'rodilla' && recommend(ex).kg === null));
});

test('load suggestions never increase a zero, incomplete, blocked or insufficient-rep exercise', () => {
 const ex = {targetReps:10, sets:[{done:true,reps:10,kg:0}], effort:7, pain:null};
 assert.equal(recommend(ex).kg, 0);
 assert.equal(recommend({...ex, sets:[{done:true,reps:8,kg:40}]}).kg, 40);
 assert.equal(recommend({...ex, sets:[{done:true,reps:10,kg:40}], blocked:true}).kg, null);
 assert.equal(recommend({...ex, sets:[]}).kg, null);
});

test('non-changing adaptations are independent copies and completed sessions stay immutable', () => {
 const week = createWeek(profile, '2026-10-26');
 week[0].status = 'completed';
 const snapshot = structuredClone(week);
 const result = adaptWeek(week, 0, {place:'home', minutes:10, pain:'rodilla'});
 assert.notEqual(result, week);
 assert.deepEqual(result[0], snapshot[0]);
 assert.deepEqual(week, snapshot);
});

test('changing location cannot bypass a pain pause on the original movement', () => {
 const week = createWeek(profile, '2026-10-26');
 const originalRow = week[0].exercises.find(ex => ex.id === 'sample-cable-row');
 const adapted = adaptWeek(week, 0, {place:'home', pain:'codo', intensity:4});
 const pausedRow = adapted[0].exercises.find(ex => ex.id === originalRow.id);
 assert.ok(pausedRow?.blocked);
 assert.equal(pausedRow.pain, 'codo');
 assert.equal(recommend(pausedRow).kg, null);
});
