import {terminateLinuxRuntime,linuxRuntimeTerminationSupport} from './platform/linuxRuntimeTermination.js';

// Platform-independent recovery contract: true is positive evidence that the
// ORIGINAL owned execution ended. false means unknown/unsupported and cannot
// release a reservation or authorize replacement work. Never rediscover ownership.
// A Windows adapter must retain a process handle and meet the same contract;
// numeric PID signaling is not a substitute for that handle.
export async function terminateOwnedRuntime(identity) {
  if(process.platform!=='linux')return false;
  return terminateLinuxRuntime(identity);
}

export function runtimeTerminationSupport() {
  if(process.platform!=='linux')return {supported:false,reason:'NATIVE_PROCESS_CONTROL_UNAVAILABLE'};
  return linuxRuntimeTerminationSupport();
}
