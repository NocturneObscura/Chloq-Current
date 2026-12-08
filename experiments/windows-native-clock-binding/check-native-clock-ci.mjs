import {strict as assert} from 'node:assert';
import {createRequire} from 'node:module';
import {setTimeout} from 'node:timers/promises';
import {elapsedBudget} from '../windows-lease-clock/elapsedBudget.js';
assert.equal(process.platform,'win32','Windows native diagnostic required');
const clock=createRequire(import.meta.url)('./win-interrupt-clock.node');
const names=['readSuspendTicks','readBiasedPreciseTicks','readAwakeTicks'];
assert.deepEqual(Object.keys(clock).sort(),names.slice().sort());
const sample=name=>{
  const ticks=clock[name]();
  assert.equal(typeof ticks,'bigint');
  assert.ok(ticks>=0n&&ticks<=0xffffffffffffffffn);
  return ticks;
};
const optional=name=>{
  try{return sample(name);}
  catch(error){if(error.code!=='WINDOWS_INTERRUPT_CLOCK_UNAVAILABLE')throw error;return null;}
};
const start=sample('readSuspendTicks');
assert.equal(start%10000n,0n);
const comparators=names.slice(1).map(optional);
const elapsed=elapsedBudget(70,{platform:process.platform,monotonic:()=>0,windowsInterruptTicks:clock.readSuspendTicks});
assert.equal(elapsed.status().error,null);
await setTimeout(125);
assert.ok(sample('readSuspendTicks')>start);
assert.equal(elapsed.status().error,'REQUEST_DEADLINE_EXCEEDED');
const precise=Object.fromEntries(names.slice(1).map((name,i)=>{
  const end=optional(name);
  if(comparators[i]===null){assert.equal(end,null);return [name,'unavailable'];}
  assert.ok(end!==null&&end>comparators[i]);return [name,'advanced'];
}));
console.log(JSON.stringify({scope:'ordinary-hosted-windows-clock',arch:process.arch,node:process.versions.node,nativeSuspendInclusiveBigInt:true,preciseComparators:precise,nativeClockExpiredDiagnosticBudget:true,realSuspendTested:false,nativeInferenceTested:false}));
