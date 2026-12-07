import {getModelStatus} from '../backend/modelRegistry.js';
import {getSystemMetrics} from '../backend/hardwareVector.js';
// Inventory only: file size is NOT an RSS prediction or permission to load.
const metrics=await getSystemMetrics();
for(const [tier,model] of Object.entries(getModelStatus().tiers)) {
  const fs=await import('node:fs');
  const files=[model.path,...model.companionPaths];
  const bytes=model.state==='ready'?files.reduce((sum,p)=>sum+fs.statSync(p).size,0):null;
  const storedMiB=bytes===null?null:bytes/1048576;
  console.log(JSON.stringify({tier,state:model.state,storedMiB,
    residentEstimateMiB:model.estimatedResidentMb,
    estimateAboveFileMiB:storedMiB===null?null:model.estimatedResidentMb-storedMiB,
    currentColdThresholdMiB:model.estimatedResidentMb+1200,
    availableMiB:metrics.ram_available_mb,physicalReserveMiB:900,
    scope:'File inventory only; mapping, shared pages, runtime workspace and KV memory are unmeasured'}));
}
