import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareTripDurations, tripDurationMinutes } from '../src/utils/parseISODuration.ts';

const legs = (...durations) => durations.map(duration=>({duration}));
test('one-way and roundtrip elapsed durations are summed exactly',()=>{
  assert.equal(tripDurationMinutes(legs('PT2H30M')),150);
  assert.equal(tripDurationMinutes(legs('P1DT2H','PT3H30M')),1770);
  assert.equal(tripDurationMinutes(legs('PT30S','PT1M30S')),2);
});
test('same comparator used by fastest Results sort handles day-duration and unknown legs',()=>{
  const offers=[
    {id:'malformed',itineraries:legs('PT3H','missing')},
    {id:'very-long',itineraries:legs('P1DT2H')},
    {id:'roundtrip',itineraries:legs('PT2H','PT3H')},
    {id:'shorter',itineraries:legs('PT4H59M59S')},
    {id:'empty',itineraries:[]}
  ];
  offers.sort((a,b)=>compareTripDurations(a.itineraries,b.itineraries));
  assert.deepEqual(offers.map(x=>x.id),['shorter','roundtrip','very-long','malformed','empty']);
  assert.equal(compareTripDurations(legs('bad'),[]),0);
});
test('duration ties preserve stable input order and every invalid leg yields unknown',()=>{
  assert.equal(compareTripDurations(legs('PT2H'),legs('PT1H','PT1H')),0);
  assert.equal(tripDurationMinutes(legs('PT2H','P')),Infinity);
});
