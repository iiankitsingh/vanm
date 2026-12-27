import assert from 'node:assert/strict';
import {test} from 'node:test';
import {travelDateProblem} from '../src/utils/localDate.ts';

const today=new Date(2027,0,10,12);
test('same-day and later return dates are valid, reversed round trips are rejected',()=>{
  assert.equal(travelDateProblem('2027-01-10','2027-01-10',true,today),null);
  assert.equal(travelDateProblem('2027-01-10','2027-01-20',true,today),null);
  assert.match(travelDateProblem('2027-01-20','2027-01-10',true,today),/before departure/);
});
test('nonexistent, incomplete and past dates fail the shared date contract',()=>{
  assert.match(travelDateProblem('2027-02-30','2027-03-01',true,today),/valid departure/);
  assert.match(travelDateProblem('2027-01-20',undefined,true,today),/valid return/);
  assert.match(travelDateProblem('2027-01-20','2027-02-30',true,today),/valid return/);
  assert.match(travelDateProblem('2027-01-09',undefined,false,today),/past/);
});
test('one-way date does not inherit an irrelevant return value',()=>{
  assert.equal(travelDateProblem('2027-01-10',undefined,false,today),null);
  assert.equal(travelDateProblem('2027-01-15','2027-01-11',false,today),null);
});
