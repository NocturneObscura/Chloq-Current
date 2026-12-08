const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const int=v=>Number.isSafeInteger(v)&&v>0;
const cases=['early','middle','late'];
const stop=reason=>({qualified:false,reason});

export function qualifyLongMode({spec,trials}={}){
  if(!spec||!sha(spec.modelSha)||!sha(spec.runtimeSha)||typeof spec.profile!=='string'||!spec.profile||typeof spec.hostId!=='string'||!spec.hostId
    ||!int(spec.usableInput)||spec.usableInput<50000||!int(spec.reservedOutputAndFraming)
    ||!Number.isSafeInteger(spec.usableInput+spec.reservedOutputAndFraming)
    ||spec.thermalCeilingC!==85||!int(spec.minimumAvailableMiB)||spec.minimumAvailableMiB<900)
    return stop('INVALID_LONG_MODE_SPEC');
  if(!Array.isArray(trials)||trials.length!==cases.length||
    new Set(trials.map(trial=>trial?.id)).size!==cases.length||
    !cases.every(name=>trials.filter(trial=>trial?.case===name).length===1))
    return stop('MISSING_DISTINCT_TRIALS');
  for(const t of trials){
    if(!t||typeof t.id!=='string'||!t.id||['modelSha','runtimeSha','profile','hostId'].some(k=>t[k]!==spec[k]))
      return stop('RUNTIME_IDENTITY_MISMATCH');
    if(!int(t.actualWindow)||!int(t.actualInput)||t.actualInput<spec.usableInput||
      t.actualInput+spec.reservedOutputAndFraming>t.actualWindow)
      return stop('TOKEN_BUDGET_UNPROVED');
    if(t.exact!==true||!Number.isFinite(t.latencyMs)||t.latencyMs<=0||t.latencyMs>45000||t.cold!==true)
      return stop('COLD_ANSWER_GATE_UNMET');
    if(t.owned!==true||t.independentThermal!==true||!Number.isFinite(t.maxThermalC)||
      t.maxThermalC<=0||t.maxThermalC>=spec.thermalCeilingC||
      !Number.isFinite(t.minAvailableMiB)||t.minAvailableMiB<spec.minimumAvailableMiB||
      t.egress!==0||t.cleanup!==true)
      return stop('RUNTIME_SAFETY_EVIDENCE_UNMET');
  }
  return {qualified:true,verifiedCases:cases.length,usableInput:spec.usableInput};
}
