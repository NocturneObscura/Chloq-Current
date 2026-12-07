import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {fileURLToPath} from 'node:url';
import {processIdentity,sameProcess} from '../backend/processIdentity.js';

const helper=fileURLToPath(new URL('../scripts/stop_owned_runtime.py',import.meta.url));
const load=()=>import('../backend/runtimeTermination.js');
const python=(args)=>childProcess.spawnSync('/usr/bin/python3',['-I','-S','-B',...args],{encoding:'utf8',timeout:3500,maxBuffer:4096});
async function dummy(){
 const child=childProcess.spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});process.stdout.write('READY\\n');setInterval(()=>{},1000);"],{stdio:['ignore','pipe','pipe']});
 await new Promise((resolve,reject)=>{child.once('error',reject);child.stdout.once('data',resolve);child.once('exit',()=>reject(Error('Dummy exited before ready')));});
 const identity=processIdentity(child.pid);
 return {child,identity,async cleanup(){if(child.exitCode===null&&child.signalCode===null){const exit=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGKILL');await exit;}}};
}
const live=identity=>{try{return sameProcess(identity,processIdentity(identity.pid));}catch{return false;}};

test('invalid identities refuse without starting a termination helper',async()=>{
 const {terminateOwnedRuntime}=await load();
 for(const identity of [null,{},[],{pid:1,startTime:'1',bootId:'bad'},{...processIdentity(process.pid)},
  {...processIdentity(process.pid),pid:2,startTime:'x'},{...processIdentity(process.pid),pid:2,bootId:'bad'}])
  assert.equal(await terminateOwnedRuntime(identity),false);
});

test('pidfd cleanup escalates a TERM-resistant owned dummy and leaves another dummy untouched',{timeout:10000},async()=>{
 const {terminateOwnedRuntime}=await load();const target=await dummy(),other=await dummy();
 try{
  const exited=new Promise(resolve=>target.child.once('exit',(code,signal)=>resolve({code,signal})));
  assert.equal(await terminateOwnedRuntime(target.identity),true);
  assert.deepEqual(await exited,{code:null,signal:'SIGKILL'});
  assert.equal(live(other.identity),true);
  assert.equal(await terminateOwnedRuntime(target.identity),true,'already exited original is confirmed gone');
 }finally{await target.cleanup();await other.cleanup();}
});

test('a different original identity is confirmed gone without signaling the current PID',{timeout:10000},async()=>{
 const {terminateOwnedRuntime}=await load();const target=await dummy();
 try{
  assert.equal(await terminateOwnedRuntime({...target.identity,startTime:'0'}),true);
  assert.equal(live(target.identity),true);
  const result=python([helper,'--identity',JSON.stringify(processIdentity(process.pid))]);
  assert.equal(result.status,2,'helper must refuse its actual parent');
  assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_REFUSED');
 }finally{await target.cleanup();}
});

test('helper rejects malformed, duplicate-key and oversized input without echoing it',()=>{
 for(const value of ['PUBLIC_INVALID_IDENTITY',JSON.stringify({pid:2,startTime:'1',bootId:'bad'}),'{"pid":2,"pid":3}', 'X'.repeat(2048)]){
  const result=python([helper,'--identity',value]);assert.equal(result.status,2);
  assert.equal(result.stdout,'');assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_REFUSED');
 }
 const result=python([helper,'--unexpected']);assert.equal(result.status,2);assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_REFUSED');
});

test('missing pidfd API and denied original identity observation fail closed without signaling',{timeout:10000},async()=>{
 const target=await dummy();
 try{
  for(const mode of ['api','identity']){
   const code=`import os,runpy,sys,builtins\nidentity=${JSON.stringify(JSON.stringify(target.identity))}\n${mode==='api'?'os.pidfd_open=None':'original=builtins.open\ndef guarded(file,*args,**kwargs):\n if str(file)==\"/proc/'+target.identity.pid+'/stat\": raise PermissionError(13,\"synthetic\")\n return original(file,*args,**kwargs)\nbuiltins.open=guarded'}\nsys.argv=[${JSON.stringify(helper)},'--identity',identity]\nrunpy.run_path(${JSON.stringify(helper)},run_name='__main__')`;
   const result=python(['-c',code]);assert.equal(result.status,1,result.stderr);
   assert.equal(result.stdout.trim(),'{"confirmed":false}');assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_UNCONFIRMED');
   assert.equal(live(target.identity),true);
  }
 }finally{await target.cleanup();}
});

test('adapter rejects failed, malformed, oversized and non-confirming helper responses',async()=>{
 const {terminateOwnedRuntime}=await load(),original=childProcess.execFile;
 const identity={...processIdentity(process.pid),pid:2};
 try{
  for(const [error,stdout] of [[Error('PUBLIC_FAILURE'),' {"confirmed":true}\n'],[null,'invalid'],[null,'{"confirmed":false}\n'],[null,'{"confirmed":true,"extra":1}\n'],[null,'X'.repeat(4097)]]){
   childProcess.execFile=(file,args,options,callback)=>{assert.equal(file,'/usr/bin/python3');assert.equal(options.timeout,3500);assert.equal(options.maxBuffer,4096);assert.equal(options.killSignal,'SIGKILL');queueMicrotask(()=>callback(error,stdout,''));};
   syncBuiltinESMExports();assert.equal(await terminateOwnedRuntime(identity),false);
  }
 }finally{childProcess.execFile=original;syncBuiltinESMExports();}
});

test('poll errors and hangup without readable exit never certify cleanup',()=>{
 for(const mode of ['error','hangup','missing']){
  const code=`import os,runpy,sys,select,signal
namespace=runpy.run_path(${JSON.stringify(helper)})
g=namespace['main'].__globals__
identity={'pid':2147483647,'startTime':'1','bootId':'00000000-0000-0000-0000-000000000001'}
state={'elapsed':0.0,'signals':[]}
class FakeBudget:
 def elapsed(self): return state['elapsed']
class FakePoll:
 def register(self,*args): pass
 def poll(self,timeout=0):
  state['elapsed']+=timeout/1000
  return [(1,select.POLLERR|select.POLLIN if ${JSON.stringify(mode)}=='error' else select.POLLHUP)]
g['Budget']=FakeBudget
g['current_identity']=lambda pid:None if ${JSON.stringify(mode)}=='missing' else identity
os.pidfd_open=lambda *args:os.open('/dev/null',os.O_RDONLY)
select.poll=FakePoll
signal.pidfd_send_signal=lambda fd,sig:state['signals'].append(sig)
sys.argv=[${JSON.stringify(helper)},'--identity',__import__('json').dumps(identity)]
assert g['main']()==1
assert state['signals']==([] if ${JSON.stringify(mode)} in ['error','missing'] else [signal.SIGTERM,signal.SIGKILL])
`;
  const result=python(['-c',code]);assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout.trim(),'{"confirmed":false}');
  assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_UNCONFIRMED');
 }
});

test('helper rejects its own PID before attempting any pidfd operation',()=>{
 const code=`import os,runpy,sys,json
ns=runpy.run_path(${JSON.stringify(helper)})
os.pidfd_open=lambda *args:(_ for _ in ()).throw(AssertionError('pidfd must not open'))
sys.argv=[${JSON.stringify(helper)},'--identity',json.dumps({'pid':os.getpid(),'startTime':'1','bootId':'00000000-0000-0000-0000-000000000001'})]
assert ns['main']()==2
`;
 const result=python(['-c',code]);assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,'');assert.equal(result.stderr.trim(),'RUNTIME_TERMINATION_REFUSED');
});


test('platform-neutral contract refuses an unsupported adapter without Linux execution',async()=>{
 const {terminateOwnedRuntime,runtimeTerminationSupport}=await load();
 const descriptor=Object.getOwnPropertyDescriptor(process,'platform');
 try{
  Object.defineProperty(process,'platform',{...descriptor,value:'win32'});
  assert.equal(await terminateOwnedRuntime({handle:'not implemented'}),false);
  assert.deepEqual(runtimeTerminationSupport(),{supported:false,reason:'NATIVE_PROCESS_CONTROL_UNAVAILABLE'});
 }finally{Object.defineProperty(process,'platform',descriptor);}
});
