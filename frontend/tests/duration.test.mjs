import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseISODuration } from '../src/utils/parseISODuration.ts';
import { formatDuration } from '../src/utils/formatDuration.ts';

test('ordinary hours and minutes retain previous exact results and display',()=>{
  for(const [s,n,label] of [['PT2H30M',150,'2h 30m'],['PT2H',120,'2h 0m'],['PT30M',30,'30m'],['PT0M',0,'0m'],['PT24H',1440,'24h 0m']]){
    assert.equal(parseISODuration(s),n);assert.equal(formatDuration(s),label);
  }
});
test('duration expressed with days and hours is elapsed time, not zero',()=>{
  assert.equal(parseISODuration('P1DT2H30M'),1590);
  assert.equal(formatDuration('P1DT2H30M'),'26h 30m');
  assert.equal(parseISODuration('P2D'),2880);
  assert.equal(formatDuration('P2D'),'48h 0m');
});
test('seconds and legal fractional final units are retained in sorting and display',()=>{
  assert.equal(parseISODuration('PT1M30S'),1.5);
  assert.equal(formatDuration('PT1M30S'),'1m 30s');
  assert.equal(parseISODuration('PT1.5H'),90);
  assert.equal(formatDuration('PT1.5H'),'1h 30m');
  assert.equal(parseISODuration('PT30.5S'),30.5/60);
  assert.equal(formatDuration('PT30.5S'),'30.5s');
  assert.equal(parseISODuration('PT1H30,5M'),90.5);
  assert.equal(formatDuration('PT1H30,5M'),'1h 30m 30s');
});
test('invalid, unsupported or partial strings never masquerade as zero-minute trips',()=>{
  for(const s of ['', 'P','PT','P1DT','P1M','bad','xPT2H','PT3Hx','PT1H\n','PTNaN','PT-2H','P1.5DT2H','PT1.5H1M','PT1M30s']){
    assert.equal(parseISODuration(s),Infinity,s);
    assert.equal(formatDuration(s),s,s);
  }
});
test('actual duration parser produces correct elapsed-order ranking on one-way synthetic offers',()=>{
  const offers=['P1DT2H','PT2H30M','PT3H'];
  assert.deepEqual(offers.sort((a,b)=>parseISODuration(a)-parseISODuration(b)),['PT2H30M','PT3H','P1DT2H']);
});
