import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {PassThrough} from 'node:stream';
import {CapacityLedger} from '../../backend/capacityLedger.js';
import {hardwareAdmission} from '../../backend/admission.js';
import {elapsedBudget} from '../../backend/elapsedBudget.js';
import {superviseOwnedProbe} from './supervise-owned-probe.mjs';

function inertTrial(){
  const ledger=new CapacityLedger();
  assert.equal(ledger.reserve('current',2600,3500),true);
  const helper=Object.assign(new EventEmitter(),{pid:1212,exitCode:null,signalCode:null,stdout:new PassThrough()});
  const digest='a'.repeat(64);
  const observed=superviseOwnedProbe(helper,digest);
  // This callback models the already-existing localRuntime release rule, not a new ledger.
  const release=observed.outcome.then(outcome=>outcome.release&&ledger.release('current'));
  const id={lease:observed.lease,pid:1500,creationTicks:'134110738871234567'};
  const receipt=fields=>JSON.stringify(fields)+'\n';
  helper.stdout.write(receipt({event:'owned',...id,imageSha256:digest,originalHandle:true,jobMember:true}));
  helper.stdout.write(receipt({event:'drained',...id,originalHandleSignaled:true,activeProcesses:0}));
  return {helper,ledger,release};
}
async function finish(helper,code=0){
  const ending=once(helper.stdout,'end');
  helper.stdout.end();
  await ending;
  helper.emit('exit',code,null);
  helper.emit('close',code,null);
}
test('candidate drain is not enough to release the production ledger reservation',async()=>{
  const {helper,ledger,release}=inertTrial();
  assert.equal(ledger.reserve('replacement',2600,3500),false);
  const ending=once(helper.stdout,'end');
  helper.stdout.end();
  await ending;
  helper.emit('exit',0,null);
  assert.equal(ledger.reserve('replacement',2600,3500),false);
  helper.emit('close',0,null);
  assert.equal(await release,true);
  assert.equal(ledger.reserve('replacement',2600,3500),true);
});
test('matching receipts without a clean helper exit cannot release the real ledger',async()=>{
  const {helper,ledger,release}=inertTrial();
  await finish(helper,1);
  assert.equal(await release,false);
  assert.equal(ledger.reservedRamMb,2600);
  assert.equal(ledger.reserve('replacement',2600,3500),false);
});
test('controlled demonstration: passing cleanup cannot make missing or unsafe temperature admissible',async()=>{
  const {helper,release}=inertTrial();
  await finish(helper);
  assert.equal(await release,true);
  for(const cpu_temp_celsius of [null,NaN,85,100])
    assert.equal(hardwareAdmission({cpu_temp_celsius,ram_available_mb:6000}).admitted,false);
  assert.equal(hardwareAdmission({cpu_temp_celsius:42,ram_available_mb:null}).admitted,false);
});
test('controlled gap demonstration: current Windows elapsedBudget ignores suspend-inclusive input',()=>{
  let mono=10,boot=10;
  const options={monotonic:()=>mono,boot:()=>boot};
  const windows=elapsedBudget(5000,{...options,platform:'win32'});
  const linux=elapsedBudget(5000,{...options,platform:'linux'});
  mono+=50;
  boot+=8000;
  assert.equal(windows.status().error,null); // This proves current insufficiency, not expected future behavior.
  assert.equal(linux.status().error,'REQUEST_DEADLINE_EXCEEDED');
});
