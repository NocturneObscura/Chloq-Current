import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {stopOwnedChild} from '../scripts/lib/soak_owner.mjs';
const identity={pid:987654,startTime:'123',bootId:'00000000-0000-0000-0000-000000000000'};
function fakeChild(){const child=new EventEmitter();Object.assign(child,{pid:identity.pid,exitCode:null,signalCode:null,signals:[],kill(signal){this.signals.push(signal);return false;}});return child;}
test('unconfirmed owned stop remains false after escalation, never success-on-signal',async()=>{
  const child=fakeChild();
  assert.equal(await stopOwnedChild(child,identity,{readIdentity:()=>identity,graceMs:2,killMs:2}),false);
  assert.deepEqual(child.signals,['SIGTERM','SIGKILL']);
});
test('owned identity mismatch never signals another process',async()=>{
  const child=fakeChild();
  assert.equal(await stopOwnedChild(child,identity,{readIdentity:()=>({...identity,startTime:'124'}),graceMs:2,killMs:2}),false);
  assert.deepEqual(child.signals,[]);
});
test('stop confirms actual exit after TERM or KILL',async()=>{
  for(const exitSignal of ['SIGTERM','SIGKILL']){
    const child=fakeChild();child.kill=function(signal){this.signals.push(signal);if(signal===exitSignal)setTimeout(()=>{this.signalCode=signal;this.emit('exit',null,signal);},1);return true;};
    assert.equal(await stopOwnedChild(child,identity,{readIdentity:()=>identity,graceMs:5,killMs:5}),true);
    assert.equal(child.signalCode,exitSignal);
    assert.equal(child.listenerCount('exit'),0);
  }
});
