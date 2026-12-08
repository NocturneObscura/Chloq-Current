import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {setTimeout} from 'node:timers/promises';
import {elapsedBudget} from '../windows-lease-clock/elapsedBudget.js';

assert.equal(process.platform,'win32','Windows native diagnostic required');
const clock=createRequire(import.meta.url)('./win-interrupt-clock.node');
const names=['readSuspendTicks','readBiasedPreciseTicks','readAwakeTicks'];
assert.deepEqual(Object.keys(clock).sort(),names.slice().sort());
const sample=()=>names.map(name=>{
  const ticks=clock[name]();
  assert.equal(typeof ticks,'bigint');
  assert.ok(ticks>=0n&&ticks<=0xffffffffffffffffn);
  return ticks;
});
const start=sample();
const elapsed=elapsedBudget(70,{platform:process.platform,monotonic:()=>0,windowsInterruptTicks:clock.readSuspendTicks});
assert.equal(elapsed.status().error,null);
assert.equal(start[0]%10000n,0n);
await setTimeout(125);
const end=sample();
for(let i=0;i<names.length;i++)assert.ok(end[i]>start[i],'clock was not advancing');
assert.equal(elapsed.status().error,'REQUEST_DEADLINE_EXCEEDED');
console.log(JSON.stringify({scope:'ordinary-hosted-windows-clock',arch:process.arch,node:process.versions.node,nativeBigInt:true,allClocksAdvanced:true,nativeClockExpiredDiagnosticBudget:true,realSuspendTested:false,nativeInferenceTested:false}));
