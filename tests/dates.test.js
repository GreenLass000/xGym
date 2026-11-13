import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLocalDate, validateLocalDate } from '../src/domain/dates.js';

test('civil dates reject overflow and retain valid leap dates without timezone conversion', () => {
 for (const value of ['2026-02-29','2026-04-31','2026-13-01','2026-00-10','2026-10-00','2026-1-01','2026-10-25T00:00:00Z','invalid',null]) {
  assert.throws(()=>validateLocalDate(value), RangeError);
 }
 assert.equal(validateLocalDate('2024-02-29'),'2024-02-29');
 assert.equal(toLocalDate('2026-10-25','Europe/Madrid'),'2026-10-25');
 assert.equal(toLocalDate('2026-10-25','America/Los_Angeles'),'2026-10-25');
});

test('instants resolve to the civil day in an explicit timezone including Madrid clock change', () => {
 const cases=[
  ['2026-10-24T22:30:00Z','Europe/Madrid','2026-10-25'],
  ['2026-10-25T00:30:00Z','Europe/Madrid','2026-10-25'],
  ['2026-10-25T01:30:00Z','Europe/Madrid','2026-10-25'],
  ['2026-10-25T23:30:00Z','Europe/Madrid','2026-10-26'],
  ['2026-10-25T00:30:00Z','America/Los_Angeles','2026-10-24'],
 ];
 for(const [instant,zone,want] of cases)assert.equal(toLocalDate(new Date(instant),zone),want);
 assert.equal(toLocalDate('2026-10-25T02:30:00+02:00','Europe/Madrid'),'2026-10-25');
});

test('invalid or ambiguous instants cannot become apparently valid dates', () => {
 for(const value of [new Date(NaN),NaN,0,null,{},'2026-02-30T12:00:00Z','2026-10-25T12:00:00','2026-10-25T25:00:00Z']) {
  assert.throws(()=>toLocalDate(value,'Europe/Madrid'),RangeError);
 }
 assert.throws(()=>toLocalDate(new Date(),'Not/AZone'),RangeError);
 assert.throws(()=>toLocalDate(new Date()),RangeError);
});
