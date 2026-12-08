import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readScopeDiagnostics} from './lib/scope_diagnostics.mjs';
import {parseRuntimePerf} from './lib/runtime_perf.mjs';
import {trialProfile,smolProbeArtifact,smolProbeBudget,smolOutputControlBudget,smolPilotBudget} from './lib/trial_profile.mjs';
import {qwen35Profile,qwen35Sampler,qwen35Artifact,qwen35SsdPath,qwen35ThinkingSampler,qwen35ExtendedThinkingSampler,qwen35ThinkingBudget,qwen35PilotBudget} from './lib/qwen35_profile.mjs';
import {fixedTrialAnswer,trialOutputCap,publicFixtureOutput,publicThinkingFinal,publicPlannerFixtureOutput} from './lib/trial_answer.mjs';
import {laptopReasoningCases} from '../tests/fixtures/laptop-reasoning-cases.mjs';
import {plannerCases} from '../tests/fixtures/planner-cases.mjs';
import {plannerSchema,plannerGrammar} from './lib/planner_schema.mjs';
import {procedureExemplar} from './lib/procedure_exemplar.mjs';
import {procedureVariants} from '../tests/fixtures/procedure-variants.mjs';
import {sufficiencyCases,sufficiencyGrammar,sufficiencyEmptyControl} from '../tests/fixtures/sufficiency-pairs.mjs';
import {enumerationCases,enumerationGrammar} from '../tests/fixtures/sufficiency-enumeration.mjs';
import {qwenThinkingBudget} from './lib/qwen_trial_settings.mjs';
import {trialPressureRisk,trialRuntimeSafety} from './lib/trial_pressure.mjs';
import {trialFailure,finalizeTrial,checksumPreparationRisk} from './lib/trial_failure.mjs';
import {trialHostRisk} from './lib/trial_host_safety.mjs';
import {publicTrialPrompt} from './lib/trial_prompt_policy.mjs';
import {speculativeObservation} from './lib/speculative_observation.mjs';
import {getModelStatus} from '../backend/modelRegistry.js';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
import {capacityLedger} from '../backend/capacityLedger.js';
import {elapsedBudget} from '../backend/elapsedBudget.js';
import {boundedRuntimeIdentity,trialRuntimeGate,runtimeBundleFingerprint} from './lib/trial_runtime_gate.mjs';
import {readScopedRuntimeMappings} from './lib/runtime_mappings.mjs';
import {fileURLToPath} from 'node:url';

// Resolve the operator's diagnostic bundle in this unshipped experiment only.
const officialRuntimeDirectory=path.join(os.homedir(),'.cache','chloq-runtime-diagnostics','llama-b11200');

// Separate public synthetic feasibility experiment; never promotes production
// admission or accepts arbitrary prompts, model paths, commands or credentials.
const trialArgs=process.argv.slice(2);
const selectedProfile=trialArgs[1]==='QWEN35'?qwen35Profile(trialArgs):trialProfile(trialArgs);
const {mode,officialDiagnostic,tier,capMiB,highMiB,marginMiB,requiredMiB,caseIndex,plannerCaseIndex,variantIndex,sufficiencyIndex,enumerationIndex,sufficiencyReplica,thinking,thinkingControl,extendedThinking,speculation,sourceOnlyPolicy,threads,outputTokens,repackDisabled,plannerSchemaEnabled,plannerGrammarEnabled,exemplarArm}=selectedProfile;
const plannerPilot=plannerCaseIndex!==null;
const qualityCase=plannerPilot?plannerCases[plannerCaseIndex]:sufficiencyIndex!==null?[...sufficiencyCases,sufficiencyEmptyControl][sufficiencyIndex]:enumerationIndex!==null?enumerationCases[enumerationIndex]:variantIndex!==null?procedureVariants[variantIndex]:caseIndex===null?null:laptopReasoningCases[caseIndex];
const unit=`chloq-rd9b-${process.pid}.service`;
const trialStarted=performance.now();
const wholeTrialBudget=elapsedBudget(180000);
const safetyElapsedMs=()=>{
  const status=wholeTrialBudget.status();return status.error?NaN:180000-status.remainingMs;
};
const ssdCandidate='/home/nocturneobscura/Chloq/models/experimental/qwen3-1.7b-q4-k-m.gguf';
const qwen35Path=selectedProfile.storage==='SSD'?qwen35SsdPath:qwen35Artifact.path;
const model=selectedProfile.smolProbe?{
  ...smolProbeArtifact,state:fs.existsSync(smolProbeArtifact.path)?'ready':'missing'
}:tier==='QWEN35'?{
  ...qwen35Artifact,path:qwen35Path,state:fs.existsSync(qwen35Path)?'ready':'missing'
}:tier==='QWEN17'?{
  state:'ready',
  path:fs.existsSync(ssdCandidate)?ssdCandidate:'/run/media/nocturneobscura/Excalibur/chloq-model-experiments/qwen3-1.7b-q4-k-m/model.gguf',
  sha256:'d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5'
}:tier==='GRANITEMOE'?{
  state:fs.existsSync('/run/media/nocturneobscura/Excalibur/chloq-model-experiments/granite-3.1-1b-a400m-q4-k-m/model.gguf')?'ready':'missing',
  path:'/run/media/nocturneobscura/Excalibur/chloq-model-experiments/granite-3.1-1b-a400m-q4-k-m/model.gguf',
  sha256:'2e9e6946fbeb63f7cdc39a302979988daf04a9c9651fdcc0fc1df6f2aa05d459'
}:getModelStatus().tiers[tier];
// Experimental candidate only. Explicit non-thinking template and publisher
// sampler; never registers the candidate in production or claims reasoning parity.
const sampler=tier==='QWEN35'?[...(extendedThinking?qwen35ExtendedThinkingSampler:thinking?qwen35ThinkingSampler:qwen35Sampler)]:tier==='QWEN17'
  ?thinking?['--jinja','--chat-template-kwargs','{"enable_thinking":true}','--reasoning','on',
    '--reasoning-budget',extendedThinking?'256':'128','--temp','0.6','--top-p','0.95','--top-k','20','--min-p','0']
    :['--jinja','--chat-template-kwargs','{"enable_thinking":false}','--reasoning','off',
      '--temp','0.7','--top-p','0.8','--top-k','20','--min-p','0']
  :tier==='3B'?['--jinja','--chat-template-kwargs','{"enable_thinking":false}',
    '--reasoning','off','--temp','0.6','--top-p','0.95','--top-k','0','--min-p','0',
    '--repeat-penalty','1']:tier==='GRANITEMOE'?['--jinja','--temp','0']:['--temp','0'];
const maxTokens=selectedProfile.maxTokensOverride??(extendedThinking?512:thinking||thinkingControl?384:qualityCase?outputTokens:tier==='QWEN17'?64:16);
const contextTokens=selectedProfile.contextTokens??(plannerPilot||thinking||thinkingControl?1024:qualityCase?512:256);
// Public disposable single-sequence arm only;no draft model or persisted pool.
const speculativeArgs=speculation?['--spec-type','ngram-simple','--spec-draft-n-max','4',
  '--spec-ngram-simple-size-n','12','--spec-ngram-simple-size-m','4','--spec-ngram-simple-min-hits','1']:[];
const runtime=officialDiagnostic?path.join(officialRuntimeDirectory,'llama'):'/home/nocturneobscura/.local/bin/llama';
let fixture=fileURLToPath(new URL('../tests/fixtures/9b-feasibility-prompt.txt',import.meta.url));
const publicPrompt=plannerPilot||sufficiencyIndex!==null||enumerationIndex!==null?qualityCase.prompt:qualityCase?publicTrialPrompt(
  (exemplarArm===null?'':procedureExemplar(exemplarArm))+qualityCase.prompt,{sourceOnly:sourceOnlyPolicy}):null;
let publicFixtureDirectory=null;
const platformProfile=()=>{try{return fs.readFileSync('/sys/firmware/acpi/platform_profile','utf8').trim();}catch{return null;}};
const observe=()=>({availableMiB:Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m)?.[1])/1024,
  temperatureC:linuxCpuTemperature()?.value??null,profile:platformProfile()});
const safe=m=>trialHostRisk(m,{marginMiB,elapsedMs:safetyElapsedMs()})===null;
const competing=()=>{
  const units=spawnSync('systemctl',['--user','list-units','chloq-rd9b-*.service','--state=running,activating,deactivating','--no-legend','--plain'],
    {encoding:'utf8',timeout:2000,maxBuffer:4096});
  if(units.status!==0||units.stdout.trim())return true;
  return fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).some(pid=>{
  try{return /^llama/.test(fs.readFileSync(`/proc/${pid}/comm`,'utf8').trim());}catch{return false;}
  });
};
const before=observe();
// Small local runtime identity only: no model tensor read or native execution.
const runtimeSha256=boundedRuntimeIdentity(runtime);
const bundleFingerprint=officialDiagnostic?runtimeBundleFingerprint(officialRuntimeDirectory):null;
const runtimeGate=trialRuntimeGate(runtimeSha256,{officialDiagnostic,bundleFingerprint});
// Observed3B anon RSS alone exceeded1GiB at a confirmed MEMCG OOM.
// Do not repeat the proven insufficient envelope or pretend swap resolves it.
const envelopeAllowed=tier!=='3B'||capMiB>=1536;
const admitted=runtimeGate.admitted&&envelopeAllowed&&model.state==='ready'&&safe(before)&&!competing()
  &&before.availableMiB>=requiredMiB;
console.log(JSON.stringify({phase:'preflight',tier,admitted,envelopeAllowed,runtimeSha256,runtimeGate,promptPolicy:sourceOnlyPolicy?'source-only-v1':'default',modelStorage:tier==='QWEN35'?selectedProfile.storage:model.path===ssdCandidate?'SSD':['QWEN17','GRANITEMOE'].includes(tier)?'USB':'registry',before,capMiB,swapCapMiB:0,marginMiB,requiredMiB,sampler,speculativeArgs,threads,repackDisabled,seed:17,maxTokens,contextTokens,caseId:qualityCase?.id??null,
  officialDiagnostic,officialPilot:selectedProfile.officialPilot===true,smolProbe:selectedProfile.smolProbe===true,smolOutputControl:selectedProfile.smolOutputControl===true,smolPilot:selectedProfile.smolPilot===true,integerGrammarControl:selectedProfile.integerGrammarControl===true,outputGrammar:selectedProfile.outputGrammar??null,bundleFingerprint,plannerSchemaEnabled,plannerGrammarEnabled,exemplarArm,
  sufficiencyArm:enumerationIndex!==null?'enumeration':sufficiencyReplica?'replica':sufficiencyIndex!==null?'original':null,
  scope:'Isolated paging feasibility, not production admission or smooth-performance acceptance'}));
if(mode==='--check')process.exit(admitted?0:2);
if(!admitted)process.exit(2);
if(!capacityLedger.reserve(unit,capMiB,before.availableMiB-marginMiB))throw Error('Reservation rejected');
let monitor,child,safety=null,stopPromise=null,stdout='',stderr='',bytes=0,samples=0,low=Infinity,high=-Infinity;
let firstStdoutMs=null,firstStderrMs=null;
let loadedRuntimeProvenance=null;
const execFileAsync=promisify(execFile),diagnosticSamples=[];
let diagnosticTimer,diagnosticPending=null,diagnosticGroup=null,diagnosticErrors=0,pressureStreak=0;
const stopScope=()=>stopPromise??=(async()=>{
  const result=spawnSync('systemctl',['--user','stop',unit],{encoding:'utf8',timeout:10000,maxBuffer:4096});
  if(result.error||result.status!==0)throw Error('Owned scope cleanup unconfirmed');
})();
let hashStream,hashMonitor,hashDeadline,checksumStarted=null,checksumElapsedMs=null,checksumBytesRead=0,checksumVerified=false;
const interrupt=()=>{safety??='interrupted';hashStream?.destroy(Error('Interrupted'));
  if(child)void stopScope().catch(()=>{process.exitCode=1;});};
process.on('SIGTERM',interrupt);process.on('SIGINT',interrupt);
try{
  if(qualityCase){
    publicFixtureDirectory=fs.mkdtempSync(path.join(os.tmpdir(),'chloq-public-fixture-'));
    fixture=path.join(publicFixtureDirectory,'prompt.txt');
    fs.writeFileSync(fixture,publicPrompt+'\n',{mode:0o600});
  }
  // Hash reads bounded chunks and never maps/executes model tensors.
  const hash=crypto.createHash('sha256');
  checksumStarted=performance.now();
  const checksumBudget=elapsedBudget(60000);
  hashStream=fs.createReadStream(model.path,{highWaterMark:262144});
  hashDeadline=setTimeout(()=>hashStream.destroy(Error('Checksum preparation deadline')),60000);
  hashMonitor=setInterval(()=>{try{
    const checksumRisk=checksumPreparationRisk(checksumBudget.status());
    if(checksumRisk){hashStream.destroy(Error(checksumRisk));return;}
    const risk=trialHostRisk(observe(),{marginMiB,elapsedMs:safetyElapsedMs()});
    if(risk){safety??=risk;hashStream.destroy(Error('Checksum safety stop'));}
  }catch{safety??='host observation unavailable';hashStream.destroy(Error('Checksum observation unavailable'));}},250);
  try{
    for await(const chunk of hashStream){hash.update(chunk);checksumBytesRead+=chunk.length;}
    const checksumRisk=checksumPreparationRisk(checksumBudget.status());
    if(checksumRisk)throw Error(checksumRisk);
  }
  finally{checksumElapsedMs=Math.round(performance.now()-checksumStarted);clearInterval(hashMonitor);clearTimeout(hashDeadline);}
  if(hash.digest('hex')!==model.sha256||(tier==='QWEN35'&&fs.statSync(model.path).size!==qwen35Artifact.bytes)
    ||(selectedProfile.smolProbe&&fs.statSync(model.path).size!==smolProbeArtifact.bytes))throw Error('Pinned model checksum mismatch');
  checksumVerified=true;
  console.log(JSON.stringify({phase:'checksum',verified:true,bytes:fs.statSync(model.path).size,
    preparationMs:Math.round(performance.now()-trialStarted),cacheState:'Checksum read may warm the file cache; not a cold-cache benchmark'}));
  const now=observe();
  const launchRuntimeGate=trialRuntimeGate(boundedRuntimeIdentity(runtime),{officialDiagnostic,
    bundleFingerprint:officialDiagnostic?runtimeBundleFingerprint(officialRuntimeDirectory):null});
  if(!launchRuntimeGate.admitted)throw Error(launchRuntimeGate.reason);
  const competingAtLaunch=competing();
  const launchRisk=safety??trialHostRisk(now,{marginMiB,elapsedMs:safetyElapsedMs()});
  const launchAdmitted=!launchRisk&&now.availableMiB>=requiredMiB&&!competingAtLaunch;
  console.log(JSON.stringify({phase:'launch_recheck',admitted:launchAdmitted,observed:now,
    requiredMiB,competing:competingAtLaunch,safety:launchRisk,
    reason:launchRisk?'HOST_SAFETY_REJECTED':now.availableMiB<requiredMiB?'PHYSICAL_HEADROOM_REJECTED':competingAtLaunch?'COMPETING_WORKLOAD':null}));
  if(!launchAdmitted)throw Error('Launch recheck rejected');
  const started=performance.now();
  const remainingMs=wholeTrialBudget.status().remainingMs-2000;
  const planningBudget=selectedProfile.smolPilot?smolPilotBudget(remainingMs):selectedProfile.smolOutputControl?smolOutputControlBudget(remainingMs):selectedProfile.smolProbe?smolProbeBudget(remainingMs):thinking||thinkingControl?(tier==='QWEN35'?selectedProfile.officialPilot?qwen35PilotBudget(remainingMs):qwen35ThinkingBudget(remainingMs,{extended:extendedThinking}):qwenThinkingBudget(remainingMs,{extended:extendedThinking})):null;
  if(planningBudget&&!planningBudget.estimateFits)throw Error('Bounded planning estimate does not fit remaining deadline');
  const runtimeSeconds=Math.floor(Math.min(remainingMs,planningBudget?.timeoutMs??remainingMs)/1000);
  if(planningBudget)console.log(JSON.stringify({phase:'planning_budget',...planningBudget,
    provenance:selectedProfile.smolPilot?'Ungrammared22-token fixture rates derated25%;256prompt/128output caps,30s load allowance and20s margin; category transfer unvalidated':selectedProfile.smolOutputControl?'Capped16-token SmolLM3 fixture slot rates derated25%;20s load allowance and10s margin; longer-output transfer unvalidated':selectedProfile.smolProbe?'Conservative unmeasured compatibility estimate; speed and capability unknown':tier==='QWEN35'?selectedProfile.officialPilot?'Four seen extended-thinking repeats minimum rates derated25%; category transfer unvalidated':'Single non-thinking compatibility fixture rates derated25%; thinking transfer unvalidated':
      'Non-thinking50cases,min rates derated25%;broader thinking/context calibration not established'}));
  if(runtimeSeconds<1)throw Error('Whole-trial budget exhausted before launch');
  child=spawn('systemd-run',['--user',`--unit=${unit}`,'--wait','--pipe','--collect',
    `--property=MemoryMax=${capMiB}M`,`--property=MemoryHigh=${highMiB}M`,'--property=MemorySwapMax=0',
    '--property=TasksMax=32',`--property=RuntimeMaxSec=${runtimeSeconds}`,'--property=TimeoutStopSec=2',
    '--property=KillMode=control-group','bwrap','--unshare-all','--die-with-parent',
    '--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib',
    '--symlink','usr/lib64','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp',
    '--ro-bind',officialDiagnostic?officialRuntimeDirectory:runtime,'/runtime','--ro-bind',model.path,'/model.gguf','--ro-bind',fixture,'/prompt.txt','--remount-ro','/',
    '--clearenv','--setenv','PATH','/usr/bin:/bin',...(speculation?['--setenv','LLAMA_TRACE','1']:[]),
    ...(officialDiagnostic?['--setenv','LD_LIBRARY_PATH','/runtime']:[]),
    ...(tier==='GRANITEMOE'||selectedProfile.smolProbe?['/usr/bin/time','-f','CHLOQ_MAX_RSS_KIB=%M']:[]),officialDiagnostic?'/runtime/llama':'/runtime','cli','--model','/model.gguf',
    '--file','/prompt.txt','--single-turn','--simple-io','--no-display-prompt','--color','off',
    '--load-mode','mmap','--lazy-mode','off','--ctx-size',String(contextTokens),'--batch-size','32','--ubatch-size','16',
    '--threads',String(threads),'--threads-batch',String(threads),'--poll','0','--poll-batch','0','--n-gpu-layers','0',
    '--cache-type-k','f16','--cache-type-v','f16','--predict',String(maxTokens),...sampler,...speculativeArgs,'--seed','17',
    ...(repackDisabled?['--no-repack']:[]),
    ...(selectedProfile.integerGrammarControl?['--grammar',selectedProfile.outputGrammar]:[]),
    ...(plannerSchemaEnabled?plannerGrammarEnabled?['--grammar',plannerGrammar]:['--json-schema',JSON.stringify(plannerSchema)]:[]),
    ...(sufficiencyIndex!==null?['--grammar',sufficiencyGrammar]:[]),
    ...(enumerationIndex!==null?['--grammar',enumerationGrammar]:[]),
    '--no-warmup','--perf','--log-verbosity','3','--log-timestamps','--log-colors','off'],{stdio:['pipe','pipe','pipe']});
  const collect=(chunk,target)=>{
    bytes+=chunk.length;
    if(bytes>131072){safety??='bounded output exceeded';void stopScope().catch(()=>{});return;}
    if(target==='stdout'){
      if(firstStdoutMs===null)firstStdoutMs=Math.round(performance.now()-started);
      stdout+=chunk.toString();
    }else{
      if(firstStderrMs===null)firstStderrMs=Math.round(performance.now()-started);
      stderr+=chunk.toString();
    }
  };
  child.stdout.on('data',chunk=>collect(chunk,'stdout'));child.stderr.on('data',chunk=>collect(chunk,'stderr'));
  child.stdin.on('error',()=>{});
  child.stdin.end();
  // Non-overlapping diagnostics do not block the independent safety watchdog.
  const sampleDiagnostics=()=>{
    if(diagnosticPending||diagnosticSamples.length>=180)return;
    diagnosticPending=(async()=>{
      try{
        if(!diagnosticGroup){
          const result=await execFileAsync('systemctl',['--user','show',unit,'--property=ControlGroup','--value'],
            {encoding:'utf8',timeout:500,maxBuffer:4096});
          diagnosticGroup=result.stdout.trim();
          if(!diagnosticGroup)throw Error('Scope not available');
        }
        const sample={elapsedMs:Math.round(performance.now()-started),...readScopeDiagnostics(diagnosticGroup)};
        diagnosticSamples.push(sample);
        if(officialDiagnostic&&loadedRuntimeProvenance===null){
          const mappings=readScopedRuntimeMappings(diagnosticGroup,unit,officialRuntimeDirectory);
          if(mappings.status==='verified')loadedRuntimeProvenance={...mappings,bundleFingerprint};
          else if(mappings.status!=='pending'){
            safety??='loaded runtime provenance mismatch or unavailable';void stopScope().catch(()=>{});
          }
        }
        const risk=trialPressureRisk(sample,capMiB);
        pressureStreak=risk?pressureStreak+1:0;
        if(child?.exitCode===null&&child?.signalCode===null
          &&risk&&(risk==='cgroup memory exhaustion'||risk==='cgroup swap isolation violation'||pressureStreak>=3)){
          safety??=risk;void stopScope().catch(()=>{});
        }
      }catch{
        diagnosticErrors++;pressureStreak++;
        if(pressureStreak>=3&&child?.exitCode===null&&child?.signalCode===null){
          safety??='cgroup safety observation unavailable';void stopScope().catch(()=>{});
        }
      }
    })().finally(()=>{diagnosticPending=null;});
  };
  diagnosticTimer=setInterval(sampleDiagnostics,1000);
  monitor=setInterval(()=>{
    try{const m=observe();samples++;low=Math.min(low,m.availableMiB);high=Math.max(high,m.temperatureC);
      const risk=trialHostRisk(m,{marginMiB,elapsedMs:safetyElapsedMs()});
      if(risk){safety??=risk;void stopScope().catch(()=>{});}
    }catch{safety??='host observation unavailable';void stopScope().catch(()=>{});}
  },100);
  const code=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});
  const runtimeSafety=trialRuntimeSafety(stderr,{code});
  safety??=runtimeSafety;
  if(officialDiagnostic&&loadedRuntimeProvenance===null)safety??='loaded runtime provenance unverified';
  if(wholeTrialBudget.status().error)safety??='whole-request deadline';
  clearInterval(monitor);
  clearInterval(diagnosticTimer);
  if(diagnosticPending)await diagnosticPending;
  clearInterval(hashMonitor);clearTimeout(hashDeadline);hashStream?.destroy();
  // The CLI truncates long displayed user prompts; preserve raw output and only
  // accept a complete JSON body between fixed planner prefix and perf trailer.
  const publicBody=plannerPilot?publicPlannerFixtureOutput(stdout):qualityCase?publicFixtureOutput(stdout,publicPrompt):null;
  const parsedAnswer=qualityCase?thinking?publicThinkingFinal(publicBody):publicBody:fixedTrialAnswer(stdout);
  const runtimePerf=parseRuntimePerf(stderr);
  // Context truncation=0 does not prove completion below the generation cap.
  // Exact cap use is conservatively incomplete even if a numeric prefix exists.
  const outputCapReached=trialOutputCap(runtimePerf,maxTokens);
  const completed=code===0&&!safety&&outputCapReached===false&&parsedAnswer!==null;
  const correct=qualityCase?null:completed&&parsedAnswer==='391';
  console.log(JSON.stringify({phase:'result',tier,code,safety,runtimeSafety,elapsedMs:Math.round(performance.now()-started),
    totalMs:Math.round(performance.now()-trialStarted),stdout,stderr,parsedAnswer,correct,completed,
    integerGrammarControl:selectedProfile.integerGrammarControl===true,outputGrammar:selectedProfile.outputGrammar??null,
    caseId:qualityCase?.id??null,publicPrompt,promptPolicy:sourceOnlyPolicy?'source-only-v1':'default',rubric:qualityCase?.rubric??null,thinking,thinkingControl,extendedThinking,speculation,threads,repackDisabled,plannerSchemaEnabled,plannerGrammarEnabled,exemplarArm,
    reasoningPresent:thinking&&typeof publicBody==='string'&&publicBody.includes('[Start thinking]'),
    verification:qualityCase?'unverified_requires_rubric_review':correct?'fixed-case pass':'not passed',
    firstStdoutMs,firstStderrMs,diagnostics:'Bounded public-fixture runtime logs; first stdout is not necessarily a generated token',
    diagnosticSamples,diagnosticErrors,
    samples,availableLowMiB:Number.isFinite(low)?low:null,temperatureHighC:Number.isFinite(high)?high:null,
    loadedRuntimeProvenance,runtimePerf,maxTokens,outputCapReached,speculativeObservation:speculativeObservation(stderr),
    generationSpeed:null,scope:`${maxTokens}-token-capped single-case feasibility; not128-token speed or reasoning acceptance`}));
  process.exitCode=(qualityCase?completed:correct)?0:1;
}catch(error){
  console.log(JSON.stringify(trialFailure(error,{started:!!child,safety,
    ...(!child&&checksumStarted!==null?{preparation:{bytesRead:checksumBytesRead,
      elapsedMs:checksumElapsedMs??Math.round(performance.now()-checksumStarted),integrityVerified:checksumVerified}}:{})})));
  process.exitCode=child?1:2;
}finally{
  clearInterval(monitor);
  clearInterval(diagnosticTimer);
  const cleanup=await finalizeTrial({
    settleDiagnostics:async()=>{if(diagnosticPending)await diagnosticPending;},
    stopScope:async()=>{
      if(child&&child.exitCode===null&&child.signalCode===null)await stopScope();
      if(stopPromise)await stopPromise;
    },
    release:()=>capacityLedger.release(unit),
    removeFixture:()=>{if(publicFixtureDirectory){fs.unlinkSync(fixture);fs.rmdirSync(publicFixtureDirectory);}},
    removeListeners:()=>{process.removeListener('SIGTERM',interrupt);process.removeListener('SIGINT',interrupt);}
  });
  if(cleanup.errors.length){console.log(JSON.stringify({phase:'cleanup_failed',...cleanup,
    completed:false,verification:'unverified'}));process.exitCode=1;}
}
