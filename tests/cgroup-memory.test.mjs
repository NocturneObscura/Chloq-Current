import test from 'node:test';
import assert from 'node:assert/strict';
const api=async()=>{try{return await import('../backend/cgroupMemory.js');}catch(e){assert.fail('cgroup memory admission reader missing: '+e.code);}};
const MiB=1024**2;
function fixture(group='/suite/child'){
  const files=new Map([['/proc/self/cgroup',`0::${group}\n`],['/sys/fs/cgroup/cgroup.controllers','cpu memory pids'],
    ['/sys/fs/cgroup/memory.max','max'],['/sys/fs/cgroup/memory.current','0']]);
  for(const dir of ['/suite','/suite/child']){
    files.set('/sys/fs/cgroup'+dir+'/memory.max',String(8192*MiB));
    files.set('/sys/fs/cgroup'+dir+'/memory.current',String(1024*MiB));
  }
  return {files,readFile(file){if(!files.has(file))throw Object.assign(Error('missing'),{code:'ENOENT'});return files.get(file);}};
}
test('8GiB child and tighter ancestor constrain host RAM without swap or cache credit',async()=>{
  const r=await api(),f=fixture();f.files.set('/sys/fs/cgroup/suite/memory.max',String(6000*MiB));f.files.set('/sys/fs/cgroup/suite/memory.current',String(4500*MiB));
  const c=r.readCgroupMemory({readFile:f.readFile,platform:'linux'});
  assert.equal(c.status,'measured');assert.equal(c.limitMb,6000);assert.equal(c.availableMb,1500);
  const effective=r.constrainMemory({totalMb:32768,availableMb:31000,swapFreeMb:99999},c);
  assert.equal(effective.availableMb,1500);assert.equal(effective.totalMb,6000);
  assert.equal(r.constrainMemory({totalMb:32768,availableMb:700},c).availableMb,700);
  assert.ok(!JSON.stringify(c).includes('/suite'));
});
test('private namespace root, exact floor, exhaustion and unlimited hierarchy',async()=>{
  const r=await api(),f=fixture('/');f.files.set('/sys/fs/cgroup/memory.max',String(8192*MiB));
  f.files.set('/sys/fs/cgroup/memory.current',String((8192-900)*MiB));
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).availableMb,900);
  f.files.set('/sys/fs/cgroup/memory.current',String((8192-900)*MiB-1));
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).availableMb,900);
  f.files.set('/sys/fs/cgroup/memory.current',String((8192-900)*MiB+1));
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).availableMb,899);
  f.files.set('/sys/fs/cgroup/memory.current',String(9000*MiB));
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).availableMb,0);
  f.files.set('/sys/fs/cgroup/memory.max','max');
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).limitMb,null);
  f.files.delete('/sys/fs/cgroup/memory.max');
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).status,'unavailable','missing limit is not evidence of an unlimited hierarchy');
});
test('malformed, unreadable, escaping or moving cgroup state cannot fall back to host capacity',async()=>{
  const r=await api();
  for(const [file,value] of [['/proc/self/cgroup','0::/../../elsewhere'],['/proc/self/cgroup','1:memory:/legacy'],
    ['/sys/fs/cgroup/suite/child/memory.max','8192oops'],['/sys/fs/cgroup/suite/child/memory.current','-1'],
    ['/sys/fs/cgroup/suite/child/memory.current','9007199254740993'],['/sys/fs/cgroup/cgroup.controllers','cpu pids']]){
    const f=fixture();f.files.set(file,value);const c=r.readCgroupMemory({readFile:f.readFile,platform:'linux'});
    assert.equal(c.status,'unavailable');assert.equal(r.constrainMemory({totalMb:32768,availableMb:31000},c).availableMb,null);
  }
  const f=fixture();f.files.delete('/sys/fs/cgroup/suite/child/memory.current');
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).status,'unavailable');
  const valid=fixture();let reads=0;
  const moving=file=>file==='/proc/self/cgroup'?(++reads===1?'0::/suite/child':'0::/other'):valid.readFile(file);
  assert.equal(r.readCgroupMemory({readFile:moving,platform:'linux'}).reason,'membership_changed');
  assert.equal(reads,2);
});
test('changing limits and oversized hierarchy observations are rejected',async()=>{
  const r=await api(),f=fixture();let calls=0;
  const read=file=>file.endsWith('/child/memory.max')?String((++calls===1?8192:4096)*MiB):f.readFile(file);
  assert.equal(r.readCgroupMemory({readFile:read,platform:'linux'}).status,'unavailable');
  f.files.set('/proc/self/cgroup','0::/'+('a/'.repeat(40))+'z');
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).status,'unavailable');
  f.files.set('/proc/self/cgroup','x'.repeat(17000));
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux'}).status,'unavailable');
});
test('non-Linux platforms retain measured host bounds; invalid host memory stays unknown',async()=>{
  const r=await api();const c=r.readCgroupMemory({platform:'win32',readFile(){assert.fail('no Linux read');}});
  assert.equal(r.constrainMemory({totalMb:8192,availableMb:6000},c).availableMb,6000);
  assert.equal(r.constrainMemory({totalMb:8192,availableMb:NaN},c).availableMb,null);
});
test('missing root limit cannot be interpreted as unlimited without proof of a true hierarchy root',async()=>{
  const r=await api(),f=fixture('/');
  f.files.delete('/sys/fs/cgroup/memory.max');
  const constraint=r.readCgroupMemory({readFile:f.readFile,platform:'linux'});
  assert.equal(constraint.status,'unavailable');
  assert.equal(r.constrainMemory({totalMb:32768,availableMb:31000},constraint).availableMb,null);
});
test('system metrics expose the cgroup bound and retain separate host physical readings',async()=>{
  const fs=(await import('node:fs')).default;
  const {getSystemMetrics}=await import('../backend/hardwareVector.js');
  const original=fs.readFileSync,f=fixture('/');
  f.files.set('/sys/fs/cgroup/memory.max',String(8192*MiB));f.files.set('/sys/fs/cgroup/memory.current',String(1024*MiB));
  fs.readFileSync=function(file,...args){
    if(String(file)==='/proc/meminfo')return 'MemTotal: 33554432 kB\nMemAvailable: 31457280 kB\nSwapTotal: 99999999 kB\nSwapFree: 99999999 kB\n';
    if(f.files.has(String(file)))return f.readFile(String(file));
    return original.call(this,file,...args);
  };
  try{
    const metrics=await getSystemMetrics({sampleCpu:false});
    assert.equal(metrics.ram_total_mb,8192);assert.equal(metrics.ram_available_mb,7168);
    assert.equal(metrics.host_ram_available_mb,30720);assert.equal(metrics.ram_free_mb,7168);
    f.files.set('/sys/fs/cgroup/memory.current','bad');
    const unknown=await getSystemMetrics({sampleCpu:false});
    assert.equal(unknown.ram_available_mb,null);assert.equal(unknown.ram_free_mb,null);
    assert.equal(unknown.metric_sources.memory.status,'unavailable');
  }finally{fs.readFileSync=original;}
});
test('unreadable Linux physical-memory observations cannot fall back to optimistic OS values',async()=>{
  const fs=(await import('node:fs')).default;
  const {getSystemMetrics}=await import('../backend/hardwareVector.js');
  const original=fs.readFileSync;
  fs.readFileSync=function(file,...args){
    if(String(file)==='/proc/meminfo')throw Error('Synthetic unavailable physical observation');
    return original.call(this,file,...args);
  };
  try{
    const metrics=await getSystemMetrics({sampleCpu:false});
    assert.equal(metrics.ram_available_mb,null);
    assert.equal(metrics.host_ram_available_mb,null);
    assert.equal(metrics.metric_sources.memory.status,'unavailable');
  }finally{fs.readFileSync=original;}
});

test('proven native hierarchy root may omit memory.max while descendants retain their bounds',async()=>{
  const r=await api(),f=fixture();
  f.files.delete('/sys/fs/cgroup/memory.max');
  f.files.set('/proc/self/mountinfo','25 1 0:22 / /sys/fs/cgroup rw - cgroup2 cgroup rw\n');
  const options={readFile:f.readFile,platform:'linux',statFs:()=>({type:0x63677270})};
  const c=r.readCgroupMemory(options);
  assert.equal(c.status,'measured');assert.equal(c.limitMb,8192);assert.equal(c.availableMb,7168);
  f.files.set('/proc/self/cgroup','0::/');
  assert.equal(r.readCgroupMemory(options).status,'measured');
  assert.equal(r.readCgroupMemory(options).limitMb,null);
  assert.equal(r.constrainMemory({totalMb:16384,availableMb:12000},r.readCgroupMemory(options)).availableMb,12000);
});
test('root exception requires an unambiguous cgroup2 mount and rejects permission errors and missing descendants',async()=>{
  const r=await api();
  const good='25 1 0:22 / /sys/fs/cgroup rw - cgroup2 cgroup rw\n';
  for(const mountinfo of [good.replace(' / /sys/',' /namespace /sys/'),good.replace(' - cgroup2 ',' - tmpfs '),good+good,
    good+'26 25 0:23 / /sys/fs/cgroup/suite rw - tmpfs tmpfs rw\n','bad mount text']){
    const f=fixture();f.files.delete('/sys/fs/cgroup/memory.max');f.files.set('/proc/self/mountinfo',mountinfo);
    assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux',statFs:()=>({type:0x63677270})}).status,'unavailable');
  }
  const f=fixture();f.files.delete('/sys/fs/cgroup/memory.max');f.files.set('/proc/self/mountinfo',good);
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux',statFs:()=>({type:0x01021994})}).status,'unavailable');
  const denied=file=>{if(file==='/sys/fs/cgroup/memory.max')throw Object.assign(Error('denied'),{code:'EACCES'});return f.readFile(file);};
  assert.equal(r.readCgroupMemory({readFile:denied,platform:'linux',statFs:()=>({type:0x63677270})}).status,'unavailable');
  f.files.delete('/sys/fs/cgroup/suite/child/memory.max');
  assert.equal(r.readCgroupMemory({readFile:f.readFile,platform:'linux',statFs:()=>({type:0x63677270})}).status,'unavailable');
});

test('readiness reports measured cgroup bounds even if the proven root has no memory.max',async()=>{
  const fs=(await import('node:fs')).default;
  const f=fixture();
  f.files.delete('/sys/fs/cgroup/memory.max');
  f.files.set('/proc/self/mountinfo','25 1 0:22 / /sys/fs/cgroup rw - cgroup2 cgroup rw\n');
  f.files.set('/proc/meminfo','MemTotal: 16777216 kB\nMemAvailable: 12451840 kB\n');
  const read=fs.readFileSync,stat=fs.statfsSync,log=console.log,exitCode=process.exitCode;
  const receipt=[];
  fs.readFileSync=function(file,...args){
    const name=String(file);
    if(name.startsWith('/sys/fs/cgroup/')||f.files.has(name))return f.readFile(name);
    return read.call(this,file,...args);
  };
  fs.statfsSync=function(file,...args){
    return String(file)==='/sys/fs/cgroup'?{type:0x63677270}:stat.call(this,file,...args);
  };
  console.log=message=>receipt.push(message);
  try{
    await import('../scripts/paired_inference_preflight.mjs');
    assert.equal(process.exitCode,2);
  }finally{fs.readFileSync=read;fs.statfsSync=stat;console.log=log;process.exitCode=exitCode;}
  assert.equal(receipt.length,1);
  const report=JSON.parse(receipt[0]);
  assert.equal(report.status,'BLOCKED');
  assert.equal(report.modelCalls,0);
  assert.equal(report.observations.availableMb,7168);
  assert.deepEqual(report.observations.memoryConstraints,{status:'measured',reason:null,limited:true});
});
