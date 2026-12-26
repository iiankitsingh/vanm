import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseISODuration, compareTripDurations} from '../src/utils/parseISODuration.ts';

test('108 fixed day-hour-minute-second combinations match independent integer-second arithmetic',()=>{
  const actual=[];
  for(const d of [0,1,2])for(const h of [0,2,26])for(const m of [0,15,59])for(const s of [0,1,30,59]){
    const input=`P${d}DT${h}H${m}M${s}S`;
    const want=(d*86400+h*3600+m*60+s)/60;
    const parsed=parseISODuration(input);
    assert.ok(Math.abs(parsed-want)<1e-9,input);
    actual.push({input,want,itineraries:[{duration:input}]});
  }
  actual.sort((a,b)=>compareTripDurations(a.itineraries,b.itineraries));
  assert.ok(actual.every((v,i)=>i===0||actual[i-1].want<=v.want));
});
