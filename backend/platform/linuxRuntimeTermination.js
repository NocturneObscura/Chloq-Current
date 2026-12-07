import {execFile,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const helper=fileURLToPath(new URL('../../scripts/stop_owned_runtime.py',import.meta.url));
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// The caller supplies an ORIGINAL retained owned identity, never a discovered PID.
// A false result preserves quarantine; this function never changes the RAM ledger.
export async function terminateLinuxRuntime(identity) {
  let retained;
  try {
    if(!identity||typeof identity!=='object'||Array.isArray(identity))return false;
    const {pid,startTime,bootId}=identity;
    if(!Number.isInteger(pid)||pid<=1||pid>2147483647||pid===process.pid
      ||typeof startTime!=='string'||!/^\d{1,20}$/.test(startTime)
      ||typeof bootId!=='string'||!uuid.test(bootId))return false;
    retained=JSON.stringify({pid,startTime,bootId});
  } catch {return false;}
  return new Promise(resolve=>{
    try {
      execFile('/usr/bin/python3',['-I','-S','-B',helper,'--identity',retained],
        {timeout:3500,maxBuffer:4096,encoding:'utf8',killSignal:'SIGKILL'},(error,stdout,stderr)=>{
          if(error||stderr||typeof stdout!=='string'||Buffer.byteLength(stdout)>4096){resolve(false);return;}
          resolve(stdout.trim()==='{"confirmed":true}');
        });
    } catch {resolve(false);}
  });
}

// Native-only read-only prerequisite probe: open/close this helper's own pidfd;
// no signal, model, listener, credential or user-data access.
export function linuxRuntimeTerminationSupport() {
  try {
    const result=execFileSync('/usr/bin/python3',['-I','-S','-B','-c',
      'import os,signal,time; assert callable(signal.pidfd_send_signal); time.clock_gettime(time.CLOCK_BOOTTIME); fd=os.pidfd_open(os.getpid(),0); os.close(fd); print("READY")'],
      {encoding:'utf8',timeout:1500,maxBuffer:1024,stdio:['ignore','pipe','ignore']});
    return {supported:result==='READY\n',reason:result==='READY\n'?null:'NATIVE_PROCESS_CONTROL_UNAVAILABLE'};
  }catch{return {supported:false,reason:'NATIVE_PROCESS_CONTROL_UNAVAILABLE'};}
}
