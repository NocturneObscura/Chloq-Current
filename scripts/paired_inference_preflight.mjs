import {getSystemMetrics} from '../backend/hardwareVector.js';
import {hardwareAdmission} from '../backend/admission.js';
import {getModelStatus} from '../backend/modelRegistry.js';
import {requestedRuntimeProfile} from '../backend/runtimeProfile.js';
import {boundedRuntimeIdentity,runtimeLaunchHold} from './lib/trial_runtime_gate.mjs';

const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--help'){
 console.log('node scripts/paired_inference_preflight.mjs\nRead-only readiness observation. No run/force option; no saved report authorizes native inference.');
}else if(args.length){console.error('INVALID_ARGUMENTS');process.exitCode=1;}
else{
 const metrics=await getSystemMetrics({sampleCpu:false}),status=getModelStatus(),hardware=hardwareAdmission(metrics);
 const runtimeSha256=boundedRuntimeIdentity(status.runtime.executable),hold=runtimeLaunchHold(runtimeSha256);
 console.log(JSON.stringify({schemaVersion:1,observedAt:new Date().toISOString(),status:'BLOCKED',modelCalls:0,
  scope:'read_only_evaluation_readiness',quality:'NOT_MEASURED',
  observations:{availableMb:metrics.ram_available_mb,temperatureC:metrics.cpu_temp_celsius,
   // A proven native cgroup-v2 root need not expose memory.max.
   memoryConstraints:{status:metrics.memory_constraints?.status??'unavailable',
    reason:metrics.memory_constraints?.reason??null,limited:metrics.memory_constraints?.limited??null},
   runtimeSha256,profile:requestedRuntimeProfile(),modelStates:Object.fromEntries(Object.entries(status.tiers).map(([t,m])=>[t,m.state]))},
  gates:[{id:'hardware',status:hardware.admitted&&metrics.ram_available_mb>=900?'PASS':'FAIL',reason:hardware.reason??(metrics.ram_available_mb<900?'PHYSICAL_FLOOR':null)},
   {id:'runtime_hold',status:hold?'FAIL':'UNKNOWN',reason:hold??'ABSENCE_OF_HOLD_IS_NOT_QUALIFICATION'},
   {id:'operational_qualification',status:'UNKNOWN',reason:'REVIEWED_NATIVE_QUALIFICATION_REQUIRED'},
   {id:'protocol_freeze',status:'UNKNOWN',reason:'SOURCE_MODEL_TEMPLATE_SAMPLER_PINS_AND_ORDER_REQUIRED'}],
  adapter:'scripts/lib/paired_inference.mjs',limitations:['Intact single local task only','Default seed uncontrolled','No equal total-token or quality claim']},null,2));
 process.exitCode=2;
}
