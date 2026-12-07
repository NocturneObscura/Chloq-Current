const preparationReasons=new Map([
  ['Measured-speed planning budget does not fit remaining deadline','REQUEST_BUDGET_INSUFFICIENT'],
  ['Pinned model checksum mismatch','MODEL_CHECKSUM_MISMATCH'],
  ['Checksum preparation deadline','CHECKSUM_DEADLINE'],
  ['Checksum clock unavailable','CHECKSUM_CLOCK_UNAVAILABLE'],
  ['Launch recheck rejected','LAUNCH_RECHECK_REJECTED']
]);
export function checksumPreparationRisk(status) {
  if(status?.error==='REQUEST_DEADLINE_EXCEEDED')return 'Checksum preparation deadline';
  if(!status||status.error||!Number.isFinite(status.remainingMs)||status.remainingMs<0||status.remainingMs>60000)
    return 'Checksum clock unavailable';
  return status.remainingMs===0?'Checksum preparation deadline':null;
}
export function trialFailure(error,{started=false,safety=null,preparation}={}) {
  const bytesRead=Number.isSafeInteger(preparation?.bytesRead)&&preparation.bytesRead>=0
    &&preparation.bytesRead<=16*1024**3?preparation.bytesRead:null;
  const elapsedMs=Number.isFinite(preparation?.elapsedMs)&&preparation.elapsedMs>=0
    &&preparation.elapsedMs<=180000?preparation.elapsedMs:null;
  const readRate=bytesRead!==null&&elapsedMs>0?1000*bytesRead/elapsedMs:null;
  return {phase:started?'failed':'blocked',stage:started?'runtime':'preparation',
    reason:preparationReasons.get(error?.message)??(started?'EXPERIMENT_RUNTIME_FAILED':'EXPERIMENT_PREPARATION_FAILED'),
    safety,completed:false,verification:'unverified',
    ...(preparation?{preparation:{bytesRead,elapsedMs,elapsedClock:'monotonic_excludes_suspend',
      readBytesPerSecond:Number.isFinite(readRate)?readRate:null,
      integrityVerified:preparation.integrityVerified===true,cacheState:'unknown'}}:{})};
}

// Cleanup failures must not skip independent finalizers or free unconfirmed capacity.
export async function finalizeTrial({settleDiagnostics,stopScope,release,removeFixture,removeListeners}) {
  const errors=[];
  let scopeConfirmed=false;
  try {await settleDiagnostics();}catch {errors.push('DIAGNOSTIC_FINALIZATION_FAILED');}
  try {await stopScope();scopeConfirmed=true;}catch {errors.push('SCOPE_STOP_UNCONFIRMED');}
  if(scopeConfirmed)try {await release();}catch {errors.push('RESERVATION_RELEASE_FAILED');}
  try {await removeFixture();}catch {errors.push('FIXTURE_CLEANUP_FAILED');}
  try {await removeListeners();}catch {errors.push('LISTENER_CLEANUP_FAILED');}
  return {scopeConfirmed,errors};
}
