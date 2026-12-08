import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {processIdentity,sameProcess} from '../processIdentity.js';
import {terminateOwnedRuntime} from '../runtimeTermination.js';
const attempts=new WeakMap();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const failure=()=>Object.assign(new Error('Local initialization deadline exceeded'),{code:'LOCAL_INITIALIZATION_DEADLINE'});
function check({initializationBudget,signal,checkBudget}){
 signal?.throwIfAborted();checkBudget?.();
 const status=initializationBudget?.status();
 if(!status||status.error||!Number.isFinite(status.remainingMs)||status.remainingMs<=0)throw failure();
 return status.remainingMs;
}
function readRecord(attempt){
 let fd;
 try{
  const named=fs.lstatSync(attempt.record);
  if(!named.isFile()||named.nlink!==1||named.uid!==process.getuid()||(named.mode&0o7777)!==0o600||named.size<2||named.size>4096)throw Error();
  fd=fs.openSync(attempt.record,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  const stat=fs.fstatSync(fd);if(stat.ino!==named.ino||stat.dev!==named.dev)throw Error();
  const value=JSON.parse(fs.readFileSync(fd,'utf8'));
  const after=fs.fstatSync(fd);if(stat.size!==after.size||stat.mtimeMs!==after.mtimeMs||stat.ctimeMs!==after.ctimeMs)throw Error();
  if(!sameProcess(value.owner,attempt.owner)||value.guard?.pid!==attempt.child.pid
    ||(attempt.launchIdentity&&!sameProcess(value.guard,attempt.launchIdentity))||!sameProcess(value,value))throw Error();
  if(!attempt.launchIdentity)attempt.launchIdentity=Object.freeze({...value.guard});
  return {state:'published',identity:Object.freeze(value)};
 }catch(error){return {state:error.code==='ENOENT'?'absent':'unknown'};}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
export async function recoverLinuxStartup(capability){
 const attempt=attempts.get(capability);if(!attempt)return false;
 try{
  let publication=readRecord(attempt);
  if(publication.state==='published')attempt.runtimeIdentity??=publication.identity;
  // Stop the retained foreground launcher/guard first; no later native exec or
  // ownership publication is then possible. Its ChildProcess exit is evidence.
  const exited=attempt.child.exitCode!==null||attempt.child.signalCode!==null;
  if(!exited&&(!attempt.launchIdentity||!await terminateOwnedRuntime(attempt.launchIdentity)))return false;
  publication=readRecord(attempt);
  if(publication.state==='published')attempt.runtimeIdentity??=publication.identity;
  if(attempt.runtimeIdentity)return await terminateOwnedRuntime(attempt.runtimeIdentity);
  // The dedicated guard writes+fsyncs this unique record BEFORE permitting its
  // child to exec native code. Missing record after confirmed guard exit proves
  // native execution never began. Unknown/corrupt publication is not absence.
  return publication.state==='absent';
 }catch{return false;}
}
export async function startLinuxRuntime(options){
 check(options); // Expired initialization may not create logs or launch a process.
 const {root,tier,signal,initializationBudget,checkBudget}=options;
 if(typeof root!=='string'||!path.isAbsolute(root)||!['1B','3B','4B','7B','8B','9B'].includes(tier))throw Error('INVALID_RUNTIME_STARTUP');
 const directory=path.join(root,'logs','runtime-launch');
 fs.mkdirSync(directory,{recursive:true,mode:0o700});
 const stat=fs.lstatSync(directory);
 if(!stat.isDirectory()||fs.realpathSync(directory)!==directory||stat.uid!==process.getuid()||(stat.mode&0o7777)!==0o700)throw Error('RUNTIME_STARTUP_UNAVAILABLE');
 const owner=processIdentity(process.pid),record=path.join(directory,crypto.randomBytes(16).toString('hex')+'.json');
 check(options);
 const child=spawn(path.join(root,'scripts','start_model_server.sh'),[tier],{cwd:root,
  env:{...process.env,CHLOQ_MANAGED_LAUNCH:'1',CHLOQ_MANAGED_NODE:process.execPath,CHLOQ_RUNTIME_LAUNCH_RECORD:record,CHLOQ_RUNTIME_OWNER_PID:String(process.pid),CHLOQ_RUNTIME_OWNER_ID:JSON.stringify(owner)},stdio:['ignore','ignore','ignore']});
 const attempt={child,record,owner,launchIdentity:null,runtimeIdentity:null};const capability=Object.freeze({});attempts.set(capability,attempt);
 let spawnError;child.once('error',()=>{spawnError=true;});
 try{
  if(!child.pid)throw Error('RUNTIME_STARTUP_UNAVAILABLE');
  try{attempt.launchIdentity=Object.freeze(processIdentity(child.pid));}catch{/* The original handle/record can still prove exit. */}
  for(;;){
   check(options);
   const publication=readRecord(attempt);
   if(publication.state==='published'){attempt.runtimeIdentity=publication.identity;return publication.identity;}
   if(spawnError||child.exitCode!==null||child.signalCode!==null)throw Error('RUNTIME_STARTUP_UNAVAILABLE');
   await delay(Math.min(25,check(options)));
  }
 }catch(error){
  const confirmed=await recoverLinuxStartup(capability);
  const result=Object.assign(new Error(error?.code==='LOCAL_INITIALIZATION_DEADLINE'?'Local initialization deadline exceeded':'Local initialization failed'),
    {code:'LOCAL_RUNTIME_STARTUP_FAILED',cleanupConfirmed:confirmed});
  Object.defineProperty(result,'startupRecovery',{value:capability});
  throw result;
 }
}
