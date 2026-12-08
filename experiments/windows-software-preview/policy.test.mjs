import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const mode='CHLOQ_WINDOWS_SOFTWARE_PREVIEW';
const dir=fileURLToPath(new URL('./', import.meta.url));
async function load(file,{platform='win32',flag,extras={}}={},mocks={}){
  const process={platform,arch:'x64',env:{...extras,...(flag===undefined?{}:{[mode]:flag})},versions:{node:'24.22.3'},cwd:()=>'/fixture'};
  const context=vm.createContext({process,console,clearTimeout,setTimeout});
  const src=fs.readFileSync(path.resolve(dir,'../../backend',file),'utf8');
  const m=new vm.SourceTextModule(src,{context,identifier:new URL('file://'+path.resolve(dir,'../../backend',file)).href, initializeImportMeta(meta,module){meta.url=module.identifier;}});
  await m.link(name=>{
    const bindings=mocks[name]??mocks[name.replace(/^node:/,'')];
    assert.ok(bindings,name);
    return new vm.SyntheticModule(Object.keys(bindings),function(){
      for(const [k,v] of Object.entries(bindings))this.setExport(k,v);
    },{context});
  });
  await m.evaluate();
  return {api:m.namespace,process};
}
const missing=()=>{throw Object.assign(Error('missing'),{code:'ENOENT'});};
const readinessMocks={
  fs:{default:{statSync:missing,lstatSync:missing}},
  './modelAssets.js':{resolveModelAssets:()=>({runtimePath:'/fixture/absent',tiers:{'3B':{files:[{path:'/fixture/model'}]}}})},
  '../scripts/lib/trial_runtime_gate.mjs':{boundedRuntimeIdentity:()=>{throw Error('unexpected inspection');},runtimeLaunchHold:()=>null}
};
const readinessInput={projectRoot:'/fixture',registry:{runtime:{provider:'llama.cpp',endpoint:'http://127.0.0.1:8080'},tiers:{'3B':{path:'/fixture/model',estimatedResidentMb:1000}}}};
test('explicit Windows mode enables only app prerequisites; other opt-ins and non-loopback refuse',async()=>{
  for(const flag of [undefined,'0','true','1']){
    const {api}=await load('readinessReport.js',{flag,extras:{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:'1'}},readinessMocks);
    const app=api.collectReadiness({...readinessInput,profile:'app'});
    assert.equal(app.ready,flag==='1');
    assert.equal(app.localInferenceReady,false);
    assert.equal(app.reservationAcquired,false);
    assert.equal(app.runtime.state,'missing');assert.equal(app.model.state,'missing');
    const local=api.collectReadiness({...readinessInput,profile:'local',nativeRuntimeSupport:{supported:true}});
    assert.equal(local.ready,false); assert.equal(local.localInferenceReady,false);
    assert.equal(local.checks.find(o=>o.id==='platform').status,'unavailable');
    assert.equal(api.collectReadiness({...readinessInput,profile:'app',host:'0.0.0.0'}).ready,false);
  }
  const {api}=await load('readinessReport.js',{platform:'linux'},readinessMocks);
  assert.equal(api.collectReadiness({...readinessInput,profile:'app'}).ready,true);
});

test('software-only opt-in skips optional WMI without fake sensors, other Windows modes still sample',async()=>{
  for(const flag of [undefined,'0','true','1']){
    const calls=[];
    const {api}=await load('hardwareVector.js',{flag,extras:{SystemRoot:'C:'+String.fromCharCode(92)+'Windows'}},{
      os:{default:{totalmem:()=>8*1024**3,freemem:()=>4*1024**3,cpus:()=>[],availableParallelism:()=>4,loadavg:()=>[0]}},
      fs:{default:{statfsSync:()=>null}},path:{default:path},
      child_process:{execFile:(executable,args,options,done)=>{calls.push({executable,args,options});done(null,'{"zone":3100,"charge":75,"status":2}');}},
      './admission.js':{observedCpuTemperature:()=>null,observedAvailableRam:()=>null},
      './memoryTelemetry.js':{memoryTelemetrySnapshot:()=>null},
      './cgroupMemory.js':{readCgroupMemory:()=>({status:'not_applicable'}),constrainMemory:value=>({...value,status:'measured'})},
    });
    const metrics=await api.getSystemMetrics({sampleCpu:false});
    assert.equal(metrics.ram_total_mb,8192);assert.equal(metrics.ram_available_mb,4096);
    assert.equal(metrics.cpu_temp_celsius,null);
    assert.equal(calls.length,flag==='1'?0:1);
    assert.equal(metrics.windows_thermal_zone_celsius,flag==='1'?null:36.9);
    assert.equal(metrics.battery_percent,flag==='1'?null:75);
    assert.equal(metrics.is_plugged_in, flag==='1'?null:true);
  }
});

test('Windows opted-in package can never grant cloud/web even if config is true or reloaded',async()=>{
  for(const [platform,flag,blocked] of [['win32','1',true],['win32','0',false],['win32','true',false],['win32',undefined,false],['linux','1',false]]){
    const {api,process}=await load('config.js',{platform,flag},{
      fs:{default:{readFileSync:()=>JSON.stringify({webSearch:{enabled:true},outbound:{cloud:true}})}},
      path:{default:path}, url:{fileURLToPath}
    });
    assert.equal(api.getConfig().webSearch.enabled,!blocked);
    assert.equal(api.getConfig().outbound.cloud,!blocked);
    if(blocked){
      // Later reload or environment change may not widen a package session.
      delete process.env[mode];
      api.loadConfig();
    }
    for(const provider of ['cloud','web']){
      if(blocked)assert.throws(()=>api.assertOutboundConfigured(provider),{code:'OUTBOUND_CONFIG_DENIED'});
      else assert.doesNotThrow(()=>api.assertOutboundConfigured(provider));
    }
  }
});

test('verified package map returns exact manifest bytes with no overlays and rejects tampered/missing material',()=>{
  const src=fs.readFileSync(path.join(dir,'bootstrap.template.cjs'),'utf8');
  const notice=Buffer.from('inert notice fixture');
  const sha=b=>createHash('sha256').update(b).digest('hex');
  const files=new Map(['backend/config.js','backend/config.json','backend/server.js','backend/readinessReport.js','backend/hardwareVector.js']
    .map((name,index)=>[name,Buffer.from('inert authorized fixture '+index)]));
  const revision='5af0c51823230e64035a48f9c6c1f95088a838ea';
  function check(items,expected){
    const manifest=Buffer.from(JSON.stringify({sourceRevision:revision,files:[...items].map(([p,b])=>({path:p,bytes:b.length,sha256:sha(b)})),totalBytes:[...items.values()].reduce((n,b)=>n+b.length,0)}));
    const view={manifestHash:sha(manifest),baseRevision:revision,files:items.size,totalBytes:JSON.parse(manifest).totalBytes};
    const code=src.slice(src.indexOf('const verifiedBuild='),src.indexOf('function safeParent('));
    const ctx=vm.createContext({Buffer,sea:{},createHash});
    vm.runInContext(code.replace('__CHLOQ_VERIFIED_BUILD__',()=>JSON.stringify(view)).replace(/const licenseHash='[a-f0-9]{64}'/,()=> 'const licenseHash='+JSON.stringify(sha(notice)))+';globalThis.verify=verifiedAssets;',ctx);
    return ctx.verify(name=>name==='release-manifest.json'?manifest:expected.get(name),notice);
  }
  const packaged=check(files,files);
  for(const [name,bytes] of files)assert.equal(packaged.get(name),bytes);
  const tampered=new Map(files);tampered.set('backend/server.js',Buffer.from('tampered'));
  assert.throws(()=>check(files,tampered),{code:'SHELL_PAYLOAD_MISMATCH'});
  const missing=new Map(files);missing.delete('backend/server.js');
  assert.throws(()=>check(missing,missing),{code:'SHELL_REQUIRED_FILE_MISSING'});
  assert.doesNotMatch(src,/shutdown-phase-probe|windows-app-readiness|software-hardware-readings|instrumented-server/);
});
