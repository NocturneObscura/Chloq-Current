const {test}=require('node:test');
const a=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {SourceTextModule,SyntheticModule,createContext}=require('node:vm');
const {instrumentPrivateWindowsWmi,digest,originalHash}=require('./transform-shell-wmi.cjs');
const original=readFileSync(process.env.CHLOQ_WMI_ORIGINAL);
const patched=instrumentPrivateWindowsWmi(original);
const metricKeys=['cpu_temperature','battery','power'];

async function run(src, platform, flag) {
  const commands=[];
  const env=flag===undefined?{}:{CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL:flag};
  const context=createContext({process:{platform,env,cwd:()=>'/fixture'}, setTimeout,clearTimeout});
  const mock={
    os:{default:{totalmem:()=>8*1024**3,freemem:()=>4*1024**3,cpus:()=>[],loadavg:()=>[0.25]}},
    fs:{default:{
      readdirSync:p=>p==='/sys/class/hwmon'?['hwmon0']:p==='/sys/class/power_supply'?['BAT0','AC']:['temp1_input'],
      readFileSync:p=>({'/proc/meminfo':'MemTotal: 8192000 kB\nMemAvailable: 4096000 kB',
        '/sys/class/hwmon/hwmon0/name':'coretemp','/sys/class/hwmon/hwmon0/temp1_input':'42000',
        '/sys/class/power_supply/BAT0/type':'Battery','/sys/class/power_supply/AC/type':'Mains',
        '/sys/class/power_supply/BAT0/capacity':'81','/sys/class/power_supply/AC/online':'1'}[p]??''),
      statfsSync:()=>null}},
    path:{default:require('node:path')},
    child_process:{exec:(cmd,cb)=>{
      commands.push(cmd);
      const value=cmd.includes('CurrentTemperature')?'3100':cmd.includes('EstimatedChargeRemaining')?'81':'2';
      setImmediate(()=>cb(null,value));return {kill(){a.fail('successful mocked read should not kill');}};
    }},
    './memoryTelemetry.js':{memoryTelemetrySnapshot:()=>null},
    './cgroupMemory.js':{readCgroupMemory:()=>null,constrainMemory:x=>({...x,status:'measured'})},
  };
  const mod=new SourceTextModule(src.toString(),{context});
  await mod.link(specifier=>{
    const values=mock[specifier]; a.ok(values,specifier);
    return new SyntheticModule(Object.keys(values),function(){
      for(const [k,v] of Object.entries(values))this.setExport(k,v);
    },{context});
  });
  await mod.evaluate();
  const result=await mod.namespace.getSystemMetrics({sampleCpu:false});
  return {commands, readings:[result.cpu_temp_celsius,result.battery_percent,result.is_plugged_in],
    sources:metricKeys.map(k=>result.metric_sources[k].status)};
}

test('flag is exact: normal Windows and flag 0 still run all 3 existing queries',async()=>{
  for(const flag of [undefined,'0','true']){
    const legacy=await run(original,'win32',flag);
    const candidate=await run(patched,'win32',flag);
    a.equal(candidate.commands.length,3);
    a.deepEqual(candidate,legacy);
    a.deepEqual(candidate.readings,[36.9,81,true]);
  }
});
test('software-only Windows starts zero WMI commands and records unavailable readings',async()=>{
  const candidate=await run(patched,'win32','1');
  a.deepEqual(candidate,{commands:[],readings:[null,null,null],sources:['unavailable','unavailable','unavailable']});
});
test('non-Windows metrics remain identical with the flag set, including measured Linux',async()=>{
  for(const platform of ['linux','darwin']){
    const candidate=await run(patched,platform,'1');
    a.deepEqual(candidate,await run(original,platform,'1'));
    a.equal(candidate.commands.length,0);
    if(platform==='linux')a.deepEqual(candidate.readings,[42,81,true]);
  }
});
test('transform is pinned to original manifest and deterministic',()=>{
  a.equal(digest(original),originalHash);
  a.equal(digest(patched),'ea9616a3b26791dc9ed407f98c9006838e4b866897d8f4a511c2c0eae2c31e20');
  a.throws(()=>instrumentPrivateWindowsWmi(patched),/WINDOWS_SHELL_WMI_SOURCE_MISMATCH/);
});
