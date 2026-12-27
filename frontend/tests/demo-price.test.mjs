import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareDemoPrices, demoInrAmount, formatPrice, DEMO_EUR_TO_INR } from '../src/utils/formatPrice.ts';

test('supported currencies use a single consistent fixed demo amount', () => {
  assert.equal(DEMO_EUR_TO_INR, 91);
  assert.equal(demoInrAmount('20','EUR'),1820);
  assert.equal(demoInrAmount('1000','INR'),1000);
  assert.equal(formatPrice('20','EUR'),'₹1,820');
  assert.equal(formatPrice('1000','INR'),'₹1,000');
});
test('price ordering compares demo INR amounts, sorts unknowns last, and is stable for ties', () => {
  const records=[{id:1,total:'20',currency:'EUR'},{id:2,total:'1000',currency:'INR'},
    {id:3,total:'5',currency:'USD'},{id:4,total:'no',currency:'INR'},
    {id:5,total:'1820',currency:'INR'}];
  records.sort(compareDemoPrices);
  assert.deepEqual(records.map(r=>r.id),[2,1,5,3,4]);
});
test('uncomparable or malformed amounts are never presented as rupees or zero', () => {
  assert.equal(demoInrAmount('5','USD'),undefined);
  assert.match(formatPrice('5','USD'),/^USD\s+5\.00$/);
  for(const value of ['','bad','12oops','Infinity',-1,null,undefined,true]) {
    assert.equal(demoInrAmount(value,'INR'),undefined);
    assert.equal(formatPrice(value,'INR'),'Price unavailable');
  }
  assert.equal(formatPrice('3',''), 'Price unavailable');
  assert.equal(demoInrAmount(0,'EUR'),0);
});
