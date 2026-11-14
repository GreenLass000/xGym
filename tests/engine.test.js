import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWeek,adaptWeek,recommend} from '../src/engine.js';
import {createWeek as legacyWeek} from './fixtures/legacy-engine.js';
const profile={days:3,minutes:45,place:'gym',goal:'strength'};
test('new compatibility weeks contain no active demo exercises',()=>{const week=createWeek(profile,'2026-10-26');assert.equal(week.length,7);assert.equal(week.at(-1).date,'2026-11-01');assert.ok(week.every(d=>!d.exercises.length));});
test('compatibility adaptations never bypass explicit plan approval or mutate historical work',()=>{const week=legacyWeek(profile,'2026-10-26');week[0].exercises[0].sets[0]={done:true,reps:7,kg:30};const original=structuredClone(week);const result=adaptWeek(week,0,{place:'home',minutes:15,pain:'rodilla'});assert.deepEqual(result,original);assert.notEqual(result,week);assert.deepEqual(week,original);});
test('recommend only reads objective completed work and never asks for effort',()=>{const ex={targetReps:10,sets:[{done:true,reps:10,kg:40}]};const result=recommend(ex);for(const patch of [{effort:10},{effort:1},{pain:'knee'},{sleep:1},{blocked:true}])assert.deepEqual(recommend({...ex,...patch}),result);assert.equal(result.kg,40);assert.match(result.message,/aproba|propuesta/i);assert.equal(recommend({sets:[]}).kg,null);});
