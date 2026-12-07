import {hardwareAdmission} from './admission.js';
import {modelMemoryAdmission} from './modelRegistry.js';
import {runtimeOwnerReserveMb} from './runtimeOwnerGuard.js';

// Advisory inventory only. Execution must acquire the existing capacity ledger.
export function modelAvailability(tier,model,metrics,{residentTier=null,reservedRamMb=0}={}) {
  const memory=modelMemoryAdmission(tier,model,metrics);
  const resident=tier===residentTier;
  const task=model.estimatedTaskMb??600;
  const coldRequired=Number.isFinite(memory.requiredMb)&&memory.requiredMb>0
    ?memory.requiredMb+runtimeOwnerReserveMb:null;
  const required=resident?(Number.isFinite(task)&&task>0?task+900:null):coldRequired;
  const available=metrics.ram_available_mb;
  const safety=hardwareAdmission(metrics);
  const validLedger=Number.isFinite(reservedRamMb)&&reservedRamMb>=0;
  const validRequired=Number.isFinite(required)&&required>0;
  const reason=model.state!=='ready'?`model is ${model.state}`
    :!safety.admitted?safety.reason
    :!validLedger?'reservation state unavailable'
    :!validRequired?'model memory estimate unavailable'
    :!Number.isFinite(available)?'Available RAM is unavailable'
    :available-reservedRamMb<required?'insufficient safe RAM headroom':null;
  return {runnableNow:reason===null,requiredAvailableMb:validRequired&&validLedger&&Number.isFinite(required+reservedRamMb)?required+reservedRamMb:null,
    observedAvailableMb:Number.isFinite(available)?available:null,boundedSwapMb:0,resident,reason,
    scope:'Advisory snapshot, not a reservation or verified model-quality result'};
}
