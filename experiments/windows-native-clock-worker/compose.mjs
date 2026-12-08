import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {isAbsolute} from 'node:path';
import {attachWindowsLease} from '../windows-lease-clock/windows-lease.mjs';
import {CapacityLedger} from '../../backend/capacityLedger.js';

const executable=process.argv[2];
assert.ok(process.platform==='win32'&&process.arch==='x64'&&isAbsolute(executable));
const clock=createRequire(import.meta.url)('../windows-native-clock-binding/win-interrupt-clock.node');
const imageSha256=createHash('sha256').update(readFileSync(executable)).digest('hex');
for(const mode of ['normal','expired-before-grant']){
  const lease=randomUUID(),ledger=new CapacityLedger();
  const helper=spawn(executable,['--explicit-lease-fixture',lease],{stdio:['pipe','pipe','pipe'],windowsHide:true});
  let sampled=0,claims=0,output='',stderr='';
  helper.stderr.setEncoding('utf8').on('data',s=>{stderr=(stderr+s).slice(-400);});
  const exited=new Promise(resolve=>helper.once('close',(code,signal)=>resolve({code,signal})));
  const control=attachWindowsLease(helper,{lease,imageSha256,timeoutMs:mode==='normal'?6000:2000,
    requireNativeClock:true,windowsInterruptTicks:()=>{sampled++;return clock.readSuspendTicks();},
    retain:()=>{claims++;return ledger.reserve(lease,500,2000);}});
  helper.stdout.on('data',raw=>{output=(output+raw.toString('utf8')).slice(-4096);});
  try {
    const original=await control.prepared;
    assert.ok(original?.pid>0);
    if(mode==='normal'){
      assert.equal(control.grant(),true);
      assert.equal(await control.publication,true);
      assert.equal(control.current(),original);
      assert.equal(ledger.reservedRamMb,500);
      const stopped=control.stop();
      assert.equal(ledger.reservedRamMb,500);
      assert.deepEqual(await stopped,{release:true,reason:'confirmed'});
      assert.equal(ledger.release(lease),true);
      assert.equal(claims,1);
    }else{
      // Block this diagnostic thread until the real clock advances past
      // the deadline, then ask synchronously before queued JS timers run.
      const start=clock.readSuspendTicks();
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,2150);
      assert.ok(clock.readSuspendTicks()-start>=2000n*10000n);
      const beforeGrant=sampled;
      assert.equal(control.grant(),false);
      assert.ok(sampled>beforeGrant,'grant must sample the actual injected clock before denying');
      assert.equal(claims,0,'expired requests must not claim capacity');
      assert.equal(await control.publication,false);
      assert.deepEqual(await control.drained,{release:false,reason:'deadline'});
      assert.equal(control.current(),null);
    }
    assert.deepEqual(await exited,{code:0,signal:null},stderr);
    assert.equal(ledger.reservedRamMb,0);
    const frames=output.trim().split(/\r?\n/).map(line=>JSON.parse(line));
    assert.equal(frames.filter(x=>x.event==='published').length,mode==='normal'?1:0);
    const last=frames.at(-1);
    assert.equal(last?.event,'drained');
    assert.equal(last.creationTicks,original.creationTicks);
    assert.equal(last.pid,original.pid);
    assert.equal(last.originalHandleSignaled,true);
    assert.equal(last.activeProcesses,0);
    console.log(JSON.stringify({scope:'hosted-native-inert-worker-lease',mode,actualNativeClockSampled:sampled>2,
      published:mode==='normal',capacityClaimAttempts:claims,exactOriginalDrained:true,
      appInferenceEnabled:false,realSuspendTested:false}));
  }finally{
    if(!helper.stdin.destroyed)helper.stdin.end();
  }
}
