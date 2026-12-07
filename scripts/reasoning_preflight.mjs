import {getSystemMetrics} from '../backend/hardwareVector.js';
import {getModelStatus,modelMemoryAdmission} from '../backend/modelRegistry.js';
import {hardwareAdmission} from '../backend/admission.js';
import fs from 'node:fs';
// One read-only admission pass; no model, credentials, search, or retries.
const status=getModelStatus();
for(const tier of ['3B','4B']) for(const context of [1024,2048]) {
  const metrics=await getSystemMetrics(), model=status.tiers[tier];
  const memory=modelMemoryAdmission(tier,model,metrics), hardware=hardwareAdmission(metrics);
  const thermal=Number.isFinite(metrics.cpu_temp_celsius)&&metrics.cpu_temp_celsius<85;
  console.log(JSON.stringify({tier,context,modeCoverage:['off','on'],observedAt:metrics.observed_at,
    admitted:model.state==='ready'&&memory.admitted&&hardware.admitted&&thermal,
    modelState:model.state,requiredAvailableMb:memory.requiredMb,availableMb:memory.availableMb,
    cpuTemperatureC:metrics.cpu_temp_celsius,powerSource:metrics.is_plugged_in===true?'AC':metrics.is_plugged_in===false?'battery':'unknown',
    platformProfile:fs.existsSync('/sys/firmware/acpi/platform_profile')?fs.readFileSync('/sys/firmware/acpi/platform_profile','utf8').trim():null,
    reason:!hardware.admitted?hardware.reason:!thermal?'study_thermal_gate':!memory.admitted?'physical_memory_gate':model.state!=='ready'?'model_unavailable':null,
    scope:'Existing cold admission estimates; context does not recalibrate resident RAM; no inference'}));
}
