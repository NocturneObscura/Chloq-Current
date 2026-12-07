import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
import {artifactDigest,validateResumeManifest,verifyResumeFile,readPinnedRange} from './lib/resumable_artifact.mjs';
import {pinnedDownloadFailure} from './lib/download_failure.mjs';

// Closed public artifact only. Partial weights NEVER become an inference path.
if(process.argv.slice(2).join(' ')!=='--run')throw Error('Use --run for the pinned resumable public artifact');
const pin={revision:'7d26695454df6de5fbcce2e58681e62dae06ce43',bytes:1396198496,
  sha256:'57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8'};
const root='/run/media/nocturneobscura/Excalibur/chloq-model-experiments';
const folder=path.join(root,'qwen3.5-2b-q4-k-m'),file=path.join(folder,'model.gguf');
const partial=file+'.partial',manifest=path.join(folder,'resume.json'),lock=path.join(folder,'resume.lock');
const url=`https://huggingface.co/bartowski/Qwen_Qwen3.5-2B-GGUF/resolve/${pin.revision}/Qwen_Qwen3.5-2B-Q4_K_M.gguf`;
const chunkBytes=4*1024*1024,controller=new AbortController();
const began=performance.now();
const host=()=>{const available=Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m)?.[1])/1024;
  const temp=linuxCpuTemperature()?.value;
  if(!Number.isFinite(available)||available<1156||!Number.isFinite(temp)||temp>=85)
    throw Error('Download host safety rejected');};
const check=()=>{host();controller.signal.throwIfAborted();
  if(performance.now()-began>=600000)throw Error('Download deadline');};
const stored=directory=>fs.readdirSync(directory,{withFileTypes:true}).reduce((total,entry)=>{
  if(entry.isSymbolicLink())throw Error('Storage symlink rejected');
  const target=path.join(directory,entry.name);
  if(entry.isDirectory())return total+stored(target);
  if(!entry.isFile())throw Error('Storage entry rejected');
  return total+fs.statSync(target).size;
},0);
const identity=file=>{const s=fs.lstatSync(file);if(!s.isFile())throw Error('Artifact identity rejected');return {dev:s.dev,ino:s.ino};};
const same=(file,saved)=>{const current=identity(file);return current.dev===saved.dev&&current.ino===saved.ino;};
let lockIdentity,state,partialIdentity,manifestIdentity,watch,deadline;
function saveState(){
  if(manifestIdentity&&!same(manifest,manifestIdentity))throw Error('Manifest ownership changed');
  if(!manifestIdentity&&fs.existsSync(manifest))throw Error('Unexpected manifest');
  const temporary=manifest+'.'+crypto.randomUUID(),fd=fs.openSync(temporary,'wx',0o600),owned=fs.fstatSync(fd);
  try{fs.writeFileSync(fd,JSON.stringify(state));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  try{
    if(manifestIdentity&&!same(manifest,manifestIdentity))throw Error('Manifest ownership changed');
    fs.renameSync(temporary,manifest);manifestIdentity=identity(manifest);
  }finally{if(fs.existsSync(temporary)&&same(temporary,owned))fs.unlinkSync(temporary);}
}
const interrupt=()=>controller.abort(Error('Interrupted'));
try{
  host();
  const units=spawnSync('systemctl',['--user','list-units','chloq-rd9b-*.service',
    '--state=running,activating,deactivating','--no-legend','--plain'],{encoding:'utf8',timeout:2000,maxBuffer:4096});
  if(units.status!==0||units.stdout.trim()||fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).some(pid=>{
    try{return /^llama/.test(fs.readFileSync(`/proc/${pid}/comm`,'utf8').trim());}catch{return false;}
  }))throw Error('Competing or unknown model workload');
  if(fs.realpathSync(root)!==root||!fs.readFileSync('/proc/self/mountinfo','utf8').split('\n')
    .some(line=>line.split(' ')[4]==='/run/media/nocturneobscura/Excalibur'))throw Error('Expected USB unavailable');
  if(!fs.existsSync(folder))fs.mkdirSync(folder);
  if(!fs.lstatSync(folder).isDirectory())throw Error('Candidate directory rejected');
  const allowed=new Set(['model.gguf.partial','resume.json']);
  if(fs.readdirSync(folder).some(name=>!allowed.has(name)))throw Error('Existing candidate requires inspection');
  const fd=fs.openSync(lock,'wx',0o600);lockIdentity=fs.fstatSync(fd);fs.closeSync(fd);
  if(fs.existsSync(manifest)){
    manifestIdentity=identity(manifest);
    if(fs.statSync(manifest).size>100000)throw Error('Manifest size rejected');
    state=JSON.parse(fs.readFileSync(manifest,'utf8'));
    validateResumeManifest(state,pin,chunkBytes);
    partialIdentity=verifyResumeFile(partial,state,pin,chunkBytes,{check}).identity;
  }else{
    if(fs.existsSync(partial))throw Error('Untracked partial requires inspection');
    state={version:1,...pin,chunkBytes,offset:0,chunks:[]};
    const fd=fs.openSync(partial,'wx',0o600);partialIdentity=fs.fstatSync(fd);fs.closeSync(fd);saveState();
  }
  const remaining=pin.bytes-state.offset,space=fs.statfsSync(root);
  if(stored(root)+remaining>5000000000||space.bavail*space.bsize<remaining+256*1024*1024)
    throw Error('USB budget or free-space reserve rejected');
  deadline=setTimeout(()=>controller.abort(Error('Download deadline')),600000);
  watch=setInterval(()=>{try{host();}catch(error){controller.abort(error);}},250);
  process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
  let completedChunks=0;
  while(state.offset<pin.bytes&&completedChunks<8){
    host();controller.signal.throwIfAborted();
    const start=state.offset;
    const buffer=await readPinnedRange(fetch,url,{start,bytes:pin.bytes,chunkBytes,
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});
    host();controller.signal.throwIfAborted();
    if(!same(partial,partialIdentity)||fs.statSync(partial).size!==start)throw Error('Partial ownership changed');
    const fd=fs.openSync(partial,fs.constants.O_WRONLY|fs.constants.O_APPEND|fs.constants.O_NOFOLLOW);
    try{const s=fs.fstatSync(fd);if(s.dev!==partialIdentity.dev||s.ino!==partialIdentity.ino||s.size!==start)
      throw Error('Partial ownership changed');
      let written=0;while(written<buffer.length)written+=fs.writeSync(fd,buffer,written,buffer.length-written);
      fs.fsyncSync(fd);
    }finally{fs.closeSync(fd);}
    state.chunks.push({start,bytes:buffer.length,sha256:artifactDigest(buffer)});state.offset+=buffer.length;
    saveState();completedChunks++;
    console.log(JSON.stringify({phase:'range_saved_unverified_artifact',offset:state.offset,totalBytes:pin.bytes,
      fullArtifactVerified:false,scope:'Public partial; prohibited for inference'}));
  }
  if(state.offset===pin.bytes){
    check();const verified=verifyResumeFile(partial,state,pin,chunkBytes,{check});
    if(verified.digest!==pin.sha256)throw Object.assign(Error('Pinned integrity rejected'),{code:'PINNED_INTEGRITY_REJECTED'});
    check();if(fs.existsSync(file)||!same(partial,partialIdentity))throw Error('Candidate ownership changed');
    fs.renameSync(partial,file);
    console.log(JSON.stringify({downloaded:true,bytes:pin.bytes,sha256:pin.sha256,revision:pin.revision}));
  }else console.log(JSON.stringify({downloaded:false,resumable:true,offset:state.offset,completedChunks,
    scope:'Bounded transfer increment ended; model not ready'}));
}catch(error){
  console.log(JSON.stringify({downloaded:false,offset:state?.offset??null,
    ...pinnedDownloadFailure(error,{abortReason:controller.signal.aborted?controller.signal.reason:null}),
    scope:'No inference; confirmed ranges retained, no untracked tail repair or retry'}));
  controller.abort(error);process.exitCode=1;
}finally{
  clearInterval(watch);clearTimeout(deadline);process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);
  if(lockIdentity&&same(lock,lockIdentity))fs.unlinkSync(lock);
}
