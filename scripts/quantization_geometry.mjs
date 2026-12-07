import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync,execFile} from 'node:child_process';
import {getModelStatus} from '../backend/modelRegistry.js';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
import {capacityLedger} from '../backend/capacityLedger.js';

export function quantizationGeometryArgs(type){
  if(!['Q2_K','IQ2_M','IQ1_M'].includes(type))throw Error('Closed geometry types only');
  return ['quantize','--dry-run','--allow-requantize','--max-buffer-size','64','/model.gguf',type,'2'];
}
const observe=()=>({availableMiB:Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m)?.[1])/1024,
  temperatureC:linuxCpuTemperature()?.value,profile:fs.readFileSync('/sys/firmware/acpi/platform_profile','utf8').trim()});
const safe=m=>Number.isFinite(m.availableMiB)&&m.availableMiB>=1156&&Number.isFinite(m.temperatureC)&&m.temperatureC<85&&m.profile==='quiet';
const command=(args)=>spawnSync('systemctl',['--user',...args],{encoding:'utf8',timeout:5000,maxBuffer:8192});
export const geometryScopeStopped=result=>[3,4].includes(result.status)&&['inactive','failed','unknown'].includes(result.stdout.trim());
const stopped=geometryScopeStopped;

async function main(args){
  if(args.length!==1||args[0]!=='--run')throw Error('Use --run for three closed read-only9B geometry probes');
  const model=getModelStatus().tiers['9B'];
  const competing=command(['list-units','chloq-rd9b-*.service','--state=running,activating,deactivating','--no-legend','--plain']);
  const llamaPresent=fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).some(pid=>{
    try{return /^llama/.test(fs.readFileSync(`/proc/${pid}/comm`,'utf8').trim());}catch{return false;}
  });
  if(competing.status!==0||competing.stdout.trim()||llamaPresent)throw Error('Competing workload or unavailable ownership check');
  for(const type of ['Q2_K','IQ2_M','IQ1_M']){
    const before=observe(),unit=`chloq-rd9b-geometry-${process.pid}-${type.toLowerCase().replace('_','-')}`;
    const admitted=model?.state==='ready'&&safe(before)&&before.availableMiB>=1412;
    console.log(JSON.stringify({phase:'preflight',type,unit,admitted,before,requiredMiB:1412,scope:'Read-only size estimate;not inference or quality'}));
    if(!admitted){process.exitCode=2;break;}
    if(!capacityLedger.reserve(unit,256,before.availableMiB-256))throw Error('Geometry reservation rejected');
    let stopPromise=null,safety=null,low=before.availableMiB,high=before.temperatureC;
    const stop=()=>stopPromise??=Promise.resolve(command(['stop',unit])).then(result=>{
      if(result.status!==0)throw Error('Geometry scope cleanup unconfirmed');
    });
    const interrupt=()=>{safety='INTERRUPTED';void stop().catch(()=>{});};
    process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
    const timer=setInterval(()=>{
      try{const m=observe();low=Math.min(low,m.availableMiB);high=Math.max(high,m.temperatureC);
        if(!safe(m)){safety='HOST_SAFETY_REJECTED';void stop().catch(()=>{});}}
      catch{ safety='HOST_OBSERVATION_UNAVAILABLE';void stop().catch(()=>{});}
    },250);
    try{
      const result=await new Promise(resolve=>execFile('systemd-run',['--user','--wait','--pipe','--collect','--quiet',`--unit=${unit}`,
        '-p','MemoryMax=256M','-p','MemoryHigh=192M','-p','MemorySwapMax=0','-p','TasksMax=16',
        '-p','KillMode=control-group','-p','TimeoutStopSec=2','-p','RuntimeMaxSec=20',
        'bwrap','--unshare-all','--die-with-parent','--new-session','--ro-bind','/usr','/usr',
        '--symlink','usr/bin','/bin','--symlink','usr/lib64','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp',
        '--ro-bind','/home/nocturneobscura/.local/bin/llama','/runtime','--ro-bind',model.path,'/model.gguf',
        '--remount-ro','/','--clearenv','/runtime',...quantizationGeometryArgs(type)],
        {timeout:25000,maxBuffer:131072},(error,stdout,stderr)=>resolve({code:error?.code??0,stdout,stderr})));
      if(stopPromise)await stopPromise;
      const active=command(['is-active',unit]);
      const summary=result.stderr.split('\n').filter(line=>/model size\s*=|quant size\s*=|WARNING:|ERROR:|failed to|version:/.test(line)).join('\n');
      console.log(JSON.stringify({phase:'result',type,code:result.code,stdout:result.stdout,stderrSummary:summary,
        stderrBytes:Buffer.byteLength(result.stderr),stderrSha256:crypto.createHash('sha256').update(result.stderr).digest('hex'),
        tensorLogOmitted:true,safety,availableLowMiB:low,temperatureHighC:high,
        cleanupConfirmed:stopped(active),originalsWritable:false,networkAccess:false,derivedModelWritten:false,scope:'Geometry only;quality and performance unknown'}));
      if(!stopped(active))throw Error('Geometry scope exit unconfirmed');
      if(safety||result.code!==0){process.exitCode=1;break;}
    }finally{
      clearInterval(timer);
      process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);
      if(!stopped(command(['is-active',unit])))await stop();
      if(!stopped(command(['is-active',unit])))throw Error('Geometry scope cleanup unconfirmed');
      capacityLedger.release(unit);
    }
  }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(()=>{console.error('GEOMETRY_PROBE_FAILED');process.exitCode=1;});
