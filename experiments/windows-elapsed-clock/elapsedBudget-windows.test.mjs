import test from 'node:test';
import assert from 'node:assert/strict';
import {elapsedBudget} from './elapsedBudget.mjs';

test('trusted Windows elapsed source expires across a suspend-shaped advance',()=>{
  let mono=100, ticks=18446744072709500000n;
  const budget=elapsedBudget(5000,{platform:'win32',monotonic:()=>mono,windowsInterruptTicks:()=>ticks});
  mono+=50;ticks+=49999990n;
  assert.equal(budget.status().error,null);
  ticks+=10n;
  assert.deepEqual(budget.status(),{remainingMs:0,error:'REQUEST_DEADLINE_EXCEEDED'});
});
test('Windows precise native regressions, malformed readings and exceptions fail sticky closed',()=>{
  for(const bad of [null,1,1n<<64n,-1n,'90000000000',()=>{throw Error('fixture');}]){
    let current=90000000000n;
    const budget=elapsedBudget(5000,{platform:'win32',monotonic:()=>1,
      windowsInterruptTicks:()=>typeof current==='function'?current():current});
    assert.equal(budget.status().error,null);
    current=bad;
    assert.deepEqual(budget.status(),{remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'});
    current=90000000002n;
    assert.deepEqual(budget.status(),{remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'});
  }
  let ticks=18446744073709550000n;
  const nearWrap=elapsedBudget(5000,{platform:'win32',monotonic:()=>1,windowsInterruptTicks:()=>ticks});
  ticks+=2n;
  assert.equal(nearWrap.status().error,null);
  ticks-=1n;
  assert.deepEqual(nearWrap.status(),{remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'});
});
test('missing initial Windows clock and bad monotonic clock fail closed',()=>{
  const badInit=elapsedBudget(5000,{platform:'win32',monotonic:()=>1,windowsInterruptTicks:()=>{throw Error('fixture');}});
  assert.deepEqual(badInit.status(),{remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'});
  let mono=5000;
  const badMono=elapsedBudget(5000,{platform:'win32',monotonic:()=>mono,windowsInterruptTicks:()=>1n});
  mono=4999;
  assert.deepEqual(badMono.status(),{remainingMs:0,error:'REQUEST_CLOCK_UNAVAILABLE'});
});
test('Windows default and Linux kernel-uptime controls are unchanged',()=>{
  let mono=1, boot=1, wrongProviderUsed=false;
  const windows=elapsedBudget(5000,{platform:'win32',monotonic:()=>mono,boot:()=>boot});
  const linux=elapsedBudget(5000,{platform:'linux',monotonic:()=>mono,boot:()=>boot,
    windowsInterruptTicks:()=>{wrongProviderUsed=true;return 10n;}});
  mono=2;boot+=5000;
  assert.deepEqual(windows.status(),{remainingMs:4999,error:null});
  assert.deepEqual(linux.status(),{remainingMs:0,error:'REQUEST_DEADLINE_EXCEEDED'});
  assert.equal(wrongProviderUsed,false);
});
