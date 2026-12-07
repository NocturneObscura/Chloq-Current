import {startLinuxRuntime,recoverLinuxStartup} from './platform/linuxRuntimeLaunch.js';

// Portable startup ownership: the adapter retains the launch capability until
// the native execution is published. Failed startup carries its ORIGINAL
// recovery capability; a replacement listener/ownership record cannot clear it.
export async function startOwnedRuntime(options){
 if(process.platform!=='linux')throw new Error('NATIVE_PROCESS_CONTROL_UNAVAILABLE');
 return startLinuxRuntime(options);
}
export async function recoverOwnedStartup(capability){
 if(process.platform!=='linux')return false;
 return recoverLinuxStartup(capability);
}
