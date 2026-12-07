import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Developer diagnostic only. No model, provider, credential or native launcher.
export const PROFILE_TESTS=Object.freeze([
  'tests/cgroup-memory.test.mjs','tests/capacity-boundaries.test.mjs',
  'tests/thermal-admission.test.mjs','tests/fallback-policy.test.mjs',
  'tests/routing-trace.test.mjs','tests/graph-executor.test.mjs',
  'tests/shared-interaction-budget.test.mjs','tests/project-memory-store.test.mjs',
  'tests/project-memory-sizing.test.mjs'
]);
export const RECEIPT_MARKER='CHLOQ_CONSTRAINT_RECEIPT ';
const MiB=1024**2,ownerLabel='org.chloq.constraint-owner';
const self=fileURLToPath(import.meta.url);

export function profileSpec(cpus=2,mode='software') {
  if(![2,4].includes(cpus)||!['software','oom-control'].includes(mode))throw Error('CONSTRAINT_PROFILE_INVALID');
  // Eight control/cleanup commands at10s each plus90s workload: at most170s
  // of command waits per container. This is not a hard bound on host filesystem I/O.
  return {cpus,mode,memoryBytes:(mode==='software'?4096:192)*MiB,pidsMax:128,deadlineMs:90000};
}
export function assertObservation(o,s) {
  if(!o||o.membership!=='0::/'||o.memoryMaxBytes!==s.memoryBytes||o.swapMaxBytes!==0||o.swapBytes!==0
    ||!Number.isSafeInteger(o.cpu?.quotaMicros)||!Number.isSafeInteger(o.cpu?.periodMicros)
    ||o.cpu.periodMicros<=0||o.cpu.quotaMicros!==s.cpus*o.cpu.periodMicros||o.pidsMax!==s.pidsMax)
    throw Error('CONSTRAINT_LIMITS_UNPROVED');
  if(o.uid!==1000||o.capEff!=='0000000000000000'||o.cgroupWritable!==false
    ||!Array.isArray(o.forbiddenDevices)||o.forbiddenDevices.length||o.dockerSocketPresent!==false)
    throw Error('CONSTRAINT_ISOLATION_UNPROVED');
  const counter=n=>Number.isSafeInteger(n)&&n>=0;
  if(!counter(o.memoryBytes)||!counter(o.memoryPeakBytes)
    ||!['oom','oom_kill'].every(key=>counter(o.events?.[key]))
    ||!['usage_usec','nr_periods','nr_throttled','throttled_usec'].every(key=>counter(o.cpuStat?.[key])))
    throw Error('CONSTRAINT_COUNTERS_UNPROVED');
}
export function assertSoftwareOutcome(before,after,tests) {
  for(const key of ['oom','oom_kill']) {
    if(!Number.isSafeInteger(before?.events?.[key])||!Number.isSafeInteger(after?.events?.[key])
      ||after.events[key]<before.events[key])throw Error('CONSTRAINT_COUNTER_REGRESSION');
    if(after.events[key]>before.events[key])throw Error('CONSTRAINT_SOFTWARE_OOM');
  }
  if(tests?.code!==0||tests.signal||tests.error)throw Error('CONSTRAINT_SOFTWARE_TESTS_FAILED');
}
export function attributeOom(before,after,child) {
  return Number.isSafeInteger(before?.oom_kill)&&before.oom_kill>=0
    &&Number.isSafeInteger(after?.oom_kill)&&after.oom_kill>before.oom_kill
    &&child?.code===null&&child.signal==='SIGKILL';
}
export function assertOwnedInspection(info,id,nonce) {
  if(!/^[a-f0-9]{64}$/.test(id)||info?.Id!==id||info.Config?.Labels?.[ownerLabel]!==nonce)
    throw Error('CONSTRAINT_OWNERSHIP_UNPROVED');
}
export function containerArguments({name,nonce,stage,image,spec:s}) {
  if(!path.isAbsolute(stage)||/[,\x00-\x1f]/.test(stage)||!/^sha256:[a-f0-9]{64}$/.test(image))
    throw Error('CONSTRAINT_CONTAINER_INPUT_INVALID');
  return ['create','--pull=never',`--name=${name}`,`--label=${ownerLabel}=${nonce}`,
    '--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges',
    '--cgroupns=private',`--pids-limit=${s.pidsMax}`,'--user=1000:1000','--init',
    `--memory=${s.memoryBytes}`,`--memory-swap=${s.memoryBytes}`,`--cpus=${s.cpus}`,
    '--ulimit=core=0','--workdir=/app','--env=HOME=/tmp/chloq-home',
    '--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=128m,mode=1777',
    '--mount',`type=bind,src=${stage},dst=/app,readonly`,
    '--entrypoint=node',image,'scripts/lib/constraint_profile.mjs','--probe',s.mode,String(s.cpus)];
}

function read(name) {
  const text=fs.readFileSync(name,'utf8');
  if(Buffer.byteLength(text)>65536)throw Error('CONSTRAINT_OBSERVATION_OVERSIZE');
  return text.trim();
}
function integer(text) {
  return /^\d+$/.test(text??'')&&Number.isSafeInteger(Number(text))?Number(text):null;
}
function counters(text) {
  const result={};
  for(const line of text.split('\n')) {
    const [key,value,extra]=line.split(/\s+/);
    if(!key||extra!==undefined||integer(value)===null||Object.hasOwn(result,key))throw Error('CONSTRAINT_COUNTER_INVALID');
    result[key]=integer(value);
  }
  return result;
}
function observe() {
  const root='/sys/fs/cgroup/',scalar=name=>integer(read(root+name));
  const [quota,period,...rest]=read(root+'cpu.max').split(/\s+/);
  if(rest.length)throw Error('CONSTRAINT_CPU_INVALID');
  let cgroupWritable=false;
  try{fs.accessSync(root+'cgroup.procs',fs.constants.W_OK);cgroupWritable=true;}catch{}
  const status=read('/proc/self/status');
  return {membership:read('/proc/self/cgroup'),memoryMaxBytes:scalar('memory.max'),
    swapMaxBytes:scalar('memory.swap.max'),cpu:{quotaMicros:integer(quota),periodMicros:integer(period)},
    pidsMax:scalar('pids.max'),uid:process.getuid(),capEff:status.match(/^CapEff:\s*(\w+)$/m)?.[1]??null,
    cgroupWritable,forbiddenDevices:fs.readdirSync('/dev').filter(x=>/^(nvidia|dri$|kfd$)/.test(x)),
    dockerSocketPresent:fs.existsSync('/var/run/docker.sock'),
    memoryBytes:scalar('memory.current'),memoryPeakBytes:scalar('memory.peak'),swapBytes:scalar('memory.swap.current'),
    events:counters(read(root+'memory.events')),cpuStat:counters(read(root+'cpu.stat'))};
}
function child(mode) {
  const p=spawn(process.execPath,[self,'--child',mode],{stdio:['ignore','pipe','pipe']});
  let stdout='',stderr='';
  p.stdout.on('data',b=>{stdout+=b;if(stdout.length>65536)p.kill('SIGKILL');});
  p.stderr.on('data',b=>{stderr+=b;if(stderr.length>65536)p.kill('SIGKILL');});
  const result=new Promise((resolve,reject)=>{
    p.once('error',reject);p.once('close',(code,signal)=>resolve({code,signal,stdout,stderr}));
  });
  // Attach immediately even while a memory child is held for measurement.
  result.catch(()=>{});
  return {p,result,get output(){return stdout;}};
}
async function memoryFixture() {
  const before=observe(),c=child('memory');
  try {
    const until=performance.now()+10000;
    while(!c.output.includes('\n')) {
      if(c.p.exitCode!==null||c.p.signalCode!==null||performance.now()>=until)throw Error('CONSTRAINT_MEMORY_CHILD_NOT_READY');
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    const held=observe(),identity=JSON.parse(c.output);
    if(identity.membership!==before.membership||!Number.isSafeInteger(identity.pid)
      ||held.memoryBytes-before.memoryBytes<96*MiB)throw Error('CONSTRAINT_DESCENDANT_ACCOUNTING_UNPROVED');
    c.p.kill('SIGTERM');const exit=await c.result;
    if(exit.signal!=='SIGTERM')throw Error('CONSTRAINT_MEMORY_CHILD_EXIT');
    return {before,held,child:identity,exit:{code:exit.code,signal:exit.signal},after:observe()};
  } finally {if(c.p.exitCode===null&&c.p.signalCode===null)c.p.kill('SIGKILL');await c.result;}
}
async function cpuFixture() {
  const before=observe(),started=performance.now(),children=[];
  try {
    for(let i=0;i<6;i++)children.push(child('cpu'));
    const exits=await Promise.all(children.map(c=>c.result));
    const after=observe();
    for(const exit of exits)if(exit.code!==0||JSON.parse(exit.stdout).membership!==before.membership)
      throw Error('CONSTRAINT_CPU_CHILD_FAILED');
    if(!Number.isSafeInteger(before.cpuStat.usage_usec)||!Number.isSafeInteger(after.cpuStat.usage_usec)
      ||after.cpuStat.usage_usec<=before.cpuStat.usage_usec)throw Error('CONSTRAINT_CPU_ACCOUNTING_UNPROVED');
    return {before,after,elapsedMs:Math.round(performance.now()-started),children:exits.map(e=>JSON.parse(e.stdout))};
  } finally {
    for(const c of children)if(c.p.exitCode===null&&c.p.signalCode===null)c.p.kill('SIGKILL');
    await Promise.allSettled(children.map(c=>c.result));
  }
}
async function probe(mode,cpus) {
  const spec=profileSpec(cpus,mode),result={version:1,mode,spec,ok:false,modelInference:'not_attempted',
    scope:'Visible namespace only; hidden ancestors and host contention may be tighter. App budget is not laptop equivalence.',
    host:{cpu:os.cpus()[0]?.model??null,kernel:os.release(),arch:os.arch(),node:process.version}};
  try {
    result.initial=observe();assertObservation(result.initial,spec);
    if(mode==='oom-control') {
      const c=child('oom'),timer=setTimeout(()=>c.p.kill('SIGKILL'),10000);
      let exit;
      try{exit=await c.result;}finally{clearTimeout(timer);}
      result.child={code:exit.code,signal:exit.signal};result.final=observe();assertObservation(result.final,spec);
      result.oomAttributed=attributeOom(result.initial.events,result.final.events,exit);
      if(!result.oomAttributed)throw Error('CONSTRAINT_OOM_NOT_PROVED');
    } else {
      const {readCgroupMemory}=await import('../../backend/cgroupMemory.js');
      const {getSystemMetrics}=await import('../../backend/hardwareVector.js');
      const {hardwareAdmission}=await import('../../backend/admission.js');
      result.productionMemory=readCgroupMemory();
      if(result.productionMemory.status!=='measured'||result.productionMemory.limitMb!==4096
        ||!Number.isFinite(result.productionMemory.availableMb))throw Error('CONSTRAINT_PRODUCTION_MEMORY_UNPROVED');
      result.hardware=await getSystemMetrics({sampleCpu:false});
      result.nativeHardwareAdmission=hardwareAdmission(result.hardware);
      result.nativeQualification='not_performed; existing runtime/model holds unchanged';
      result.memoryFixture=await memoryFixture();result.cpuFixture=await cpuFixture();
      const tests=spawnSync(process.execPath,['--test','--test-concurrency=1',...PROFILE_TESTS],
        {encoding:'utf8',timeout:70000,maxBuffer:4*1024**2});
      process.stdout.write(tests.stdout??'');process.stderr.write(tests.stderr??'');
      result.softwareTests={files:PROFILE_TESTS,code:tests.status,signal:tests.signal,error:tests.error?.code??null,
        scope:'Includes synthetic hardware fixtures; no model-quality or laptop performance result.'};
      result.final=observe();assertObservation(result.final,spec);
      assertSoftwareOutcome(result.initial,result.final,result.softwareTests);
    }
    result.ok=true;
  } catch(error) {result.error=String(error.message);try{result.final=observe();}catch{result.final=null;}process.exitCode=1;}
  process.stdout.write(RECEIPT_MARKER+JSON.stringify(result)+'\n');
}
if(process.argv[1]&&path.resolve(process.argv[1])===self) {
  if(process.argv[2]==='--probe')await probe(process.argv[3],Number(process.argv[4]));
  else if(process.argv[2]==='--child') {
    const mode=process.argv[3],identity=()=>JSON.stringify({pid:process.pid,membership:read('/proc/self/cgroup')})+'\n';
    if(mode==='cpu') {
      const until=performance.now()+2000;let n=0;while(performance.now()<until)n=Math.sqrt(n+1);
      process.stdout.write(identity());
    } else if(mode==='memory') {
      const buffer=Buffer.alloc(128*MiB,0x5a);process.stdout.write(identity());
      setInterval(()=>{if(buffer[0]!==0x5a)process.exit(18);},1000);
    } else if(mode==='oom') {
      const buffers=[];
      for(let i=0;i<48;i++){buffers.push(Buffer.alloc(8*MiB,0x7b));await new Promise(resolve=>setTimeout(resolve,5));}
      process.exitCode=17; // No memcg OOM is a failed negative control.
    } else throw Error('CONSTRAINT_CHILD_INVALID');
  } else throw Error('CONSTRAINT_MODE_INVALID');
}
