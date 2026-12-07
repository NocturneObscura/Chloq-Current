import {copyAssetFixture} from './fixtures/model-assets-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {processIdentity,sameProcess} from '../backend/processIdentity.js';
import {superviseRuntimeOwner} from '../backend/runtimeOwnerGuard.js';

const isRunning=identity=>{
  try {
    const stat=fs.readFileSync(`/proc/${identity.pid}/stat`,'utf8');
    return !['Z','X'].includes(stat.slice(stat.lastIndexOf(')')+2).split(' ')[0])
      &&sameProcess(identity,processIdentity(identity.pid));
  } catch {return false;}
};
const waitFor=async(predicate)=>{
  const deadline=performance.now()+5000;
  while(performance.now()<deadline){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,20));}
  throw new Error('Owned fixture transition timeout');
};

test('unavailable owned-child identity cannot leave the dedicated guard waiting forever',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-guard-observation-'));
  const pidFile=path.join(directory,'runtime.pid');
  let guard,identity;
  const code=`import fs from 'node:fs';
    import {superviseRuntimeOwner} from './backend/runtimeOwnerGuard.js';
    import {processIdentity} from './backend/processIdentity.js';
    try {await superviseRuntimeOwner({owner:processIdentity(process.pid),
      executable:'/usr/bin/sleep',args:['60'],pidFile:${JSON.stringify(pidFile)},
      onReady:child=>{const original=fs.readFileSync;
        fs.readFileSync=(file,...args)=>{if(file==='/proc/'+child.pid+'/stat')throw Error('Synthetic observation failure');
          return original(file,...args);};throw Error('Synthetic registration failure');}});
      process.exit(2);
    } catch {process.exit(1);}`;
  try {
    guard=spawn(process.execPath,['--input-type=module','-e',code],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:'ignore'});
    await waitFor(()=>fs.existsSync(`${pidFile}.identity`));
    identity=JSON.parse(fs.readFileSync(`${pidFile}.identity`,'utf8'));
    // This observer does not share the injected read failure in the guard.
    await waitFor(()=>guard.exitCode!==null||guard.signalCode!==null);
    assert.equal(guard.exitCode,1);
    await waitFor(()=>!isRunning(identity));
  } finally {
    // Kill only the directly spawned fixture guard; kernel pdeath stops its child.
    if(guard&&guard.exitCode===null&&guard.signalCode===null)guard.kill('SIGKILL');
    if(guard&&guard.exitCode===null&&guard.signalCode===null)await new Promise(resolve=>guard.once('exit',resolve));
    if(identity)await waitFor(()=>!isRunning(identity));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('actual dedicated guard exits on unconfirmed cleanup and pdeath stops its fixed dummy runtime',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-guard-cli-observation-'));
  const root=fileURLToPath(new URL('..',import.meta.url));
  copyAssetFixture(directory);
  for(const sub of ['scripts','backend','logs','models/3b'])fs.mkdirSync(path.join(directory,sub),{recursive:true});
  for(const file of ['scripts/runtime_owner_guard.mjs','backend/runtimeOwnerGuard.js',
    'backend/processIdentity.js','backend/elapsedBudget.js'])fs.copyFileSync(path.join(root,file),path.join(directory,file));
  fs.writeFileSync(path.join(directory,'package.json'),'{"type":"module"}');
  fs.writeFileSync(path.join(directory,'serve'),'setInterval(()=>{},1000);');
  const moduleFile=path.join(directory,'backend/runtimeOwnerGuard.js');
  const source=fs.readFileSync(moduleFile,'utf8');
  const anchor='onReady({...identity,owner,guard});';
  assert.equal(source.split(anchor).length,2);
  fs.writeFileSync(moduleFile,source.replace(anchor,`${anchor}
    const originalRead=fs.readFileSync;
    fs.readFileSync=(file,...args)=>{if(file==='/proc/'+identity.pid+'/stat')throw Error('Synthetic observation failure');
      return originalRead(file,...args);};throw Error('Synthetic registration failure');`));
  let guard,identity;
  try {
    guard=spawn(process.execPath,[path.join(directory,'scripts/runtime_owner_guard.mjs'),String(process.pid),
      process.execPath,'serve','--model',path.join(directory,'models/3b/smollm3-3b-q4_k_m.gguf')],{
      cwd:directory,stdio:'ignore',env:{...process.env,CHLOQ_LLAMA_BIN:process.execPath,CHLOQ_RUNTIME_OWNER_ID:JSON.stringify(processIdentity(process.pid))}});
    const pidFile=path.join(directory,'logs/llama-server.pid');
    await waitFor(()=>fs.existsSync(`${pidFile}.identity`));
    identity=JSON.parse(fs.readFileSync(`${pidFile}.identity`,'utf8'));
    await waitFor(()=>guard.exitCode!==null||guard.signalCode!==null);
    assert.equal(guard.exitCode,1);
    await waitFor(()=>!isRunning(identity));
  } finally {
    if(guard&&guard.exitCode===null&&guard.signalCode===null)guard.kill('SIGKILL');
    if(guard&&guard.exitCode===null&&guard.signalCode===null)await new Promise(resolve=>guard.once('exit',resolve));
    if(identity)await waitFor(()=>!isRunning(identity));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

for(const signal of ['SIGSEGV','SIGABRT','SIGKILL'])test(`owned dummy signal ${signal} is reported distinctly without orphaning`,async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-child-signal-'));
  let identity,ready,rejectReady;
  const registered=new Promise((resolve,reject)=>{ready=resolve;rejectReady=reject;});
  const supervision=superviseRuntimeOwner({owner:processIdentity(process.pid),
    executable:'/usr/bin/prlimit',args:['--core=0','--','/usr/bin/sleep','60'],
    pidFile:path.join(directory,'runtime.pid'),onReady:value=>{identity=value;ready();}});
  supervision.catch(rejectReady);
  try{
    await registered;
    await waitFor(()=>{
      try{return fs.realpathSync(`/proc/${identity.pid}/exe`)==='/usr/bin/sleep';}catch{return false;}
    });
    assert.ok(sameProcess(identity,processIdentity(identity.pid)));
    process.kill(identity.pid,signal);
    const result=await supervision;
    assert.equal(result.code,null);assert.equal(result.signal,signal);
    assert.equal(result.ownerLost,false);assert.equal(isRunning(identity),false);
  }finally{
    if(identity&&isRunning(identity))process.kill(identity.pid,'SIGKILL');
    await supervision.catch(()=>{});
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('owner loss rescues a stopped owned child that cannot process TERM',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-owner-hang-'));
  const pidFile=path.join(directory,'runtime.pid');
  const owner=spawn('/usr/bin/sleep',['60'],{stdio:'ignore'});
  let guard,identity;
  try{
    await new Promise((resolve,reject)=>{owner.once('spawn',resolve);owner.once('error',reject);});
    const code=`import {superviseRuntimeOwner} from './backend/runtimeOwnerGuard.js';
      const result=await superviseRuntimeOwner({owner:${JSON.stringify(processIdentity(owner.pid))},
        executable:'/usr/bin/sleep',args:['60'],pidFile:${JSON.stringify(pidFile)}});
      process.exitCode=result.ownerLost&&result.signal==='SIGKILL'?0:1;`;
    guard=spawn(process.execPath,['--input-type=module','-e',code],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:'ignore'});
    await waitFor(()=>fs.existsSync(`${pidFile}.identity`));
    identity=JSON.parse(fs.readFileSync(`${pidFile}.identity`,'utf8'));
    await waitFor(()=>{
      try{return fs.realpathSync(`/proc/${identity.pid}/exe`)==='/usr/bin/sleep';}catch{return false;}
    });
    assert.ok(sameProcess(identity,processIdentity(identity.pid)));
    process.kill(identity.pid,'SIGSTOP');
    owner.kill('SIGTERM');
    await waitFor(()=>!isRunning(identity));
    await waitFor(()=>guard.exitCode!==null);
    assert.equal(guard.exitCode,0);
  }finally{
    if(identity&&isRunning(identity))process.kill(identity.pid,'SIGKILL');
    for(const child of [guard,owner].filter(Boolean))if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
    await Promise.all([guard,owner].filter(Boolean).map(child=>child.exitCode!==null||child.signalCode!==null
      ?Promise.resolve():new Promise(resolve=>child.once('exit',resolve))));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

for(const crash of ['owner','guard'])test(`owned dummy runtime stops after ${crash} SIGKILL`,async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-owner-crash-'));
  const pidFile=path.join(directory,'runtime.pid');
  const owner=spawn('/usr/bin/sleep',['60'],{stdio:'ignore'});
  let guard,identity,errors='';
  try {
    await new Promise((resolve,reject)=>{owner.once('spawn',resolve);owner.once('error',reject);});
    const ownerIdentity=processIdentity(owner.pid);
    const code=`import {superviseRuntimeOwner} from './backend/runtimeOwnerGuard.js';
      const result=await superviseRuntimeOwner({owner:${JSON.stringify(ownerIdentity)},executable:'/usr/bin/sleep',
        args:['60'],pidFile:${JSON.stringify(pidFile)}});process.exitCode=result.ownerLost?0:result.code??0;`;
    guard=spawn(process.execPath,['--input-type=module','-e',code],{
      cwd:fileURLToPath(new URL('..',import.meta.url)),stdio:['ignore','ignore','pipe']});
    guard.stderr.on('data',chunk=>errors+=chunk);
    await waitFor(()=>fs.existsSync(pidFile));
    identity=JSON.parse(fs.readFileSync(`${pidFile}.identity`,'utf8'));
    assert.ok(sameProcess(identity.owner,ownerIdentity));
    assert.ok(sameProcess(identity.guard,processIdentity(guard.pid)));
    await waitFor(()=>{
      try{return fs.realpathSync(`/proc/${identity.pid}/exe`)==='/usr/bin/sleep';}catch{return false;}
    });
    assert.equal(isRunning(identity),true);
    if(crash==='owner')owner.kill('SIGKILL');else guard.kill('SIGKILL');
    await waitFor(()=>!isRunning(identity));
    await waitFor(()=>guard.exitCode!==null||guard.signalCode!==null);
    if(crash==='owner')assert.equal(guard.exitCode,0,errors);
  } finally {
    // Only fixture-owned verified child identities are eligible for rescue.
    if(identity&&isRunning(identity))process.kill(identity.pid,'SIGKILL');
    if(guard&&guard.exitCode===null&&guard.signalCode===null)guard.kill('SIGTERM');
    if(owner.exitCode===null&&owner.signalCode===null)owner.kill('SIGTERM');
    await Promise.all([guard,owner].filter(Boolean).map(child=>child.exitCode!==null||child.signalCode!==null
      ?Promise.resolve():new Promise(resolve=>child.once('exit',resolve))));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});

test('shell launcher registers the guarded child, and owner death clears both owned processes',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-guard-launch-'));
  const root=fileURLToPath(new URL('..',import.meta.url));
  copyAssetFixture(directory);
  for(const sub of ['scripts/lib','backend','logs','models/3b'])fs.mkdirSync(path.join(directory,sub),{recursive:true});
  for(const file of ['scripts/start_model_server.sh','scripts/runtime_owner_guard.mjs',
    'scripts/lib/trial_runtime_gate.mjs','scripts/verify_models.mjs',
    'backend/runtimeOwnerGuard.js','backend/processIdentity.js','backend/elapsedBudget.js'])fs.copyFileSync(path.join(root,file),path.join(directory,file));
  fs.writeFileSync(path.join(directory,'package.json'),'{"type":"module"}');
  const modelBytes='GGUF public dummy fixture, never loaded';
  fs.writeFileSync(path.join(directory,'models/3b/smollm3-3b-q4_k_m.gguf'),modelBytes);
  const modelRegistry=JSON.parse(fs.readFileSync(path.join(directory,'backend/models.json')));
  modelRegistry.tiers['3B'].sha256=(await import('node:crypto')).createHash('sha256').update(modelBytes).digest('hex');
  fs.writeFileSync(path.join(directory,'backend/models.json'),JSON.stringify(modelRegistry));
  // A small fixed executable exercises the production identity hash limit.
  // Python interprets "serve" as this reviewed dummy script; no model is loaded.
  const dummyRuntime=fs.realpathSync('/usr/bin/python3');
  fs.writeFileSync(path.join(directory,'serve'),'import time\nwhile True: time.sleep(1)\n');
  const owner=spawn('/usr/bin/sleep',['60'],{stdio:'ignore'});
  let identity;
  try {
    await new Promise((resolve,reject)=>{owner.once('spawn',resolve);owner.once('error',reject);});
    const mismatch=spawnSync('bash',[path.join(directory,'scripts/start_model_server.sh'),'3B'],{
      cwd:directory,encoding:'utf8',timeout:10000,env:{...process.env,CHLOQ_LLAMA_BIN:dummyRuntime,
        CHLOQ_RUNTIME_OWNER_PID:String(owner.pid),CHLOQ_RUNTIME_OWNER_ID:JSON.stringify({...processIdentity(owner.pid),startTime:'0'}),
        CHLOQ_LOW_MEMORY_PROFILE:'0',CHLOQ_REASONING_STUDY:'0',CHLOQ_EXPERIMENTAL_LOW_CPU:'0',CHLOQ_EXPERIMENTAL_K_CACHE:'f16'}});
    assert.notEqual(mismatch.status,0);
    assert.equal(fs.existsSync(path.join(directory,'logs/llama-server.pid')),false,'mismatched owner must not start a child');
    const result=spawnSync('bash',[path.join(directory,'scripts/start_model_server.sh'),'3B'],{
      cwd:directory,encoding:'utf8',timeout:10000,env:{...process.env,CHLOQ_LLAMA_BIN:dummyRuntime,
        CHLOQ_RUNTIME_OWNER_PID:String(owner.pid),CHLOQ_RUNTIME_OWNER_ID:JSON.stringify(processIdentity(owner.pid)),
        CHLOQ_LOW_MEMORY_PROFILE:'0',CHLOQ_REASONING_STUDY:'0',
        CHLOQ_EXPERIMENTAL_LOW_CPU:'0',CHLOQ_EXPERIMENTAL_K_CACHE:'f16'}});
    assert.equal(result.status,0,result.stderr);
    const pidFile=path.join(directory,'logs/llama-server.pid');
    identity=JSON.parse(fs.readFileSync(`${pidFile}.identity`,'utf8'));
    assert.equal(Number(fs.readFileSync(pidFile,'utf8')),identity.pid);
    assert.match(result.stdout,new RegExp(`PID ${identity.pid}\\.`));
    assert.notEqual(identity.pid,identity.guard.pid);
    await waitFor(()=>isRunning(identity)&&fs.realpathSync(`/proc/${identity.pid}/exe`)===dummyRuntime);
    owner.kill('SIGKILL');
    await waitFor(()=>!isRunning(identity)&&!isRunning(identity.guard));
  } finally {
    if(owner.exitCode===null&&owner.signalCode===null)owner.kill('SIGTERM');
    if(identity?.guard&&isRunning(identity.guard))process.kill(identity.guard.pid,'SIGTERM');
    if(identity&&isRunning(identity))await waitFor(()=>!isRunning(identity));
    if(owner.exitCode===null&&owner.signalCode===null)await new Promise(resolve=>owner.once('exit',resolve));
    fs.rmSync(directory,{recursive:true,force:true});
  }
});
