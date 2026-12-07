import path from 'node:path';
import {terminateOwnedRuntime} from './runtimeTermination.js';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {processIdentity,sameProcess} from './processIdentity.js';
import {elapsedBudget} from './elapsedBudget.js';

export const runtimeOwnerReserveMb=64; // Conservative guard allowance, not measured model capacity.
const observation=identity=>{
  try {
    const stat=fs.readFileSync(`/proc/${identity.pid}/stat`,'utf8');
    const state=stat.slice(stat.lastIndexOf(')')+2).split(' ')[0];
    if(['Z','X'].includes(state))return 'dead';
    return sameProcess(identity,processIdentity(identity.pid))?'live':'mismatched';
  } catch {return 'unknown';}
};
const alive=identity=>observation(identity)==='live';

// Linux-only supervision of one directly spawned child. No discovery or killing
// of unrelated processes. Kernel parent-death kill also covers guard SIGKILL.
export async function superviseRuntimeOwner({owner,executable,args,pidFile,onReady=()=>{},launchRecord}={}) {
  if(!alive(owner)||typeof executable!=='string'||!Array.isArray(args)||!args.every(x=>typeof x==='string'))
    throw new Error('RUNTIME_OWNER_UNAVAILABLE');
  // Verify the expected parent AFTER setting the kernel death signal. If the
  // guard died before prctl ran, the reparented wrapper exits instead of execing.
  const child=spawn('/usr/bin/setpriv',['--pdeathsig','KILL','--','/usr/bin/bash','-c',
    '[[ "$PPID" == "$1" ]] || exit 125; shift; IFS= read -r permit; [[ "$permit" == GO ]] || exit 125; exec "$@"',
    'chloq-owner-wrapper',String(process.pid),executable,...args],
    {stdio:['pipe','inherit','inherit']});
  child.stdin.on('error',()=>{}); // Child may exit before the one-byte exec grant.
  let identity,timer,stopping=false,stopWatch,ownerLost=false,rejectDone;
  const done=new Promise((resolve,reject)=>{
    rejectDone=reject;
    child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}));
  });
  // Attach rejection handling before registration can throw.
  done.catch(()=>{});
  const stop=()=>{
    if(stopping)return;stopping=true;
    if(child.exitCode!==null||child.signalCode!==null)return;
    // Start the deadline BEFORE identity observation. Unknown is not proof of
    // exit, and never authorizes a PID signal. The dedicated CLI must exit on
    // unconfirmed cleanup so kernel pdeath kills only this directly owned child.
    const cleanupBudget=elapsedBudget(4000);
    stopWatch=setInterval(()=>{
      if(cleanupBudget.status().error)rejectDone(Error('RUNTIME_CLEANUP_UNCONFIRMED'));
    },100);
    if(identity)terminateOwnedRuntime(identity).then(confirmed=>{
      if(!confirmed&&child.exitCode===null&&child.signalCode===null)rejectDone(Error('RUNTIME_CLEANUP_UNCONFIRMED'));
    }).catch(()=>rejectDone(Error('RUNTIME_CLEANUP_UNCONFIRMED')));
  };
  const interrupted=()=>stop();
  process.once('SIGTERM',interrupted);process.once('SIGINT',interrupted);
  try {
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    identity=processIdentity(child.pid);
    const guard=processIdentity(process.pid);
    // Existing identity fields remain compatible with PID-reuse protection.
    const authIndex=args.indexOf('--api-key-file');
    const authFile=authIndex>=0?args[authIndex+1]:undefined;
    const record={...identity,owner,guard,...(authFile?{authFile}:{})};
    if(launchRecord){
      const fd=fs.openSync(launchRecord,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_NOFOLLOW,0o600);
      try{fs.writeFileSync(fd,JSON.stringify(record));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      const parent=fs.openSync(path.dirname(launchRecord),fs.constants.O_RDONLY);
      try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
    }
    fs.writeFileSync(`${pidFile}.identity`,JSON.stringify(record),{mode:0o600});
    fs.writeFileSync(pidFile,String(child.pid)+'\n',{mode:0o600});
    onReady({...identity,owner,guard});
    child.stdin.end('GO\n');
    if(!alive(owner)){ownerLost=true;stop();}
    timer=setInterval(()=>{if(!alive(owner)){ownerLost=true;stop();}},250);
    const result=await done;
    return {...result,ownerLost};
  } catch(error) {
    stop();await done.catch(()=>{});throw error;
  } finally {
    clearInterval(timer);clearInterval(stopWatch);
    process.removeListener('SIGTERM',interrupted);process.removeListener('SIGINT',interrupted);
  }
}
