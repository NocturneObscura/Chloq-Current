import assert from 'node:assert/strict';
import {hardwareAdmission} from '../../backend/admission.js';

const run=(label,source,rams,temp,expect)=>{
  assert.ok(['host_observation','historical_simulated_control','synthetic_boundary'].includes(source));
  assert.ok(temp===null||(Number.isFinite(temp)&&temp>=0&&temp<=150));
  // Data goes straight to the pure decision. No telemetry mock or production
  // environment change, network, model runtime, launcher, or reservation.
  const result=hardwareAdmission({cpu_temp_celsius:temp,ram_available_mb:rams});
  assert.equal(result.admitted,expect,label);
  console.log(JSON.stringify({label,source,temperatureC:temp,availableMb:rams,policyResult:result}));
};

// Saved GitHub-hosted Linux preflight. Temperature was not observed.
run('hosted-linux-receipt','host_observation',6995,null,false);
// Older receipts describe explicitly injected controls, not CPU measurements.
// 7000 MiB is a fixed comparison fixture, not a recovered observation.
run('historical-cool-control','historical_simulated_control',7000,45,true);
run('historical-hot-control','historical_simulated_control',7000,85,false);
run('just-under-limit','synthetic_boundary',7000,84.9,true);
run('just-over-limit','synthetic_boundary',7000,85.1,false);
run('cool-with-no-memory-observation','synthetic_boundary',null,45,false);
console.log(JSON.stringify({checks:6,scope:'offline_gate_replay_only',nativeInference:'not_run',thermalQualification:'not_established'}));
