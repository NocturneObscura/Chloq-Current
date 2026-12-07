import test from 'node:test';
import assert from 'node:assert/strict';
const load=async()=>{try{return await import('../scripts/lib/constraint_profile.mjs');}catch(error){assert.fail('Real constraint-profile contract is missing: '+error.code);}};
const valid=()=>({membership:'0::/',memoryMaxBytes:4096*1024**2,swapMaxBytes:0,swapBytes:0,
  cpu:{quotaMicros:200000,periodMicros:100000},pidsMax:128,uid:1000,capEff:'0000000000000000',
  cgroupWritable:false,forbiddenDevices:[],dockerSocketPresent:false,memoryBytes:64*1024**2,memoryPeakBytes:64*1024**2,
  events:{oom:0,oom_kill:0},cpuStat:{usage_usec:1,nr_periods:1,nr_throttled:0,throttled_usec:0}});

test('workload refuses unknown, ignored or mismatched kernel caps before work',async()=>{
  const {profileSpec,assertObservation}=await load(),spec=profileSpec(2,'software');
  assert.doesNotThrow(()=>assertObservation(valid(),spec));
  for(const change of [{memoryMaxBytes:null},{memoryMaxBytes:8*1024**3},{swapMaxBytes:null},{swapMaxBytes:1024},
    {swapBytes:1},{cpu:{quotaMicros:400000,periodMicros:100000}},{cpu:{quotaMicros:null,periodMicros:100000}},
    {pidsMax:null},{membership:'0::/other'},{uid:0},{capEff:'0000000000000001'},
    {cgroupWritable:true},{forbiddenDevices:['dri']},{dockerSocketPresent:true}])
    assert.throws(()=>assertObservation({...valid(),...change},spec),/CONSTRAINT_/);
});
test('no-swap application and tiny OOM control are separate fixed budgets, CPU choice is bounded',async()=>{
  const {profileSpec}=await load();
  assert.equal(profileSpec(4,'software').memoryBytes,4096*1024**2);
  assert.equal(profileSpec(2,'oom-control').memoryBytes,192*1024**2);
  for(const cpu of [0,1,8,NaN,'2',Infinity])assert.throws(()=>profileSpec(cpu,'software'));
  assert.throws(()=>profileSpec(2,'native'));
});
test('child OOM requires lifecycle AND kernel event evidence, never merely exit137 or Docker flag',async()=>{
  const {attributeOom}=await load();
  const before={oom_kill:2,oom:2},after={oom_kill:3,oom:3};
  assert.equal(attributeOom(before,after,{code:null,signal:'SIGKILL'}),true);
  for(const [b,a,c] of [[before,before,{code:137,signal:null}],[before,after,{code:137,signal:null}],
    [before,{oom_kill:null,oom:3},{code:null,signal:'SIGKILL'}],[before,{oom_kill:1,oom:3},{code:null,signal:'SIGKILL'}],
    [before,after,{code:17,signal:null}]])assert.equal(attributeOom(b,a,c),false);
});
test('container configuration bounds descendants and exposes only staged public code',async()=>{
  const {profileSpec,containerArguments}=await load();
  const args=containerArguments({name:'chloq-constraint-public',nonce:'public-nonce',stage:'/tmp/public-stage',
    image:'sha256:'+'a'.repeat(64),spec:profileSpec(2,'software')});
  for(const value of ['--pull=never','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
    '--cgroupns=private','--pids-limit=128','--user=1000:1000','--memory=4294967296','--memory-swap=4294967296','--cpus=2'])
    assert.ok(args.includes(value),value);
  assert.equal(args.some(x=>/privileged|network=host|docker.sock|\/home\//.test(x)),false);
  assert.ok(args.includes('type=bind,src=/tmp/public-stage,dst=/app,readonly'));
  assert.equal(args.includes('--rm'),false);
});
test('cleanup authority binds the full observed ID and fresh owner nonce',async()=>{
  const {assertOwnedInspection}=await load(),id='b'.repeat(64),nonce='public-nonce';
  const info={Id:id,Config:{Labels:{'org.chloq.constraint-owner':nonce}}};
  assert.doesNotThrow(()=>assertOwnedInspection(info,id,nonce));
  for(const changed of [{...info,Id:'c'.repeat(64)},{...info,Config:{Labels:{}}},null])
    assert.throws(()=>assertOwnedInspection(changed,id,nonce),/CONSTRAINT_OWNERSHIP/);
});

test('unreadable aggregate usage, peak, OOM or CPU counters cannot pass pre-work observation',async()=>{
  const {profileSpec,assertObservation}=await load();
  for(const change of [{memoryBytes:null},{memoryPeakBytes:null},{memoryBytes:-1},{events:{}},
    {events:{oom:0,oom_kill:null}},{cpuStat:{}},{cpuStat:{...valid().cpuStat,throttled_usec:null}}])
    assert.throws(()=>assertObservation({...valid(),...change},profileSpec(2,'software')),/CONSTRAINT_/);
});
test('application OOM or counter regression fails the software run even when tests exit zero',async()=>{
  const module=await load();assert.equal(typeof module.assertSoftwareOutcome,'function');
  const {assertSoftwareOutcome}=module;
  const tests={code:0,signal:null,error:null};
  assert.doesNotThrow(()=>assertSoftwareOutcome(valid(),valid(),tests));
  for(const change of [{events:{oom:1,oom_kill:0}},{events:{oom:1,oom_kill:1}}])
    assert.throws(()=>assertSoftwareOutcome(valid(),{...valid(),...change},tests),/CONSTRAINT_SOFTWARE_OOM/);
  assert.throws(()=>assertSoftwareOutcome({...valid(),events:{oom:2,oom_kill:2}},valid(),tests),/CONSTRAINT_COUNTER_REGRESSION/);
  for(const bad of [{...tests,code:1},{...tests,signal:'SIGTERM'},{...tests,error:'ETIMEDOUT'}])
    assert.throws(()=>assertSoftwareOutcome(valid(),valid(),bad),/CONSTRAINT_SOFTWARE_TESTS_FAILED/);
});

test('diagnostic workload leaves room for bounded Docker control and cleanup below180seconds',async()=>{
 const {profileSpec}=await load();
 assert.ok(profileSpec(2,'software').deadlineMs+8*10000<=180000);
});
