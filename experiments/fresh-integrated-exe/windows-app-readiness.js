import fs from 'node:fs';
import {resolveModelAssets} from './modelAssets.js';
import {boundedRuntimeIdentity, runtimeLaunchHold} from '../scripts/lib/trial_runtime_gate.mjs';

// Observational setup reporting only: no runtime/provider imports or execution.
const tiers=new Set(['1B','3B','4B','7B','8B','9B']);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const safePath=value=>typeof value==='string'&&value.length>0&&value.length<=4096&&!value.includes('\0');

export function readDiagnosticJson(file,{maxBytes=262144}={}) {
  let fd;
  try {
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
    const before=fs.fstatSync(fd);
    if(!before.isFile()||before.size<2||before.size>maxBytes)throw new Error();
    const bytes=Buffer.alloc(before.size+1);
    let total=0,read;
    while(total<bytes.length&&(read=fs.readSync(fd,bytes,total,bytes.length-total,null))>0)total+=read;
    const after=fs.fstatSync(fd);
    if(total!==before.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw new Error();
    return JSON.parse(bytes.subarray(0,total).toString('utf8'));
  } catch {throw new Error('DIAGNOSTIC_INPUT_UNAVAILABLE');}
  finally {if(fd!==undefined)fs.closeSync(fd);}
}

function runtimeObservation(file,identifyRuntime) {
  const unknown={state:'unavailable',hold:'RUNTIME_IDENTITY_UNAVAILABLE',qualification:'not_checked'};
  if(!safePath(file))return unknown;
  try {
    const stat=fs.statSync(file);
    if(!stat.isFile()||stat.size<=0||stat.size>32*1024*1024||!(stat.mode&0o111))return unknown;
    const sha256=identifyRuntime(file);
    const hold=runtimeLaunchHold(sha256);
    return {state:hold?'held':'present',hold,qualification:'not_checked',
      identityObserved:typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256)};
  } catch(error) {return error?.code==='ENOENT'?{state:'missing',hold:null,qualification:'not_checked'}:unknown;}
}

function modelFileObservation(file) {
  let fd;
  try {
    const named=fs.lstatSync(file);
    if(!named.isFile())return 'invalid';
    fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK|(fs.constants.O_NOFOLLOW??0));
    const before=fs.fstatSync(fd);
    if(!before.isFile()||before.dev!==named.dev||before.ino!==named.ino||before.size<4)return 'invalid';
    const header=Buffer.alloc(4);
    if(fs.readSync(fd,header,0,4,0)!==4||!header.equals(Buffer.from('GGUF')))return 'invalid';
    const after=fs.fstatSync(fd);
    return after.size===before.size&&after.mtimeMs===before.mtimeMs&&after.ctimeMs===before.ctimeMs?'present':'unavailable';
  } catch(error) {
    if(error?.code!=='ENOENT')return 'unavailable';
    try {return fs.lstatSync(`${file}.part`).isFile()?'partial':'missing';} catch{return 'missing';}
  } finally {if(fd!==undefined)fs.closeSync(fd);}
}

export function collectReadiness({registry,config={},projectRoot,tier='3B',profile='local',
  runtimePath,env=process.env,homeDir,nodeVersion=process.versions.node,platform=process.platform,host='127.0.0.1',
  metrics={},nativeRuntimeSupport=null,identifyRuntime=boundedRuntimeIdentity,observedAt=new Date().toISOString()}={}) {
  const validTimestamp=typeof observedAt==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(observedAt)&&Number.isFinite(Date.parse(observedAt));
  const report={schemaVersion:1,profile:['local','app'].includes(profile)?profile:null,selectedTier:tiers.has(tier)?tier:null,observedAt:validTimestamp?observedAt:null,
    scope:profile==='app'?'application_prerequisites_only':'observational_local_setup',
    ready:false,exitCode:2,localInferenceReady:false,reservationAcquired:false,
    configuration:{state:'valid',reason:null},runtime:{state:'not_checked',hold:null,qualification:'not_checked'},
    model:{state:'not_checked',integrity:'not_checked',qualification:'not_checked'},
    hardware:{admission:'not_attempted',swapCreditMb:0},checks:[]};
  const invalid=reason=>{
    report.configuration={state:'invalid',reason};report.exitCode=1;
    report.checks.push({id:'configuration',status:'invalid',reason,remediation:'Correct the supported local configuration; no settings were changed.'});
    return report;
  };
  if(!validTimestamp||!['local','app'].includes(profile)||!tiers.has(tier)||!record(registry)||!record(registry.runtime)
    ||!record(registry.tiers)||!record(config)||!safePath(projectRoot))return invalid('INVALID_DIAGNOSTIC_INPUT');
  if(host!=='127.0.0.1')return invalid('UNSUPPORTED_LISTENER');
  if(registry.runtime.provider!=='llama.cpp'||registry.runtime.endpoint!=='http://127.0.0.1:8080')
    return invalid('UNSUPPORTED_RUNTIME_ENDPOINT');
  const model=registry.tiers[tier];
  if(!record(model)||!safePath(model.path)||!finite(model.estimatedResidentMb)||model.estimatedResidentMb<=0
    ||(model.companionPaths!==undefined&&(!Array.isArray(model.companionPaths)||model.companionPaths.length>16||!Array.from(model.companionPaths).every(safePath))))
    return invalid('INVALID_MODEL_CONFIGURATION');
  if(config.hardware!==undefined&&!record(config.hardware))return invalid('INVALID_HARDWARE_CONFIGURATION');
  const temperatureLimit=config.hardware?.maxLocalTemperatureC??85;
  if(!finite(temperatureLimit)||temperatureLimit<=0)return invalid('INVALID_HARDWARE_CONFIGURATION');
  const version=typeof nodeVersion==='string'&&nodeVersion.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
  const nodeSupported=!!version&&(Number(version[1])>18||(Number(version[1])===18&&Number(version[2])>=19));
  report.checks.push({id:'node',status:nodeSupported?'present':'unavailable',reason:nodeSupported?null:'UNSUPPORTED_NODE',
    remediation:'Use a supported Node.js version; current source requires at least18.19.'});
  // Experimental software-shell prerequisites only; native Windows launch and
  // termination remain unavailable. Do not widen the local inference profile.
  const windowsAppShell=platform==='win32'&&profile==='app'&&env?.CHLOQ_EXPERIMENT_WINDOWS_APP_SHELL==='1';
  const platformAvailable=platform==='linux'||windowsAppShell;
  report.checks.push({id:'platform',status:platformAvailable?'supported':'unavailable',
    reason:platformAvailable?null:'UNSUPPORTED_PLATFORM',
    remediation:windowsAppShell?'Experimental Windows software shell only; native inference is not qualified.'
      :'The current local release target is Linux.'});
  if(profile==='local')report.checks.push({id:'native_process_control',
    status:nativeRuntimeSupport?.supported===true?'present':'unavailable',
    reason:nativeRuntimeSupport?.supported===true?null:'NATIVE_PROCESS_CONTROL_UNAVAILABLE',
    remediation:'Native execution requires the platform process-control adapter. Linux needs /usr/bin/python3 with kernel pidfd and signal support; unknown exit stays quarantined.'});
  let assets;
  try{assets=resolveModelAssets({registry,projectRoot,env,homeDir,runtimePath});}
  catch{return invalid('INVALID_ASSET_CONFIGURATION');}
  report.runtime=runtimeObservation(assets.runtimePath,identifyRuntime);
  report.checks.push({id:'runtime',status:report.runtime.state,reason:report.runtime.hold??(report.runtime.state==='missing'?'RUNTIME_NOT_INSTALLED':null),
    remediation:'Set CHLOQ_LLAMA_BIN to the reviewed executable; preserve launch holds and complete separate qualification.'});
  const files=assets.tiers[tier].files.map(file=>modelFileObservation(file.path));
  const modelState=files.every(value=>value==='present')?'present_unverified'
    :files.some(value=>value==='invalid')?'invalid'
    :files.some(value=>value==='unavailable')?'unavailable'
    :files.some(value=>value==='present')?'incomplete'
    :files.some(value=>value==='partial')?'partial':'missing';
  report.model={state:modelState,integrity:'not_checked',qualification:'not_checked',fileCount:files.length};
  report.checks.push({id:'selected_model',status:modelState,reason:modelState==='present_unverified'?'MODEL_INTEGRITY_NOT_CHECKED':'MODEL_FILES_UNAVAILABLE',
    remediation:'Install and explicitly verify the selected pinned model and all shards; a GGUF header is not integrity or quality verification.'});
  const available=finite(metrics?.ram_available_mb)&&metrics.ram_available_mb>0?metrics.ram_available_mb:null;
  const temperature=finite(metrics?.cpu_temp_celsius)?metrics.cpu_temp_celsius:null;
  const limit=Math.min(85,temperatureLimit),required=model.estimatedResidentMb+1200+64;
  const reason=temperature===null?'TEMPERATURE_UNAVAILABLE':temperature>=limit?'TEMPERATURE_LIMIT'
    :available===null?'MEMORY_UNAVAILABLE':available<required?'INSUFFICIENT_COLD_HEADROOM':null;
  report.hardware={admission:'not_attempted',availableMb:available,temperatureC:temperature,temperatureLimitC:limit,
    coldRequiredMb:Number.isFinite(required)?required:null,coldEstimateFits:available===null?null:available>=required,
    physicalFloorMb:900,ownerGuardMb:64,swapCreditMb:0,reason};
  report.checks.push({id:'hardware_snapshot',status:reason?'unavailable':'observed',reason,
    remediation:'Execution must recheck actual hardware, reservations, context and ownership; this cold estimate acquires no capacity.'});
  report.checks.push({id:'qualification',status:'not_checked',reason:'QUALIFICATION_NOT_CHECKED',
    remediation:'Artifact presence and absence of a negative hold do not qualify model roles or the runtime.'});
  if(profile==='app'&&nodeSupported&&platformAvailable) {report.ready=true;report.exitCode=0;}
  return report;
}
