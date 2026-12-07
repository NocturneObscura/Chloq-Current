import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {spawnSync} from 'node:child_process';
import {linuxCpuTemperature} from '../backend/hardwareVector.js';
import {pinnedDownloadFailure} from './lib/download_failure.mjs';

// One pinned Qwen3.5 public artifact, no credentials or remote code execution.
const root='/run/media/nocturneobscura/Excalibur/chloq-model-experiments';
const bytes=1396198496,sha256='57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8';
const revision='7d26695454df6de5fbcce2e58681e62dae06ce43';
const url=`https://huggingface.co/bartowski/Qwen_Qwen3.5-2B-GGUF/resolve/${revision}/Qwen_Qwen3.5-2B-Q4_K_M.gguf`;
if(process.argv.slice(2).join(' ')!=='--run')throw Error('Use --run for the pinned Qwen3.5-2B artifact');
const folder=path.join(root,'qwen3.5-2b-q4-k-m'),file=path.join(folder,'model.gguf'),partial=file+'.partial';
const controller=new AbortController();
function checkHost(){
  const available=Number(fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+) kB$/m)?.[1])/1024;
  const temperature=linuxCpuTemperature()?.value;
  if(!Number.isFinite(available)||available<1156||!Number.isFinite(temperature)||temperature>=85)
    throw Error('Download host safety rejected');
}
function storageBytes(folder){
  let total=0;
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
    if(entry.isSymbolicLink())throw Error('Experiment storage symlink rejected');
    const target=path.join(folder,entry.name);
    if(entry.isDirectory())total+=storageBytes(target);
    else if(entry.isFile())total+=fs.statSync(target).size;
    else throw Error('Unexpected experiment storage entry');
  }
  return total;
}
checkHost();
const units=spawnSync('systemctl',['--user','list-units','chloq-rd9b-*.service',
  '--state=running,activating,deactivating','--no-legend','--plain'],
  {encoding:'utf8',timeout:2000,maxBuffer:4096});
if(units.status!==0||units.stdout.trim()||fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).some(pid=>{
  try{return /^llama/.test(fs.readFileSync(`/proc/${pid}/comm`,'utf8').trim());}catch{return false;}
}))throw Error('Competing model workload; download refused');
if(fs.realpathSync(root)!==root||!fs.readFileSync('/proc/self/mountinfo','utf8').split('\n')
  .some(line=>line.split(' ')[4]==='/run/media/nocturneobscura/Excalibur'))throw Error('Expected USB mount unavailable');
const used=storageBytes(root);
if(used+bytes>5000000000)throw Error('Cumulative USB budget rejected');
const space=fs.statfsSync(root);
if(space.bavail*space.bsize<bytes+256*1024*1024)throw Error('USB free-space reserve rejected');
if(fs.existsSync(file)||fs.existsSync(partial))throw Error('Existing candidate or owned download requires inspection, not overwrite');
if(fs.existsSync(folder))throw Error('Candidate folder already exists; inspect before retry');
fs.mkdirSync(folder,{recursive:false});
const hash=crypto.createHash('sha256');let received=0,created=false,ownedStat=null;
const deadline=setTimeout(()=>controller.abort(Error('Download deadline')),600000);
const watch=setInterval(()=>{try{checkHost();}catch(error){controller.abort(error);}},250);
const interrupt=()=>controller.abort(Error('Interrupted'));
process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
try{
  const response=await fetch(url,{signal:controller.signal});
  if(!response.ok||Number(response.headers.get('content-length'))!==bytes)
    throw Object.assign(Error('Pinned artifact response size rejected'),{code:'PINNED_RESPONSE_REJECTED'});
  const fd=fs.openSync(partial,'wx',0o600);ownedStat=fs.fstatSync(fd);created=true;
  const destination=fs.createWriteStream(partial,{fd,autoClose:true});
  await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,encoding,callback){
    received+=chunk.length;
    if(received>bytes)return callback(Object.assign(Error('Pinned artifact size exceeded'),{code:'PINNED_INTEGRITY_REJECTED'}));
    hash.update(chunk);callback(null,chunk);
  }}),destination,{signal:controller.signal});
  if(received!==bytes||hash.digest('hex')!==sha256)
    throw Object.assign(Error('Pinned artifact checksum rejected'),{code:'PINNED_INTEGRITY_REJECTED'});
  checkHost();
  if(fs.existsSync(file))throw Error('Candidate appeared during download;refusing overwrite');
  fs.renameSync(partial,file);created=false;
  console.log(JSON.stringify({downloaded:true,bytes:received,sha256,revision,usedBefore:used,usedAfter:used+bytes,
    scope:'Public weights only; no inference or model quality acceptance'}));
}catch(error){
  const failure=pinnedDownloadFailure(error,{abortReason:controller.signal.aborted?controller.signal.reason:null});
  controller.abort(error); // Includes rejected headers with an unread response body.
  console.log(JSON.stringify({downloaded:false,receivedBytes:received,
    ...failure,
    scope:'No inference launched;owned incomplete file removed in cleanup'}));
  process.exitCode=1;
}finally{
  clearTimeout(deadline);clearInterval(watch);process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);
  if(created&&fs.existsSync(partial)){
    const current=fs.lstatSync(partial);
    if(current.dev!==ownedStat.dev||current.ino!==ownedStat.ino)throw Error('Incomplete file ownership changed;cleanup refused');
    fs.unlinkSync(partial); // Exact owned incomplete file only.
  }
}
